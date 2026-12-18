"""IKUN desktop adapter. Upstream server/ is kept byte-for-byte unchanged."""
import argparse
import json
import os
from pathlib import Path
import shutil
import sys
import threading

def main():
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
    for name in ['home', 'cache', 'tmp', 'logs', 'config', 'translated', 'wenyi']:
        (data / name).mkdir(parents=True, exist_ok=True)
    os.environ.update({
        'IKUN_DATA_DIR': str(data), 'HOME': str(data / 'home'), 'USERPROFILE': str(data / 'home'),
        'APPDATA': str(data / 'config'), 'LOCALAPPDATA': str(data / 'cache'),
        'XDG_CACHE_HOME': str(data / 'home' / '.cache'), 'XDG_CONFIG_HOME': str(data / 'config'),
        'TEMP': str(data / 'tmp'), 'TMP': str(data / 'tmp'), 'TMPDIR': str(data / 'tmp'),
        'PYTHONNOUSERSITE': '1', 'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONUTF8': '1',
        'PYTHONUNBUFFERED': '1', 'PYTHONPATH': str(here),
        'TIKTOKEN_CACHE_DIR': str(data / 'home' / '.cache' / 'tiktoken'),
        'HF_HUB_OFFLINE': '1', 'HF_HUB_DISABLE_TELEMETRY': '1', 'GRADIO_ANALYTICS_ENABLED': 'False',
        'ZOTERO_WENYI_DATA_DIR': str(data / 'wenyi'),
        'ZOTERO_WENYI_CACHE_DIR': str(data / 'cache' / 'wenyi'),
    })
    os.environ.pop('PYTHONHOME', None)
    os.chdir(data)
    from desktop_runtime import protect_runtime, own_process_tree
    job = own_process_tree(opts.parent_pid)
    protect_runtime()
    # Copy only missing/changed immutable assets with streamed hashing and sync marker.
    assets = here.parent / 'offline-assets'
    manifest_bytes = (assets / 'manifest.json').read_bytes()
    manifest = json.loads(manifest_bytes.decode('utf-8'))
    import hashlib
    def _sha256_file(file_path):
        digest = hashlib.sha256()
        with file_path.open('rb') as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b''):
                digest.update(chunk)
        return digest.hexdigest()
    manifest_sha = hashlib.sha256(manifest_bytes).hexdigest()
    sync_marker = data / 'home' / '.ikun-assets-sync.json'
    marker_valid = False
    if sync_marker.is_file():
        try:
            saved_marker = json.loads(sync_marker.read_text('utf-8'))
            marker_valid = saved_marker.get('manifestSha256') == manifest_sha and saved_marker.get('count') == len(manifest['files'])
        except Exception:
            marker_valid = False
    print('IKUN_STAGE preparing_assets', flush=True)
    for item in manifest['files']:
        source = assets / 'home' / item['path']
        target = data / 'home' / item['path']
        if target.is_file() and target.stat().st_size == item['size']:
            if marker_valid or _sha256_file(target) == item['sha256']:
                continue
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
    tmp_marker = sync_marker.with_suffix('.tmp')
    tmp_marker.write_text(json.dumps({'manifestSha256': manifest_sha, 'count': len(manifest['files'])}), 'utf-8')
    tmp_marker.replace(sync_marker)
    print('IKUN_STAGE starting_server', flush=True)
    sys.path.insert(0, str(here / 'upstream'))
    import server
    from types import SimpleNamespace
    server.config_folder = str(data / 'config')
    server.output_folder = str(data / 'translated')
    server.config_path = {key: str(data / 'config' / name) for key, name in [('pdf2zh', 'config.json'), ('pdf2zh_next', 'config.toml'), ('venv', 'venv.json')]}
    for example in (here / 'upstream' / 'config').glob('*.example'):
        shutil.copy2(example, data / 'config' / example.name)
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
    from flask import request, jsonify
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
        if 'Zotero' in request.user_agent.string or (request.method == 'POST' and request.path in ('/translate', '/compare', '/crop', '/crop-compare') and (request.get_json(silent=True) or {}).get('fileName')):
            activity.seen(request.path)
        if request.path == '/translate':
            body = request.get_json(silent=True) or {}
            if body.get('engine') != 'pdf2zh_next':
                return jsonify(status='error', message='请在 Zotero 中选择 pdf2zh_next；此桌面版仅内置该引擎。'), 400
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
    print(f'IKUN_READY 127.0.0.1:{opts.port}', flush=True)
    try:
        httpd.serve_forever()
    finally:
        httpd.server_close()
        if hasattr(translator, 'hymt') and hasattr(translator.hymt, 'close'):
            translator.hymt.close()
        translator.wenyi.close()
    # Process exit closes our Job Object and terminates remaining descendants.

if __name__ == '__main__':
    main()
