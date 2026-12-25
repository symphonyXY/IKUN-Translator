"""Retain actionable provider errors before Rich's traceback pushes them out of the tail."""
import re
import threading
from collections import deque
from functools import wraps


class EngineServiceError(RuntimeError):
    def __init__(self, info):
        self.info = info
        super().__init__(f"{info['userMessage']} {info['hint']}")


class EngineDiagnostics:
    def __init__(self, command):
        self.google = '--google' in command
        self.lines = deque(maxlen=4)
        self.rate_limited = False
        self.google_failure = None

    def feed(self, line):
        line = re.sub(r'\x1b\[[0-9;]*[A-Za-z]', '', line).strip()
        self.lines.append(line)
        text = ' '.join(self.lines)
        if self.google and line.startswith('IKUN_GOOGLE_FAILURE '):
            self.google_failure = line.split(' ', 1)[1].strip()
        if re.search(r'\b429\s+(?:Client\s+Error|Too\s+Many\s+Requests)\b|\b(?:HTTPError|HTTP|status(?:\s+code)?|error\s+code)\s*[:=]?\s*429\b|rate_limit_exceeded', text, re.I):
            self.rate_limited = True

    def failure(self):
        if self.google_failure:
            blocked = self.google_failure == 'blocked'
            message = 'Google 返回 HTTP 429 / 验证拦截，已暂停请求。' if blocked else 'Google 翻译未完成，已停止任务。'
            if self.google_failure == 'rate_limit':
                message = 'Google 返回 HTTP 429，按服务端要求等待并重试后仍未恢复。'
            elif self.google_failure == 'timeout':
                message = 'Google 连接或排队超时，已结束本次重试。'
            elif self.google_failure == 'format':
                message = 'Google 返回了无法识别的翻译响应，已停止任务。'
            hint = 'Google 当前接口要求验证，已暂停自动请求；请稍后重试。' if blocked else '已启用自动排队与有限重试；请查看任务日志中的服务状态后重试。'
            if self.google_failure == 'format':
                hint = '需要检查 Google 接口兼容性；调整 QPS 不能修复响应格式。'
            return EngineServiceError({'errorCode': 'GOOGLE_ACCESS_BLOCKED' if blocked else 'GOOGLE_REQUEST_FAILED', 'userMessage': message, 'hint': hint})
        if not self.rate_limited:
            return None
        provider = 'Google 翻译服务' if self.google else '翻译服务'
        hint = ('请稍后重试，或在 Zotero → 设置 → PDF2zh 中切换到已配置的翻译服务。'
                '可将 QPS 降为 1；如果当前网络出口已受限，降低并发仍可能失败。') if self.google else (
                    '请检查服务额度及请求频率，将 QPS 降低后稍候重试，或切换已配置的翻译服务。')
        return EngineServiceError({'errorCode': 'API_RATE_LIMIT', 'userMessage': f'{provider}返回 HTTP 429（请求受限）。', 'hint': hint})


def install_error_reporting(translator_class):
    # The upstream executor's tail is global. Keep this evidence local to each job
    # so a concurrent successful task cannot erase or inherit another job's error.
    context = threading.local()
    original_translate = translator_class.translate_pdf_next
    original_classify = translator_class._classify_exc

    @wraps(original_translate)
    def translate(self, *args, **kwargs):
        context.diagnostic = None
        try:
            return original_translate(self, *args, **kwargs)
        except Exception as exc:
            diagnostic = context.diagnostic
            friendly = diagnostic.failure() if diagnostic else None
            if friendly is not None:
                raise friendly from exc
            raise
        finally:
            context.diagnostic = None

    def classify(cls, exc, task_id=None):
        if isinstance(exc, EngineServiceError):
            return exc.info.copy()
        try:
            return original_classify(exc, task_id=task_id)
        except TypeError:
            return original_classify(exc)

    translator_class.translate_pdf_next = translate
    translator_class._classify_exc = classmethod(classify)
    return context
