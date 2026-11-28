"""Desktop-only, credential-free activity snapshots; upstream routes stay intact."""
import json
import re
import threading
import time
from datetime import datetime

FIELDS = ('taskId', 'fileName', 'status', 'message', 'progress', 'service',
          'active', 'finished', 'startTime', 'endTime', 'fileList')


def safe_text(value):
    if not isinstance(value, str):
        return value
    value = re.sub(r'https?://\S+', '[服务地址已隐藏]', value)
    value = re.sub(r'\bBearer\s+\S+|\bsk-[\w-]+', '[REDACTED]', value, flags=re.I)
    return re.sub(r'''((?:[\w-]*(?:api[_ -]?key|token|secret|password)[\w-]*|authorization)["']?\s*[:=]\s*["']?)([^\s,"'}]+)''', r'\1[REDACTED]', value, flags=re.I)


class DesktopActivity:
    def __init__(self, manager, data):
        self.manager = manager
        self.path = data / 'desktop-activity.json'
        self.lock = threading.RLock()
        self.last_write = 0
        self.contact = None
        self.tasks = {}
        try:
            saved = json.loads(self.path.read_text('utf-8'))
            for item in saved.get('tasks', [])[:200]:
                task = {k: item[k] for k in FIELDS if k in item}
                if not task.get('finished'):
                    task.update(status='已中断', active=False, finished=True,
                                message='上次服务退出或重启，任务已中断；请在 Zotero 中重新提交。')
                self.tasks[task['taskId']] = task
        except (OSError, ValueError, KeyError, TypeError):
            pass
        self.flush()
        # Official plugin polls tasks/history for up to three hours. Restore an
        # explicit failure for interrupted jobs so a restart cannot leave it waiting.
        with manager.lock:
            for task in self.tasks.values():
                status = {'已中断': 'failed', '失败': 'failed', '已取消': 'cancelled', '完成': 'success'}.get(task.get('status'))
                if status and (status != 'success' or task.get('fileList')):
                    restored = {**task, 'status': status}
                    if status != 'success':
                        restored['error'] = task.get('message', '上次任务未完成，请重新提交')
                    manager.progress_history.append(restored)
        for method in ('add_task', 'update_task', 'complete_task'):
            original = getattr(manager, method)
            def wrapped(task_id, *args, _original=original, **kwargs):
                result = _original(task_id, *args, **kwargs)
                task = manager.get_task(task_id)
                if task:
                    with self.lock:
                        self.tasks[task_id] = {k: safe_text(task[k]) for k in FIELDS if k in task}
                        self.tasks[task_id]['taskId'] = task_id
                        if task.get('finished') or time.monotonic() - self.last_write > 2:
                            self.flush()
                return result
            setattr(manager, method, wrapped)

    def flush(self):
        with self.lock:
            self.tasks = dict(sorted(self.tasks.items(), key=lambda pair: pair[1].get('startTime', ''), reverse=True)[:200])
            temp = self.path.with_suffix('.tmp')
            temp.write_text(json.dumps({'tasks': list(self.tasks.values())}, ensure_ascii=False), 'utf-8')
            temp.replace(self.path)
            self.last_write = time.monotonic()

    def seen(self, route):
        with self.lock:
            self.contact = {'at': datetime.now().astimezone().isoformat(), 'route': route}

    def snapshot(self):
        with self.lock:
            tasks = sorted(self.tasks.values(), key=lambda t: t.get('startTime', ''), reverse=True)
            return {'contact': self.contact, 'tasks': tasks}
