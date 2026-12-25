"""Inherited by engine children. Never imported by the build environment."""
import os

if os.environ.get('IKUN_DATA_DIR'):
    try:
        from desktop_runtime import protect_runtime
        protect_runtime()
        from offline_assets import install as install_offline_assets
        install_offline_assets()
        if os.environ.get('IKUN_GOOGLE_TRANSPORT') == '1':
            from google_transport import install as install_google_transport
            install_google_transport()
        if os.environ.pop('IKUN_ENGINE_JOB', None) == '1':
            from desktop_runtime import own_process_tree
            _engine_job = own_process_tree(0)
            from engine_progress import install
            install()
    except BaseException:
        import traceback
        traceback.print_exc()
        os._exit(70)  # sitecustomize errors normally only warn; this boundary must fail closed.
