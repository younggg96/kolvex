import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import auto_import  # noqa: E402


class FakeClient:
    def __init__(self, gone_on=None, results=()):
        self.calls = []
        self.gone_on = gone_on
        self.results = list(results)  # Answers to /videos submits and polls, in order.

    def answer(self):
        result = self.results.pop(0)
        if isinstance(result, Exception):
            raise result
        return result

    def get(self, path):
        self.calls.append((path, None))
        return self.answer()

    def post(self, path, body):
        self.calls.append((path, body))
        if self.gone_on and path.endswith(self.gone_on):
            raise auto_import.RunGone('run_not_running')
        if path.endswith('/videos'):
            if self.results:
                return self.answer()
            return {'status': 'imported', 'tickers': ['NVDA']}
        return {}


def video(video_id, status='done', output_dir=None, **extra):
    return {'id': video_id, 'title': '标题' + video_id, 'channel': '老A聊美股', 'channel_id': 'UC' + 'a' * 22,
            'channel_url': None, 'published_at': '2026-11-16T21:48:02Z', 'status': status,
            'output_dir': output_dir, **extra}


class ProcessTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        folder = Path(self.tmp.name) / 'job'
        folder.mkdir()
        (folder / 'transcript.json').write_text(json.dumps({
            'channel_handle': '@acestockpicks', 'segments': [{'text': '英伟达我继续看多'}, {'text': '目标价两百'}]}))
        self.folder = str(folder)

    def run_process(self, videos, run=None, client=None):
        client = client or FakeClient()
        manifest = {'videos': videos}
        with patch.object(auto_import, 'discover_untracked', return_value=manifest), \
             patch.object(auto_import, 'run_batch', return_value=(manifest, 0)) as batch:
            auto_import.process(client, run or {'id': 'r1', 'trigger': 'manual', 'videos': []})
        return client, batch

    def test_creator_run_never_scans_other_channels(self):
        target = {'channel_id': 'UC' + 'a' * 22, 'channel_title': '美股投资网',
                  'channel_url': 'https://www.youtube.com/@TradesMax',
                  'videos': [{'video_id': 'qmbb7SptNSg', 'title': 'test', 'published_at': '2026-11-16T21:48:02Z'}]}
        def batch(path, *args, **kwargs):
            manifest = json.loads(path.read_text())
            self.assertEqual(manifest['source'], 'kolvex_creator')
            manifest['videos'][0].update(status='done', output_dir=self.folder)
            return manifest, 0
        client = FakeClient()
        with patch.object(auto_import, 'MANIFEST', Path(self.tmp.name) / 'normal.json'), \
             patch.object(auto_import, 'discover_untracked') as discover, \
             patch.object(auto_import, 'run_batch', side_effect=batch):
            auto_import.process(client, {'id': 'r1', 'creator_target': target})
        discover.assert_not_called()
        self.assertEqual([body['video_id'] for route, body in client.calls if route.endswith('/videos')], ['qmbb7SptNSg'])

    def test_posts_transcripts_and_reports_failures(self):
        client, batch = self.run_process([
            video('aaaaaaaaaaa', output_dir=self.folder),
            video('bbbbbbbbbbb', status='error', error='HTTP 429'),
        ])
        batch.assert_called_once()
        self.assertTrue(batch.call_args.kwargs['transcript_only'])
        uploads = [body for path, body in client.calls if path.endswith('/videos')]
        self.assertEqual(len(uploads), 1)
        self.assertEqual(uploads[0]['transcript'], '英伟达我继续看多\n目标价两百')
        self.assertEqual(uploads[0]['channel_handle'], '@acestockpicks')
        path, finish = client.calls[-1]
        self.assertEqual(path, 'runs/r1/finish')
        self.assertEqual(finish['transcript_failures'][0]['video_id'], 'bbbbbbbbbbb')
        self.assertIn('429', finish['transcript_failures'][0]['error'])

    def test_unfinished_live_stream_is_not_reported_as_failure(self):
        client, _ = self.run_process([video('aaaaaaaaaaa', status='waiting', error='直播尚未结束')])
        self.assertEqual(client.calls[-1], ('runs/r1/finish', {'transcript_failures': []}))

    def test_resumed_run_skips_already_imported_videos(self):
        client, _ = self.run_process(
            [video('aaaaaaaaaaa', output_dir=self.folder)],
            run={'id': 'r1', 'videos': [{'video_id': 'aaaaaaaaaaa', 'status': 'imported'}]},
        )
        self.assertFalse([path for path, _ in client.calls if path.endswith('/videos')])

    def test_no_untracked_videos_skips_transcription(self):
        client, batch = self.run_process([])
        batch.assert_not_called()
        self.assertEqual(client.calls[-1], ('runs/r1/finish', {'transcript_failures': []}))

    def test_discovery_failure_is_reported(self):
        client = FakeClient()
        with patch.object(auto_import, 'discover_untracked', side_effect=ValueError('无法确认网站未追踪视频')):
            auto_import.process(client, {'id': 'r1', 'videos': []})
        self.assertEqual(client.calls[-1][0], 'runs/r1/finish')
        self.assertIn('无法确认', client.calls[-1][1]['error'])

    def test_stops_quietly_when_backend_ended_run(self):
        client, _ = self.run_process([video('aaaaaaaaaaa', output_dir=self.folder)], client=FakeClient(gone_on='/videos'))
        self.assertFalse([path for path, _ in client.calls if path.endswith('/finish')])


    def test_waits_for_background_analysis_through_a_deploy(self):
        down = auto_import.Unavailable('502')
        client = FakeClient(results=[down, {'status': 'processing'}, down, {'status': 'processing'},
                                     {'status': 'imported', 'tickers': ['NVDA']}])
        with patch.object(auto_import.time, 'sleep'):
            self.run_process([video('aaaaaaaaaaa', output_dir=self.folder)], client=client)
        self.assertEqual(client.results, [])
        self.assertIn(('runs/r1/videos/aaaaaaaaaaa', None), client.calls)
        self.assertEqual(client.calls[-1], ('runs/r1/finish', {'transcript_failures': []}))

    def test_interrupted_video_does_not_stop_the_rest(self):
        client = FakeClient(results=[{'status': 'processing'}, {'status': 'interrupted'}, {'status': 'imported'}])
        with patch.object(auto_import.time, 'sleep'):
            self.run_process([video('aaaaaaaaaaa', output_dir=self.folder),
                              video('bbbbbbbbbbb', output_dir=self.folder)], client=client)
        submitted = [body['video_id'] for path, body in client.calls if path.endswith('/videos')]
        self.assertEqual(submitted, ['aaaaaaaaaaa', 'bbbbbbbbbbb'])
        failure, = client.calls[-1][1]['transcript_failures']
        self.assertEqual((failure['video_id'], failure['status']), ('aaaaaaaaaaa', 'failed'))


class ClientTests(unittest.TestCase):
    def error_for(self, error):
        with patch.object(auto_import, 'urlopen', side_effect=error):
            try:
                auto_import.Client('https://api.test', 't').get('runs/r1/videos/aaaaaaaaaaa')
            except Exception as raised:
                return type(raised)

    def test_only_gateway_and_network_errors_are_retryable(self):
        def http(code):
            return HTTPError('https://api.test', code, '', {}, io.BytesIO(b'{}'))
        self.assertIs(self.error_for(http(502)), auto_import.Unavailable)
        self.assertIs(self.error_for(ConnectionResetError()), auto_import.Unavailable)
        self.assertIs(self.error_for(http(500)), RuntimeError)
        self.assertIs(self.error_for(http(409)), auto_import.RunGone)

    def test_gives_up_when_backend_stays_down(self):
        call = Mock(side_effect=auto_import.Unavailable('502'))
        with patch.object(auto_import.time, 'sleep'), \
             patch.object(auto_import.time, 'monotonic', side_effect=[0, 10, 301]):
            with self.assertRaises(auto_import.Unavailable):
                auto_import.retrying(call)
        self.assertEqual(call.call_count, 2)


class CookieTests(unittest.TestCase):
    def test_cookie_args_follow_environment(self):
        import pipeline
        with patch.dict('os.environ', {'YTDLP_COOKIES_FROM_BROWSER': '', 'YTDLP_COOKIES': ''}):
            self.assertEqual(pipeline.cookie_args(), [])
        with patch.dict('os.environ', {'YTDLP_COOKIES_FROM_BROWSER': 'chrome'}):
            self.assertEqual(pipeline.cookie_args(), ['--cookies-from-browser', 'chrome', '--sleep-requests', '1.5'])
        with patch.dict('os.environ', {'YTDLP_COOKIES_FROM_BROWSER': '', 'YTDLP_COOKIES': '/tmp/c.txt'}):
            self.assertEqual(pipeline.cookie_args(), ['--cookies', '/tmp/c.txt', '--sleep-requests', '1.5'])


if __name__ == '__main__':
    unittest.main()
