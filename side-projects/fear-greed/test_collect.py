import json
import subprocess
import unittest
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


if __name__ == '__main__':
    unittest.main()
