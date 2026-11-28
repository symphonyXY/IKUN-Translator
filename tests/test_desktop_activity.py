import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'resources/backend'), str(ROOT / 'resources/backend/upstream')]
from desktop_activity import DesktopActivity
from utils.task_manager import TaskManager


class ActivityTest(unittest.TestCase):
    def test_completed_outputs_and_failures_survive_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            manager = TaskManager()
            DesktopActivity(manager, Path(folder))
            for task_id in ('ok', 'bad'):
                manager.add_task(task_id, {'taskId': task_id, 'fileName': 'test.pdf', 'startTime': '2026-01-01'})
            manager.complete_task('ok', 'success', file_list=['test.zh-CN.mono.pdf'])
            manager.complete_task('bad', 'failed', message='服务拒绝请求')
            restored = TaskManager()
            DesktopActivity(restored, Path(folder))
            by_id = {item['taskId']: item for item in restored.get_history()}
            self.assertEqual(by_id['ok']['fileList'], ['test.zh-CN.mono.pdf'])
            self.assertEqual(by_id['bad']['error'], '服务拒绝请求')

    def test_no_credentials_and_restart_interruption(self):
        with tempfile.TemporaryDirectory() as folder:
            manager = TaskManager()
            activity = DesktopActivity(manager, Path(folder))
            self.assertIsNone(activity.snapshot()['contact'])
            manager.add_task('a', {'taskId': 'a', 'fileName': 'test.pdf', 'finished': False,
                                   'active': True, 'startTime': '2026-01-01',
                                   'config': {'apiKey': 'DO-NOT-STORE'},
                                   'message': 'api_key=SECRET Bearer TOKEN https://example.com/?key=URLSECRET'})
            activity.flush()
            text = activity.path.read_text('utf-8')
            for secret in ('DO-NOT-STORE', 'SECRET', 'TOKEN', 'URLSECRET'):
                self.assertNotIn(secret, text)
            activity.seen('/translate')
            self.assertEqual(activity.snapshot()['contact']['route'], '/translate')
            new_manager = TaskManager()
            restored = DesktopActivity(new_manager, Path(folder))
            self.assertEqual(restored.snapshot()['tasks'][0]['status'], '已中断')
            self.assertEqual(new_manager.get_history()[0]['status'], 'failed')
            self.assertIn('已中断', new_manager.get_history()[0]['error'])
            self.assertIsNone(restored.snapshot()['contact'])


if __name__ == '__main__':
    unittest.main()
