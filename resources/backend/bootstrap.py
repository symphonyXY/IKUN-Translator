"""IKUN desktop adapter. Upstream server/ is kept byte-for-byte unchanged."""
import argparse
import importlib
from importlib.abc import MetaPathFinder
import importlib.util
import json
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import shutil
import sys
import threading
import time
import types


class _LazyModuleFinder(MetaPathFinder):
    """Defer heavy PDF libraries (pymupdf) until first attribute access inside the HTTP server."""

    def __init__(self, target_names):
        self._targets = set(target_names)
        self._active = set()

    def find_spec(self, fullname, path, target=None):
        if fullname not in self._targets or fullname in self._active:
            return None
        self._active.add(fullname)
        try:
            for finder in sys.meta_path:
                if finder is self:
                    continue
                find_spec = getattr(finder, 'find_spec', None)
                if not find_spec:
                    continue
                spec = find_spec(fullname, path, target)
                if spec is not None and spec.loader is not None and hasattr(spec.loader, 'exec_module'):
                    spec.loader = importlib.util.LazyLoader(spec.loader)
                    self._targets.discard(fullname)
                    return spec
            return None
        finally:
            self._active.discard(fullname)


class _LazyPdfReadError(Exception):
    """Placeholder until real pypdf.errors.PdfReadError is loaded."""


class _LazyPdfReaderProxy:
    """Defer importing pypdf (and cryptography/PIL) until PdfReader is actually instantiated."""

    _real = None

    @classmethod
    def _load(cls):
        if cls._real is None:
            sys.modules.pop('pypdf', None)
            sys.modules.pop('pypdf.errors', None)
            real_mod = importlib.import_module('pypdf')
            real_err = importlib.import_module('pypdf.errors').PdfReadError
            cls._real = real_mod.PdfReader
            for mod_name in ('server', 'utils.wenyi'):
                mod = sys.modules.get(mod_name)
                if mod is not None:
                    if getattr(mod, 'PdfReader', None) is cls:
                        mod.PdfReader = cls._real
                    if getattr(mod, 'PdfReadError', None) is _LazyPdfReadError:
                        mod.PdfReadError = real_err
        return cls._real

    def __new__(cls, *args, **kwargs):
        return cls._load()(*args, **kwargs)


def _install_server_lazy_imports():
    """Keep upstream/server.py untouched while skipping heavy PDF DLL loads during cold boot."""
    finder = _LazyModuleFinder({'pymupdf'})
    sys.meta_path.insert(0, finder)
    stub_pypdf = None
    stub_pypdf_errors = None
    if 'pypdf' not in sys.modules:
        stub_pypdf = types.ModuleType('pypdf')
        stub_pypdf.__path__ = []
        stub_pypdf.PdfReader = _LazyPdfReaderProxy
        stub_pypdf_errors = types.ModuleType('pypdf.errors')
        stub_pypdf_errors.PdfReadError = _LazyPdfReadError
        stub_pypdf.errors = stub_pypdf_errors
        sys.modules['pypdf'] = stub_pypdf
        sys.modules['pypdf.errors'] = stub_pypdf_errors

    def cleanup():
        if finder in sys.meta_path:
            sys.meta_path.remove(finder)
        if stub_pypdf is not None and sys.modules.get('pypdf') is stub_pypdf:
            sys.modules.pop('pypdf', None)
        if stub_pypdf_errors is not None and sys.modules.get('pypdf.errors') is stub_pypdf_errors:
            sys.modules.pop('pypdf.errors', None)

    return cleanup


def strip_upstream_google_route(command):
    """Prevent upstream free_routes._google (/m endpoint) from overwriting IKUN's web RPC transport."""
    filtered = []
    index = 0
    while index < len(command):
        token = command[index]
        if token == '--zotero-chat-provider' and index + 1 < len(command) and command[index + 1] == 'google':
            index += 2
            continue
        if token == '--zotero-chat-provider=google':
            index += 1
            continue
        filtered.append(token)
        index += 1
    return filtered


def normalize_desktop_stage_message(message):
    """Rewrite upstream CLI asset-download wording for IKUN's offline-bundled desktop runtime."""
    text = str(message or '')
    if '首次翻译所需资源' in text:
        return '正在校验并加载本地离线模型与字体'
    return text


def _attach_omni_paper(translator, data, here, port, real_user_home):
    """Mount upstream OmniPaper with isolated data/cache/logs while keeping real Zotero pairing."""
    translator.app.config['OMNI_STATUS'] = 'disabled'
    try:
        import omni_local
    except ImportError:
        return None

    # Pre-configure logger into user dataDir/logs so upstream/logs/ is never created.
    omni_log = logging.getLogger('omni_paper.local')
    if not omni_log.handlers:
        (data / 'logs').mkdir(parents=True, exist_ok=True)
        sink = RotatingFileHandler(
            data / 'logs' / 'omni-paper.log',
            maxBytes=512_000,
            backupCount=2,
            encoding='utf-8',
            delay=True,
        )
        sink.setFormatter(logging.Formatter('%(asctime)s %(message)s'))
        try:
            from utils.logging_setup import SecretRedactingFilter
            sink.addFilter(SecretRedactingFilter())
        except ImportError:
            pass
        omni_log.addHandler(sink)
        omni_log.propagate = False
        omni_log.setLevel(logging.INFO)

    translator.app.config['OMNI_DATA_DIR'] = str(data / 'omni-paper')
    translator.app.config['OMNI_OUTPUT_DIR'] = str(data / 'translated' / 'omni-paper')
    translator.app.config['OMNI_HYMT'] = getattr(translator, 'hymt', None)
    translator.app.config['OMNI_NEXT_RUNTIME'] = lambda: (
        sys.executable,
        {
            **os.environ,
            'PYTHONPATH': str(here) + os.pathsep + str(here / 'upstream'),
            'IKUN_ENGINE_JOB': '1',
        },
    )

    isolated = bool(
        os.environ.get('IKUN_ISOLATED_TEST')
        or os.environ.get('IKUN_QA_DATA_DIR')
        or os.environ.get('IKUN_BLOCK_EXTERNAL') == '1'
    )
    saved_home = os.environ.get('HOME')
    saved_profile = os.environ.get('USERPROFILE')
    try:
        # In normal user runs, write pairing metadata to real %USERPROFILE%\.zotero-pdf2zh so Zotero discovers it.
        if not isolated and real_user_home:
            os.environ['HOME'] = real_user_home
            os.environ['USERPROFILE'] = real_user_home
        close_omni = omni_local.attach(translator.app, port)
        translator.app.config['OMNI_STATUS'] = 'ready'
        return close_omni
    except Exception as exc:
        translator.app.config['OMNI_STATUS'] = 'failed'
        print(f'[IKUN] OmniPaper unavailable: {exc}', file=sys.stderr, flush=True)
        return None
    finally:
        if saved_home is not None:
            os.environ['HOME'] = saved_home
        if saved_profile is not None:
            os.environ['USERPROFILE'] = saved_profile


def main():
    boot_started = time.perf_counter()
    real_user_home = os.environ.get('USERPROFILE') or os.environ.get('HOME') or ''
    parser = argparse.ArgumentParser()
    parser.add_argument('--data-dir', required=True)
    parser.add_argument('--port', type=int, default=8890)
    parser.add_argument('--parent-pid', type=int, default=0)
    opts = parser.parse_args()
    if not 1024 <= opts.port <= 65535:
        parser.error('port must be 1024..65535')
    if sys.version_info[:2] != (3, 12):
        raise RuntimeError('Bundled Python 3.12 is required')
    here = Path(__file__).resolve().parent
    data = Path(opts.data_dir).resolve()
    if data == here or here.parent in data.parents:
        raise RuntimeError('User data must be outside resources')
    for name in ['home', 'cache', 'tmp', 'logs', 'config', 'translated', 'wenyi', 'omni-paper']:
        (data / name).mkdir(parents=True, exist_ok=True)
    (data / 'translated' / 'omni-paper').mkdir(parents=True, exist_ok=True)
    assets = here.parent / 'offline-assets'
    offline_babeldoc = (assets / 'home' / '.cache' / 'babeldoc').resolve()
    if not offline_babeldoc.is_dir():
        raise RuntimeError(f'Offline BabelDOC assets directory missing: {offline_babeldoc}')
    os.environ.update({
        'IKUN_DATA_DIR': str(data), 'HOME': str(data / 'home'), 'USERPROFILE': str(data / 'home'),
        'APPDATA': str(data / 'config'), 'LOCALAPPDATA': str(data / 'cache'),
        'XDG_CACHE_HOME': str(data / 'home' / '.cache'), 'XDG_CONFIG_HOME': str(data / 'config'),
        'TEMP': str(data / 'tmp'), 'TMP': str(data / 'tmp'), 'TMPDIR': str(data / 'tmp'),
        'PYTHONNOUSERSITE': '1', 'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONUTF8': '1',
        'PYTHONUNBUFFERED': '1', 'PYTHONPATH': str(here),
        'IKUN_OFFLINE_ASSETS_DIR': str(offline_babeldoc),
        'TIKTOKEN_CACHE_DIR': str(offline_babeldoc / 'tiktoken'),
        'HF_HUB_OFFLINE': '1', 'HF_HUB_DISABLE_TELEMETRY': '1', 'GRADIO_ANALYTICS_ENABLED': 'False',
        'ZOTERO_WENYI_DATA_DIR': str(data / 'wenyi'),
        'ZOTERO_WENYI_CACHE_DIR': str(data / 'cache' / 'wenyi'),
        'OMNI_TEXMF': str(data / 'cache' / 'omni-texmf'),
        'OMNI_WIN_PROFILE': str(data / 'cache' / 'omni-win-profile'),
        'OMNI_ARXIV_CACHE': str(data / 'cache' / 'omni-arxiv'),
    })
    os.environ.pop('PYTHONHOME', None)
    os.chdir(data)
    from desktop_runtime import protect_runtime, own_process_tree
    job = own_process_tree(opts.parent_pid)
    isolated = bool(
        os.environ.get('IKUN_ISOLATED_TEST')
        or os.environ.get('IKUN_QA_DATA_DIR')
        or os.environ.get('IKUN_BLOCK_EXTERNAL') == '1'
    )
    pair_dirs = (Path(real_user_home) / '.zotero-pdf2zh',) if (not isolated and real_user_home) else ()
    protect_runtime(extra_writable_dirs=pair_dirs)
    # Zero-copy read-only reuse of bundled offline models, core fonts, CMap and tiktoken caches.
    from offline_assets import install as install_offline_assets
    install_offline_assets(offline_babeldoc, data)
    print('IKUN_STAGE starting_server', flush=True)
    sys.path.insert(0, str(here / 'upstream'))
    cleanup_lazy = _install_server_lazy_imports()
    try:
        import server
    finally:
        cleanup_lazy()
    from types import SimpleNamespace
    server.config_folder = str(data / 'config')
    server.output_folder = str(data / 'translated')
    server.config_path = {key: str(data / 'config' / name) for key, name in [('pdf2zh', 'config.json'), ('pdf2zh_next', 'config.toml'), ('venv', 'venv.json')]}
    for example in (here / 'upstream' / 'config').glob('*.example'):
        target = data / 'config' / example.name
        if not target.is_file() or target.stat().st_size != example.stat().st_size:
            shutil.copy2(example, target)
    server.args = SimpleNamespace(
        host='127.0.0.1',
        reuse_running=False,
        port=opts.port,
        enable_venv=False,
        skip_install=True,
        enable_winexe=False,
        winexe_path='',
        winexe_attach_console=False,
        env_tool='none',
        enable_mirror=False,
        mirror_source='',
        debug=False,
        check_update=False,
        update_mode='off',
        update_source='github',
        max_concurrent_jobs=1,
        log_level='INFO',
        log_file=None,
        wenyi_python=None,
        wenyi_bridge_url=None,
        wenyi_timeout=10800,
        wenyi_data_dir=str(data / 'wenyi'),
        wenyi_cache_dir=str(data / 'cache' / 'wenyi'),
    )
    server.prepare_path()
    import subprocess
    import utils.execute as execute
    from engine_errors import EngineDiagnostics, install_error_reporting
    error_context = install_error_reporting(server.PDFTranslator)
    from desktop_activity import DesktopActivity
    activity = DesktopActivity(server.task_manager, data)
    active = {}
    cancelled = set()
    active_lock = threading.Lock()
    stopping = threading.Event()

    import contextlib
    def piped(command, task_id, args, env_manager, extra_env=None):
        if command[0] != 'pdf2zh_next':
            raise ValueError('IKUN only bundles pdf2zh_next')
        diagnostic = EngineDiagnostics(command)
        error_context.diagnostic = diagnostic
        merged_env = {**os.environ, **(extra_env or {})}
        command = [sys.executable, '-m', 'pdf2zh_next', *command[1:]]
        if diagnostic.google:
            command = strip_upstream_google_route(command)
        command = execute.prepare_deepseek_runtime_command(command, merged_env)
        try:
            command = execute.prepare_table_runtime_command(command, env=merged_env)
        except TypeError:
            command = execute.prepare_table_runtime_command(command)
        if command[1:3] == ['-m', 'pdf2zh_next']:
            command[2] = 'pdf2zh_next.main'
        bind_ctx = (
            server.task_manager.bind_current_task(task_id)
            if hasattr(server.task_manager, 'bind_current_task')
            else contextlib.nullcontext()
        )
        with bind_ctx:
            if hasattr(execute, '_begin_engine_run'):
                execute._begin_engine_run(task_id)
            with active_lock:
                if stopping.is_set() or task_id in cancelled:
                    raise RuntimeError('Service is shutting down')
                child_env = {
                    **os.environ,
                    **(extra_env or {}),
                    'IKUN_ENGINE_JOB': '1',
                    'IKUN_GOOGLE_TRANSPORT': '1' if diagnostic.google else '0',
                }
                process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, text=True, encoding='utf-8', errors='replace', cwd=data, env=child_env)
                active[task_id] = process
            try:
                server.task_manager.update_task(task_id, {'message': '正在初始化翻译服务与本地模型', 'status': 'running'})
                if diagnostic.google:
                    server.task_manager.update_task(task_id, {'message': '正在连接 Google 网页翻译接口（QPS、Worker 使用插件设置）', 'status': 'running'})
                for line in process.stdout:
                    if line.startswith('IKUN_PROVIDER_STATUS '):
                        event = json.loads(line[len('IKUN_PROVIDER_STATUS '):])
                        if task_id not in cancelled:
                            server.task_manager.update_task(task_id, {'message': event['message'], 'status': 'running'})
                        continue
                    if line.startswith('IKUN_PROGRESS '):
                        event = json.loads(line[len('IKUN_PROGRESS '):])
                        updates = {'message': event['stage'], 'status': 'running'}
                        if 'progress' in event:
                            updates['progress'] = event['progress']
                        if task_id not in cancelled:
                            server.task_manager.update_task(task_id, updates)
                        continue
                    diagnostic.feed(line)
                    sys.stdout.write(line); sys.stdout.flush()
                    try:
                        execute._record_engine_text(line, task_id)
                    except TypeError:
                        execute._record_engine_text(line)
                    execute._parse_progress(line, task_id)
                if process.wait() != 0:
                    if hasattr(execute, '_record_engine_exit'):
                        execute._record_engine_exit(task_id, process.returncode)
                    if hasattr(execute, 'recent_engine_output'):
                        tail = execute.recent_engine_output(5, task_id=task_id)
                    else:
                        try:
                            tail = execute.engine_tail_for_error(5, task_id=task_id)
                        except TypeError:
                            tail = execute.engine_tail_for_error(5)
                    raise RuntimeError(f'Engine exited {process.returncode}: {tail}')
                if diagnostic.google_failure:
                    raise diagnostic.failure()
            finally:
                with active_lock:
                    active.pop(task_id, None)
                process.stdout.close()
    server.execute_with_progress = piped
    translator = server.PDFTranslator(server.args)
    if hasattr(translator, 'hymt'):
        translator.hymt.root = (data / 'hymt-local').resolve()
    close_omni = _attach_omni_paper(translator, data, here, opts.port, real_user_home)
    from flask import request, jsonify
    original_report_stage = getattr(server.task_manager, 'report_stage', None)
    if callable(original_report_stage):
        def report_stage(message, task_id=None, progress=None):
            return original_report_stage(
                normalize_desktop_stage_message(message),
                task_id=task_id,
                progress=progress,
            )
        server.task_manager.report_stage = report_stage
    original_complete = server.task_manager.complete_task
    def complete_task(task_id, status, *args, **kwargs):
        if task_id in cancelled and status != 'cancelled':
            return
        if stopping.is_set():
            message = '服务退出或重启，任务已中断；请在 Zotero 中重新提交。'
            original_complete(task_id, 'failed', message=message)
            server.task_manager.update_task(task_id, {'status': '已中断', 'message': message})
            return
        return original_complete(task_id, status, *args, **kwargs)
    server.task_manager.complete_task = complete_task
    def cancel_task():
        task_id = str((request.get_json(silent=True) or {}).get('taskId') or '').strip()
        if not task_id:
            return jsonify(status='error', message='taskId is required'), 400
        monitor = translator.app.extensions.get('omni_monitor')
        if monitor:
            omni_cancelled = monitor.cancel(task_id)
            if omni_cancelled is not None:
                return jsonify(
                    status='success' if omni_cancelled else 'error',
                    message='已取消' if omni_cancelled else '任务正在保存结果或已结束，无法取消。',
                ), 200 if omni_cancelled else 409
        task = server.task_manager.get_task(task_id)
        if not task:
            return jsonify(status='error', message='task not found'), 404
        if task.get('finished'):
            return jsonify(status='error', message='task already finished'), 409
        with active_lock:
            cancelled.add(task_id)
            process = active.get(task_id)
            if process and process.poll() is None:
                # Kill this task's workers only; sibling translations keep running.
                subprocess.run(['taskkill.exe', '/PID', str(process.pid), '/T', '/F'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
        if hasattr(server.task_manager, 'cancel_task'):
            server.task_manager.cancel_task(task_id, message='Cancelled by user')
        else:
            server.task_manager.complete_task(task_id, 'cancelled', 'Cancelled by user')
        return jsonify(status='success', message='已取消')
    translator.app.view_functions['task_cancel'] = cancel_task
    @translator.app.before_request
    def only_bundled_engine():
        if stopping.is_set():
            return jsonify(status='error', message='Service shutting down'), 503
        if (
            'Zotero' in request.user_agent.string
            or request.headers.get('X-Omni-Client') == 'zotero-pdf2zh'
            or (request.method == 'POST' and request.path in ('/translate', '/compare', '/crop', '/crop-compare') and (request.get_json(silent=True) or {}).get('fileName'))
        ):
            activity.seen(request.path)
        if request.path == '/translate':
            body = request.get_json(silent=True) or {}
            if body.get('engine') != 'pdf2zh_next':
                return jsonify(status='error', message='请在 Zotero 中选择 pdf2zh_next 或 OmniPaper；此桌面版仅内置这两个引擎。'), 400
    try:
        from importlib.metadata import version as _pkg_version
        bundled_engine_version = _pkg_version('pdf2zh_next')
    except Exception:
        bundled_engine_version = ''
    original_health = translator.app.view_functions['health']
    def health():
        response, code = original_health()
        payload = response.get_json()
        payload.update(desktop='IKUN Translator', pid=os.getpid(), engine='pdf2zh_next', engineVersion=bundled_engine_version, python=sys.version.split()[0], assetsReady=True)
        return jsonify(payload), code
    translator.app.view_functions['health'] = health
    @translator.app.get('/api/desktop/activity')
    def desktop_activity():
        return jsonify(activity.snapshot())
    from werkzeug.serving import make_server
    class DesktopAccessHandler(server._QuietAccessHandler):
        def log_request(self, code='-', size='-'):
            if self.path.split('?')[0] == '/api/desktop/activity' and str(code) == '200':
                return
            super().log_request(code, size)
    httpd = make_server('127.0.0.1', opts.port, translator.app, threaded=True, request_handler=DesktopAccessHandler)
    def stop():
        # stdin is a private parent-owned control channel; no shutdown HTTP route.
        sys.stdin.readline()
        stopping.set()
        activity.flush()
        with active_lock:
            for process in active.values():
                if process.poll() is None:
                    process.terminate()
        httpd.shutdown()
    threading.Thread(target=stop, daemon=True).start()
    boot_ms = round((time.perf_counter() - boot_started) * 1000, 1)
    print(f'IKUN_READY 127.0.0.1:{opts.port} boot_ms={boot_ms}', flush=True)
    try:
        httpd.serve_forever()
    finally:
        httpd.server_close()
        if close_omni:
            try:
                close_omni()
            except Exception:
                pass
        if hasattr(translator, 'hymt') and hasattr(translator.hymt, 'close'):
            translator.hymt.close()
        translator.wenyi.close()
    # Process exit closes our Job Object and terminates remaining descendants.

if __name__ == '__main__':
    main()
