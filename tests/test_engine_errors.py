import sys
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'resources' / 'backend'))
from engine_errors import EngineDiagnostics, EngineServiceError, install_error_reporting


class ErrorTests(unittest.TestCase):
    def test_actual_wrapped_google_traceback_preserves_cause(self):
        diagnostic = EngineDiagnostics(['pdf2zh_next', '--google'])
        diagnostic.feed('requests.exceptions.HTTPError:')
        diagnostic.feed('429 Client Error: Too Many')
        diagnostic.feed('Requests for url: https://www.google.com/sorry/index?secret=never-display')
        for _ in range(300):
            diagnostic.feed('File "some/deeply/nested/path.py", line 42')
        diagnostic.feed('tenacity.RetryError: RetryError[<Future at ... raised HTTPError>]')
        error = diagnostic.failure()
        self.assertEqual(error.info['errorCode'], 'API_RATE_LIMIT')
        self.assertIn('Google', str(error))
        self.assertIn('429', str(error))
        self.assertNotIn('never-display', str(error))

    def test_unrelated_numbers_do_not_become_rate_limits(self):
        diagnostic = EngineDiagnostics([])
        diagnostic.feed('Translated page 429 of 500')
        self.assertIsNone(diagnostic.failure())

    def test_retry_success_is_preserved_and_context_is_job_local(self):
        barrier = threading.Barrier(2)
        class Translator:
            @staticmethod
            def _classify_exc(exc):
                return {'errorCode': 'UNKNOWN_ERROR'}
            def translate_pdf_next(self, mode):
                context.diagnostic = EngineDiagnostics(['--google'])
                if mode != 'unrelated':
                    context.diagnostic.feed('HTTPError: 429 Client Error')
                if mode in ('failed', 'unrelated'):
                    barrier.wait()
                    raise RuntimeError('generic tail')
                return ['translated.pdf']
        context = install_error_reporting(Translator)
        translator = Translator()
        self.assertEqual(translator.translate_pdf_next('recovered'), ['translated.pdf'])
        self.assertIsNone(context.diagnostic)
        outcomes = {}
        def run(mode):
            try:
                translator.translate_pdf_next(mode)
            except Exception as exc:
                outcomes[mode] = exc
        workers = [threading.Thread(target=run, args=(mode,)) for mode in ('failed', 'unrelated')]
        for worker in workers: worker.start()
        for worker in workers: worker.join()
        self.assertIsInstance(outcomes['failed'], EngineServiceError)
        self.assertNotIsInstance(outcomes['unrelated'], EngineServiceError)
        self.assertEqual(translator._classify_exc(outcomes['failed'])['errorCode'], 'API_RATE_LIMIT')


if __name__ == '__main__':
    unittest.main()
