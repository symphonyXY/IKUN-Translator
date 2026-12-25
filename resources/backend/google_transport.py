"""Google web RPC adapter with bounded retry and shared service cooldown.

Uses the current web translation protocol instead of the obsolete /m HTML page.
QPS and worker counts remain controlled by the plugin and upstream engine.
"""
import contextlib
import json
import math
import os
from pathlib import Path
import random
import re
import threading
import time
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit

import requests

_thread_lock = threading.Lock()
_sessions = threading.local()
RPC_ENDPOINT = 'https://translate.google.com/_/TranslateWebserverUi/data/batchexecute'


def rpc_body(text, source, target):
    arguments = json.dumps([[text, source, target, True], [None]], ensure_ascii=False, separators=(',', ':'))
    return {'f.req': json.dumps([[['MkEWBc', arguments, None, 'generic']]], ensure_ascii=False, separators=(',', ':'))}


def parse_rpc_response(text):
    # Batchexecute returns an XSSI prefix and length-prefixed JSON frames.
    # Decode only the matching RPC payload, never metadata or echoed source text.
    decoder = json.JSONDecoder()
    # Decode complete frames, including JSON pretty-printed over several lines.
    # str.splitlines() also splits literal U+2028/U+0085 inside JSON strings.
    for match in re.finditer(r'(?m)^[ \t]*\[', text):
        try:
            records, _ = decoder.raw_decode(text, match.end() - 1)
        except ValueError:
            continue
        for record in records if isinstance(records, list) else []:
            if not isinstance(record, list) or len(record) < 3 or record[:2] != ['wrb.fr', 'MkEWBc']:
                continue
            try:
                payload = json.loads(record[2])
                segments = payload[1][0][0][5]
                parts = [part[0] for part in segments]
                if not parts or not all(isinstance(part, str) for part in parts):
                    raise ValueError('missing segments')
                result = (' ' if payload[1][0][0][3] else '').join(parts)
                if not result.strip():
                    raise ValueError('empty translation')
                return result
            except (ValueError, TypeError, IndexError, KeyError):
                break
    raise GoogleTransportError('format', 'Google 未返回有效的翻译 RPC 结果；已停止，避免将错误响应当作译文。')


class GoogleTransportError(RuntimeError):
    def __init__(self, kind, message):
        self.kind = kind
        super().__init__(message)

    def __reduce__(self):
        return type(self), (self.kind, str(self))


def status(message):
    print('IKUN_PROVIDER_STATUS ' + json.dumps({'message': message}, ensure_ascii=False), flush=True)


def retry_after(value, now):
    try:
        seconds = float(value)
        return max(0, seconds) if math.isfinite(seconds) else 0
    except (TypeError, ValueError):
        try:
            return max(0, parsedate_to_datetime(value).timestamp() - now)
        except (TypeError, ValueError, OverflowError):
            return 0


class GoogleGate:
    def __init__(self, folder, clock=time.time, monotonic=time.monotonic, sleep=time.sleep):
        self.folder = Path(folder)
        self.folder.mkdir(parents=True, exist_ok=True)
        self.clock, self.monotonic, self.sleep = clock, monotonic, sleep
        self.state_path = self.folder / 'state.json'

    @contextlib.contextmanager
    def locked(self, deadline):
        # An OS lock releases automatically when a cancelled engine is killed.
        if not _thread_lock.acquire(timeout=max(0, deadline - self.monotonic())):
            raise GoogleTransportError('timeout', 'Google 请求排队超时，请稍后重试。')
        try:
            with self.file_locked(deadline):
                yield
        finally:
            _thread_lock.release()

    @contextlib.contextmanager
    def file_locked(self, deadline):
        import msvcrt
        with open(self.folder / 'request.lock', 'a+b') as handle:
            if handle.seek(0, 2) == 0:
                handle.write(b'0'); handle.flush()
            while True:
                try:
                    handle.seek(0)
                    msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
                    break
                except OSError:
                    if self.monotonic() >= deadline:
                        raise GoogleTransportError('timeout', 'Google 请求排队超时，请稍后重试。')
                    self.sleep(0.2)
            try:
                yield
            finally:
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)

    def read(self):
        try:
            return json.loads(self.state_path.read_text('utf-8'))
        except (OSError, ValueError):
            return {}

    def save(self, state):
        temporary = self.state_path.with_suffix('.tmp')
        temporary.write_text(json.dumps(state), 'utf-8')
        temporary.replace(self.state_path)

    def wait(self, state, deadline, report):
        now = self.clock()
        if state.get('blocked_until', 0) > now:
            raise GoogleTransportError('blocked', 'Google HTTP 429 / 验证拦截仍处于冷却期；更改 QPS 无法解除。')
        delay = max(0, state.get('next_at', 0) - now)
        if delay > deadline - self.monotonic():
            raise GoogleTransportError('rate_limit', 'Google HTTP 429：服务端要求继续等待，本次任务已停止。')
        if delay > 2:
            report(f'Google 正在冷却，约 {math.ceil(delay)} 秒后重试（遵守服务端限速）')
        if delay:
            self.sleep(delay)

    def ready(self, deadline, report):
        while True:
            with self.locked(deadline):
                state = self.read()
            self.wait(state, deadline, report)
            # A concurrent worker may have extended the cooldown while we waited.
            with self.locked(deadline):
                current = self.read()
                if current.get('blocked_until', 0) <= self.clock() and current.get('next_at', 0) <= self.clock():
                    return

    def defer(self, seconds, deadline, blocked=False):
        with self.locked(deadline):
            state = self.read()
            key = 'blocked_until' if blocked else 'next_at'
            state[key] = max(state.get(key, 0), self.clock() + seconds)
            self.save(state)


def translate(translator, text, gate, report=status, jitter=lambda: random.uniform(0, 1)):
    # Google treats a URL-only paragraph as a website-translation request and
    # returns a link instead of translated segments. Preserve DOI/citation URLs
    # verbatim; sending them for language translation would damage references.
    if re.fullmatch(r'https?://[^\s]+', text.strip(), re.I):
        return text
    deadline = gate.monotonic() + 180
    # Split without discarding the upstream translator's >5000-character tail.
    chunks = [text[i:i + 4500] for i in range(0, len(text), 4500)] or ['']
    results = []
    for index, chunk in enumerate(chunks):
        if not chunk:
            continue
        for attempt in range(4):
            if (index or attempt) and getattr(translator, 'rate_limiter', None):
                translator.rate_limiter.wait()
            gate.ready(deadline, report)
            if gate.monotonic() >= deadline:
                raise GoogleTransportError('timeout', 'Google 翻译请求超时。')
            response = None
            try:
                response = translator.session.post(RPC_ENDPOINT,
                    params={'rpcids': 'MkEWBc', 'rt': 'c'}, data=rpc_body(chunk, translator.lang_in, translator.lang_out),
                    headers=translator.headers, timeout=(10, 20))
                parsed = urlsplit(response.url)
                challenged = '/sorry/' in parsed.path or '/recaptcha/' in parsed.path
                is_html = response.text.lstrip().lower().startswith(('<html', '<!doctype html'))
                challenged = challenged or (is_html and bool(re.search(r'g-recaptcha|unusual traffic|automated queries', response.text, re.I)))
                if challenged:
                    gate.defer(max(300, retry_after(response.headers.get('Retry-After'), gate.clock())), deadline, blocked=True)
                    raise GoogleTransportError('blocked', 'Google HTTP 429 / 验证页面拦截；已停止重复请求，QPS 设置无法解除服务端限制。')
                if response.status_code == 429 or response.status_code in (500, 502, 503, 504):
                    delay = max(5 * (2 ** attempt) + jitter(), retry_after(response.headers.get('Retry-After'), gate.clock()))
                    gate.defer(delay, deadline)
                    if attempt == 3:
                        kind = 'rate_limit' if response.status_code == 429 else 'unavailable'
                        raise GoogleTransportError(kind, f'Google HTTP {response.status_code}：等待并重试后服务仍不可用。')
                    report(f'Google HTTP {response.status_code}，等待约 {math.ceil(delay)} 秒后重试（{attempt + 1}/3）')
                    continue
                if response.status_code != 200:
                    raise GoogleTransportError('unavailable', f'Google 返回 HTTP {response.status_code}，未取得译文。')
                try:
                    result = parse_rpc_response(response.text)
                except GoogleTransportError:
                    # A 200 response can still contain an empty/error RPC frame.
                    # Do not mark a paragraph failed before bounded recovery,
                    # and never substitute the source or error body as a result.
                    if is_html or attempt == 3:
                        raise
                    delay = 5 * (2 ** attempt) + jitter()
                    gate.defer(delay, deadline)
                    report(f'Google 暂未返回有效译文，约 {math.ceil(delay)} 秒后重试（{attempt + 1}/3）')
                    continue
                from pdf2zh_next.translator.translator_impl.google import remove_control_characters
                results.append(remove_control_characters(result))
                break
            except (requests.Timeout, requests.ConnectionError):
                if attempt == 3:
                    raise GoogleTransportError('timeout', 'Google 连接超时或网络不可用；已结束重试。') from None
                delay = 5 * (2 ** attempt) + jitter()
                gate.defer(delay, deadline)
                report(f'Google 连接异常，约 {math.ceil(delay)} 秒后重试（{attempt + 1}/3）')
            finally:
                if response is not None:
                    response.close()
    return ''.join(results)


def install():
    from pdf2zh_next.translator.translator_impl.google import GoogleTranslator
    if getattr(GoogleTranslator, '_ikun_transport', False):
        return
    GoogleTranslator._ikun_transport = True

    def do_translate(self, text, rate_limit_params=None):
        # New protocol has its own cooldown; old /m rejection is not evidence
        # that the working RPC endpoint is blocked.
        gate = GoogleGate(Path(os.environ['IKUN_DATA_DIR']) / 'cache' / 'google-rpc')
        if not hasattr(_sessions, 'google'):
            _sessions.google = requests.Session()
        from types import SimpleNamespace
        transport = SimpleNamespace(session=_sessions.google, lang_in=self.lang_in, lang_out=self.lang_out,
                                    rate_limiter=self.rate_limiter, headers={'User-Agent': 'IKUN-Translator/0.2.0'})
        try:
            return translate(transport, text, gate)
        except GoogleTransportError as error:
            # The engine can catch paragraph exceptions and continue. A terminal
            # marker makes the desktop reject such partial output as success.
            print('IKUN_GOOGLE_FAILURE ' + error.kind, flush=True)
            raise

    GoogleTranslator.do_translate = do_translate
