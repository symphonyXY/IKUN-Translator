import sys
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from email.utils import formatdate
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'resources/backend'))
from google_transport import GoogleGate, GoogleTransportError, retry_after, translate, parse_rpc_response, install
from bootstrap import strip_upstream_google_route, normalize_desktop_stage_message


def rpc_response(parts=('你好',)):
    payload = [None, [[[None, None, None, None, None, [[part] for part in parts]]]]]
    return ")]}'\n\n200\n" + json.dumps([['wrb.fr', 'MkEWBc', json.dumps(payload, ensure_ascii=False)]], ensure_ascii=False)


class FakeClock:
    now = 1000.0
    def clock(self): return self.now
    def sleep(self, seconds): self.now += seconds


class Response:
    def __init__(self, code=200, text=None, headers=None, url='https://translate.google.com/_/TranslateWebserverUi/data/batchexecute'):
        self.status_code, self.text, self.headers, self.url = code, text if text is not None else rpc_response(), headers or {}, url
    def close(self): pass


class Session:
    def __init__(self, responses, clock):
        self.responses, self.clock, self.calls = iter(responses), clock, []
    def post(self, url, **kwargs):
        self.calls.append((self.clock(), kwargs))
        response = next(self.responses)
        if isinstance(response, Exception): raise response
        return response


class GoogleTests(unittest.TestCase):
    def run_translation(self, folder, responses, text='Hello'):
        clock = FakeClock()
        session = Session(responses, clock.clock)
        translator = SimpleNamespace(session=session, endpoint='https://translate.google.com/m', headers={}, lang_in='en', lang_out='zh-CN')
        gate = GoogleGate(folder, clock.clock, clock.clock, clock.sleep)
        return translate(translator, text, gate, report=lambda m: None, jitter=lambda: 0), session, gate

    def test_retry_after_recovery_and_timeout_arguments(self):
        with tempfile.TemporaryDirectory() as folder:
            result, session, gate = self.run_translation(folder, [Response(429, headers={'Retry-After':'12'}), Response()])
            self.assertEqual(result, '你好')
            self.assertGreaterEqual(session.calls[1][0] - session.calls[0][0], 12)
            self.assertEqual(session.calls[0][1]['timeout'], (10, 20))
            self.assertEqual(retry_after(formatdate(1020, usegmt=True), 1000), 20)
            self.assertEqual(retry_after('invalid', 1000), 0)

    def test_challenge_cooldown_prevents_more_requests_across_instances(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(GoogleTransportError, '验证'):
                self.run_translation(folder, [Response(429, url='https://www.google.com/sorry/index')])
            with self.assertRaisesRegex(GoogleTransportError, '冷却'):
                self.run_translation(folder, [])  # another engine must make NO request

    def test_long_retry_after_is_preserved_without_waiting_forever(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(GoogleTransportError, '服务端要求继续等待'):
                self.run_translation(folder, [Response(429, headers={'Retry-After':'3600'})])
            state = json.loads((Path(folder) / 'state.json').read_text())
            self.assertGreaterEqual(state['next_at'], 4600)

    def test_long_text_is_not_truncated(self):
        with tempfile.TemporaryDirectory() as folder:
            result, session, _ = self.run_translation(folder, [Response(), Response()], text='a' * 5500)
            self.assertEqual(result, '你好你好')
            self.assertEqual(sum(len(json.loads(json.loads(call[1]['data']['f.req'])[0][0][1])[0][0]) for call in session.calls), 5500)

    def test_url_only_paragraph_preserves_citation_without_network(self):
        with tempfile.TemporaryDirectory() as folder:
            for text in ['https://doi.org/10.1038/example', ' https://example.org/paper\n']:
                result, session, _ = self.run_translation(folder, [], text=text)
                self.assertEqual(result, text)
                self.assertEqual(session.calls, [])
            result, session, _ = self.run_translation(folder, [Response()], text='See https://example.org/paper for details.')
            self.assertEqual(result, '你好')
            self.assertEqual(len(session.calls), 1)

    def test_rpc_parsing_preserves_segments_and_ignores_error_metadata(self):
        self.assertEqual(parse_rpc_response(rpc_response(('你好，', '世界。'))), '你好，世界。')
        for body in [')]\'\n200\n[["er",500]]', rpc_response((' ',)), '<html>Sorry</html>']:
            with self.assertRaises(GoogleTransportError): parse_rpc_response(body)

    def test_rpc_frames_preserve_unicode_separators_and_multiline_json(self):
        text = '段落一\u2028段落二\u0085段落三'
        self.assertEqual(parse_rpc_response(rpc_response((text,))), text)
        frame = json.loads(rpc_response().split('\n')[-1])
        body = ")]}'\n\n200\n" + json.dumps(frame, ensure_ascii=False, indent=2)
        self.assertEqual(parse_rpc_response(body), '你好')

    def test_empty_rpc_recovers_without_false_success_or_unbounded_retry(self):
        invalid = ")]}'\n\n40\n" + json.dumps([['wrb.fr', 'MkEWBc', None, None, [3]]])
        with tempfile.TemporaryDirectory() as folder:
            result, session, _ = self.run_translation(folder, [Response(text=invalid), Response()])
            self.assertEqual(result, '你好')
            self.assertEqual(len(session.calls), 2)
            self.assertGreaterEqual(session.calls[1][0] - session.calls[0][0], 5)
        with tempfile.TemporaryDirectory() as folder, self.assertRaises(GoogleTransportError):
            self.run_translation(folder, [Response(text=invalid)] * 4)

    def test_plugin_limits_are_not_overridden(self):
        from pdf2zh_next.translator.translator_impl.google import GoogleTranslator
        original_init = GoogleTranslator.__init__
        install()
        self.assertIs(GoogleTranslator.__init__, original_init)
        self.assertFalse(getattr(GoogleTranslator, 'pdf2zh_next_recommended_pool_max_workers', None))
        self.assertFalse(getattr(GoogleTranslator, 'pdf2zh_next_recommended_qps', None))

    def test_error_pages_are_not_success_and_timeout_retries_are_bounded(self):
        import requests
        for response in [Response(400), Response(200, text='<html>Not a translation</html>')]:
            with tempfile.TemporaryDirectory() as folder, self.assertRaises(GoogleTransportError):
                self.run_translation(folder, [response])
        with tempfile.TemporaryDirectory() as folder, self.assertRaisesRegex(GoogleTransportError, '连接超时'):
            self.run_translation(folder, [requests.Timeout()] * 4)

    def test_bootstrap_strips_upstream_google_route_and_normalizes_offline_stage(self):
        cmd = [
            'python.exe', '-m', 'pdf2zh_next', 'a.pdf', '--google',
            '--zotero-chat-provider', 'google', '--zotero-table-mode', 'safe',
        ]
        self.assertEqual(
            strip_upstream_google_route(cmd),
            ['python.exe', '-m', 'pdf2zh_next', 'a.pdf', '--google', '--zotero-table-mode', 'safe'],
        )
        self.assertEqual(
            strip_upstream_google_route(['python.exe', '--google', '--zotero-chat-provider=google']),
            ['python.exe', '--google'],
        )
        hybrid_cmd = ['python.exe', '--bing', '--zotero-chat-provider', 'hybrid-free']
        self.assertEqual(strip_upstream_google_route(hybrid_cmd), hybrid_cmd)
        self.assertEqual(
            normalize_desktop_stage_message('正在下载首次翻译所需资源，耗时取决于网络。请保持 Server 窗口打开。'),
            '正在校验并加载本地离线模型与字体',
        )
        self.assertEqual(
            normalize_desktop_stage_message('正在检查首次翻译所需资源。请保持 Server 窗口打开。'),
            '正在校验并加载本地离线模型与字体',
        )
        self.assertEqual(normalize_desktop_stage_message('Translate Paragraphs'), 'Translate Paragraphs')

    def test_cross_process_cooldown_updates_are_atomic(self):
        with tempfile.TemporaryDirectory() as folder:
            workers = [subprocess.Popen([sys.executable, '-I', '-B', __file__, '--worker', folder], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, creationflags=subprocess.CREATE_NO_WINDOW) for _ in range(3)]
            try:
                stamps = []
                for worker in workers:
                    out, err = worker.communicate(timeout=15)
                    self.assertEqual(worker.returncode, 0, err)
                    stamps.append(float(out.strip()))
                self.assertEqual(sorted(stamps), [1, 2, 3])
            finally:
                for worker in workers:
                    if worker.poll() is None: worker.kill(); worker.wait()


if __name__ == '__main__':
    if '--worker' in sys.argv:
        gate = GoogleGate(sys.argv[-1])
        deadline = time.monotonic() + 10
        with gate.locked(deadline):
            state = gate.read()
            count = state.get('count', 0) + 1
            gate.save({'count': count})
            print(count)
    else:
        unittest.main()
