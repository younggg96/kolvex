import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import collect


def reply(stdout='', returncode=0, stderr=''):
    return subprocess.CompletedProcess([], returncode, stdout=stdout, stderr=stderr)


def marked(value):
    return '✔︎ Opened a new tab\n' + collect.MARK + json.dumps(value) + '\n[system] last tab closed.\n'


class CaptureTest(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.object(collect, 'aside_settings', return_value=('/bin/aside', 'profile-1'))
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_returns_chart_json_from_the_page(self):
        calls = []

        def run(command, **kwargs):
            calls.append((command, kwargs))
            body = json.dumps({'fear_and_greed': {'score': 30.8}})
            return reply(marked({'ok': True, 'status': 200, 'body': body}))

        self.assertEqual(collect.capture(run), {'fear_and_greed': {'score': 30.8}})
        command, kwargs = calls[0]
        self.assertEqual(command, ['/bin/aside', 'repl', '--profile', 'profile-1', '--file', '-'])
        self.assertIn(collect.DATA_MARKER, kwargs['input'])
        self.assertIn('closeTab(fearGreedTab)', kwargs['input'])

    def test_missing_data_request_is_a_failure(self):
        run = lambda *a, **k: reply(marked({'ok': False, 'error': 'no_data_request'}))
        with self.assertRaisesRegex(RuntimeError, '没有请求图表数据'):
            collect.capture(run)

    def test_http_error_is_a_failure(self):
        run = lambda *a, **k: reply(marked({'ok': True, 'status': 418, 'body': ''}))
        with self.assertRaisesRegex(RuntimeError, 'HTTP 418'):
            collect.capture(run)

    def test_aside_unavailable_is_a_failure(self):
        run = lambda *a, **k: reply('', 1, 'Aside is not running')
        with self.assertRaisesRegex(RuntimeError, 'Aside 不可用'):
            collect.capture(run)

    def test_missing_cli_is_a_failure(self):
        with mock.patch.object(collect, 'aside_settings', return_value=(None, None)):
            with self.assertRaisesRegex(RuntimeError, '找不到 Aside CLI'):
                collect.capture(lambda *a, **k: None)

    def test_aaii_table_rows(self):
        rows = [['Dec 23', '41.5%', '25.4%', '33.2%']]
        run = lambda *a, **k: reply(marked({'ok': True, 'rows': rows}))
        self.assertEqual(collect.capture_aaii(run), rows)

    def test_aaii_page_without_the_table_is_a_failure(self):
        run = lambda *a, **k: reply(marked({'ok': False, 'rows': []}))
        with self.assertRaisesRegex(RuntimeError, '没有调查数据表'):
            collect.capture_aaii(run)


class MainTest(unittest.TestCase):
    def run_main(self, cnn, aaii):
        with mock.patch.object(collect, 'load_config', return_value={}), \
                mock.patch.object(collect, 'sync_cnn', side_effect=cnn), \
                mock.patch.object(collect, 'sync_aaii', side_effect=aaii) as second, \
                mock.patch.object(collect, 'log') as log, \
                mock.patch('sys.argv', ['collect.py']):
            try:
                collect.main()
                code = 0
            except SystemExit as error:
                code = error.code
        return code, second.call_count, [call.args[0] for call in log.call_args_list]

    def test_one_source_failing_does_not_stop_the_other(self):
        self.assertEqual(self.run_main(RuntimeError('x'), None), (1, 1, ['失败：x']))
        self.assertEqual(self.run_main(None, RuntimeError('y')), (1, 1, ['AAII 失败：y']))
        self.assertEqual(self.run_main(None, None), (0, 1, []))

    def test_aaii_is_read_at_most_every_twelve_hours(self):
        with tempfile.TemporaryDirectory() as folder:
            stamp = Path(folder) / 'stamp'
            with mock.patch.object(collect, 'AAII_STAMP', stamp):
                self.assertTrue(collect.aaii_due())
                stamp.touch()
                synced = stamp.stat().st_mtime
                self.assertFalse(collect.aaii_due(synced + 3600))
                self.assertTrue(collect.aaii_due(synced + 12 * 3600))


if __name__ == '__main__':
    unittest.main()
