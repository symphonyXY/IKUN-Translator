"""Zero-copy read-only offline BabelDOC assets, core CN/EN warmup & writable gate isolation."""
from importlib.abc import MetaPathFinder
import os
from pathlib import Path
import sys

_READONLY_SUBFOLDERS = frozenset({'models', 'fonts', 'cmap', 'tiktoken'})
# 简体中文 + 英文核心离线字体（精确对应 BabelDOC CN_FONT_FAMILY ∪ EN_FONT_FAMILY）
CORE_OFFLINE_FONTS = frozenset({
    'LXGWWenKaiGB-Regular.1.520.ttf',
    'SourceHanSerifCN-Bold.ttf',
    'SourceHanSerifCN-Regular.ttf',
    'SourceHanSansCN-Bold.ttf',
    'SourceHanSansCN-Regular.ttf',
    'GoNotoKurrent-Regular.ttf',
    'GoNotoKurrent-Bold.ttf',
    'NotoSans-Regular.ttf',
    'NotoSans-Bold.ttf',
    'NotoSans-Italic.ttf',
    'NotoSans-BoldItalic.ttf',
    'NotoSerif-Regular.ttf',
    'NotoSerif-Bold.ttf',
    'NotoSerif-Italic.ttf',
    'NotoSerif-BoldItalic.ttf',
})
_installed = False


def _patch_babeldoc_const(module, offline_root):
    if getattr(module, '_ikun_zero_copy', False):
        return
    module._ikun_zero_copy = True
    original = module.get_cache_file_path

    def get_cache_file_path(filename, sub_folder=None):
        if sub_folder is not None:
            clean = str(sub_folder).strip('/\\')
            if clean in _READONLY_SUBFOLDERS:
                candidate = offline_root / clean / filename
                if candidate.is_file():
                    return candidate
        return original(filename, sub_folder)

    module.get_cache_file_path = get_cache_file_path
    tiktoken_dir = offline_root / 'tiktoken'
    if tiktoken_dir.is_dir():
        module.TIKTOKEN_CACHE_FOLDER = tiktoken_dir
        os.environ['TIKTOKEN_CACHE_DIR'] = str(tiktoken_dir)


def _patch_babeldoc_assets(module, offline_root):
    """Warmup verifies bundled core CN/EN offline fonts without forcing network for JP/KR/TW/HK.

    Non-core fonts remain downloadable on demand into the writable user cache directory whenever
    a user explicitly translates into Japanese, Korean, or Traditional Chinese.
    """
    if getattr(module, '_ikun_core_fonts_warmup', False):
        return
    module._ikun_core_fonts_warmup = True
    original_download_all = getattr(module, 'download_all_fonts_async', None)
    if not callable(original_download_all):
        return

    async def download_all_fonts_async(client=None):
        metadata = getattr(module, 'EMBEDDING_FONT_METADATA', {})
        verify = getattr(module, 'verify_file', None)
        get_path = getattr(module, 'get_cache_file_path', None)
        if callable(verify) and callable(get_path) and metadata:
            fonts_dir = offline_root / 'fonts'
            bundled_names = set(CORE_OFFLINE_FONTS)
            if fonts_dir.is_dir():
                for item in fonts_dir.iterdir():
                    if item.is_file() and item.name in metadata:
                        bundled_names.add(item.name)
            core_targets = [name for name in bundled_names if name in metadata]
            if core_targets and all(
                verify(get_path(name, 'fonts'), metadata[name]['sha3_256'])
                for name in core_targets
            ):
                return
        return await original_download_all(client=client)

    module.download_all_fonts_async = download_all_fonts_async


def _patch_free_routes(module, data_root):
    if getattr(module, '_ikun_gate_isolated', False):
        return
    module._ikun_gate_isolated = True
    gate_path = data_root / 'cache' / 'hybrid.sqlite3'

    def _shared_gate():
        return module.Gate(gate_path)

    module._shared_gate = _shared_gate


class _PostImportHook(MetaPathFinder):
    def __init__(self, hooks):
        self._hooks = hooks
        self._active = set()

    def find_spec(self, fullname, path, target=None):
        hook = self._hooks.get(fullname)
        if hook is None or fullname in self._active:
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
                if spec is not None and spec.loader is not None:
                    loader = spec.loader
                    orig_exec = getattr(loader, 'exec_module', None)
                    if callable(orig_exec):
                        def _wrapped_exec(module, _orig=orig_exec, _hook=hook):
                            _orig(module)
                            _hook(module)
                        loader.exec_module = _wrapped_exec
                    return spec
            return None
        finally:
            self._active.discard(fullname)


def install(offline_babeldoc_dir=None, data_dir=None):
    global _installed
    if _installed:
        return
    offline_env = offline_babeldoc_dir or os.environ.get('IKUN_OFFLINE_ASSETS_DIR')
    data_env = data_dir or os.environ.get('IKUN_DATA_DIR')
    hooks = {}

    if offline_env:
        offline_root = Path(offline_env).resolve()
        if offline_root.is_dir():
            tiktoken_dir = offline_root / 'tiktoken'
            if tiktoken_dir.is_dir():
                os.environ['TIKTOKEN_CACHE_DIR'] = str(tiktoken_dir)
            if 'babeldoc.const' in sys.modules:
                _patch_babeldoc_const(sys.modules['babeldoc.const'], offline_root)
            else:
                hooks['babeldoc.const'] = lambda mod, r=offline_root: _patch_babeldoc_const(mod, r)
            if 'babeldoc.assets.assets' in sys.modules:
                _patch_babeldoc_assets(sys.modules['babeldoc.assets.assets'], offline_root)
            else:
                hooks['babeldoc.assets.assets'] = lambda mod, r=offline_root: _patch_babeldoc_assets(mod, r)

    if data_env:
        data_root = Path(data_env).resolve()
        if 'utils.free_routes' in sys.modules:
            _patch_free_routes(sys.modules['utils.free_routes'], data_root)
        else:
            hooks['utils.free_routes'] = lambda mod, r=data_root: _patch_free_routes(mod, r)

    if hooks:
        sys.meta_path.insert(0, _PostImportHook(hooks))
    _installed = True
