"""Pack staged Python stdlib, pure-Python packages and mixed-package .py modules into ZIP_STORED .pyc archives.

Runs ONLY against a temporary staged copy of python-runtime during release packaging.
Never touches the developer workspace's resources/python-runtime.
"""
import json
import os
from pathlib import Path
import py_compile
import shutil
import subprocess
import sys
import tempfile
import zipfile

FIXED_ZIP_TIME = (2026, 1, 1, 0, 0, 0)

# Packages kept unpacked on disk (integrity checks, AGPL source packaging, or direct filesystem/pkgutil loaders).
PINNED_UNPACKED = {
    'pdf2zh_next',
    'babeldoc',
    'certifi',
    'cv2',
    'tiktoken_ext',
}

# Non-.py files that are purely metadata/docs/debug/unused-platform artifacts and safe to drop when zipping.
IGNORABLE_NON_PY_NAMES = {
    'py.typed',
    '.keep',
    'LICENSE',
    'LICENSE.txt',
    'LICENSE.md',
    'README.md',
    'README.rst',
    'README.txt',
    'api.md',
    'completion.sh',
    'tqdm.1',
    'emscripten_fetch_worker.js',
    'ICON_LICENSE.md',
}


def compile_to_pyc_bytes(py_file: Path, arc_py_name: str, scratch_dir: Path) -> bytes:
    out_pyc = scratch_dir / 'tmp.pyc'
    py_compile.compile(
        str(py_file),
        cfile=str(out_pyc),
        dfile=arc_py_name,
        doraise=True,
        optimize=0,
        invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH,
    )
    return out_pyc.read_bytes()


def write_zip_entry(zf: zipfile.ZipFile, arcname: str, data: bytes) -> None:
    info = zipfile.ZipInfo(arcname.replace('\\', '/'), date_time=FIXED_ZIP_TIME)
    info.compress_type = zipfile.ZIP_STORED
    info.external_attr = 0o644 << 16
    zf.writestr(info, data)


def remove_empty_dirs(root: Path, preserve: set[Path]) -> None:
    for current, _dirs, _files in os.walk(root, topdown=False):
        path = Path(current)
        if path in preserve:
            continue
        if not any(path.iterdir()):
            path.rmdir()


def pack_stdlib(runtime: Path, scratch_dir: Path) -> dict:
    lib_dir = runtime / 'Lib'
    site_packages = lib_dir / 'site-packages'
    zip_path = runtime / 'python312.zip'
    packed_files = []
    with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_STORED) as zf:
        for py_file in sorted(lib_dir.rglob('*.py')):
            if site_packages in py_file.parents:
                continue
            rel = py_file.relative_to(lib_dir).as_posix()
            pyc_arc = rel[:-3] + '.pyc'
            data = compile_to_pyc_bytes(py_file, rel, scratch_dir)
            write_zip_entry(zf, pyc_arc, data)
            packed_files.append(py_file)
    for py_file in packed_files:
        py_file.unlink()
    for extra_dir in ('venv', 'lib2to3'):
        target = lib_dir / extra_dir
        if target.is_dir():
            shutil.rmtree(target)
    remove_empty_dirs(lib_dir, {lib_dir, site_packages})
    return {'archive': 'python312.zip', 'modules': len(packed_files), 'bytes': zip_path.stat().st_size}


def is_zippable_package(pkg_dir: Path) -> bool:
    name = pkg_dir.name
    if name in PINNED_UNPACKED or name == '__pycache__' or name.endswith('.dist-info'):
        return False
    if not (pkg_dir / '__init__.py').is_file():
        return False
    for sub in pkg_dir.rglob('*'):
        if sub.is_dir() and not (sub / '__init__.py').is_file():
            if any(sub.rglob('*.py')):
                return False
    for file in pkg_dir.rglob('*'):
        if not file.is_file():
            continue
        if file.suffix == '.py':
            continue
        rel = file.relative_to(pkg_dir).as_posix()
        if name == 'werkzeug' and rel.startswith('debug/shared/'):
            continue
        if file.name in IGNORABLE_NON_PY_NAMES or file.suffix.lower() in {'.md', '.rst'}:
            continue
        return False
    return True


def pack_site_packages(runtime: Path, scratch_dir: Path) -> dict:
    sp = runtime / 'Lib' / 'site-packages'
    zip_path = sp / '_ikun_pure.zip'
    mixed_zip_path = sp / '_ikun_mixed.zip'
    pyc_cache_path = sp / '_ikun_pyc_cache.zip'
    pth_path = sp / '_ikun_pure.pth'

    selected_dirs = []
    selected_modules = []
    mixed_dirs = []
    for entry in sorted(sp.iterdir()):
        if entry.name in ('__pycache__', '_ikun_pure.zip', '_ikun_mixed.zip', '_ikun_pyc_cache.zip', '_ikun_pure.pth'):
            continue
        if entry.is_dir():
            if entry.name.endswith('.dist-info') or entry.name.endswith('.libs'):
                continue
            if is_zippable_package(entry):
                selected_dirs.append(entry)
            elif entry.name not in PINNED_UNPACKED:
                mixed_dirs.append(entry)
        elif entry.is_file() and entry.suffix == '.py':
            if entry.stem not in {'sitecustomize', 'usercustomize'}:
                selected_modules.append(entry)

    # Pack .dist-info for all non-pinned distributions so importlib.metadata stays accurate
    # while eliminating hundreds of tiny dist-info files from NTFS.
    pinned_dist_prefixes = ('pdf2zh_next-', 'babeldoc-', 'pymupdf-', 'scikit_learn-')
    selected_dist_infos = []
    for entry in sorted(sp.iterdir()):
        if entry.is_dir() and entry.name.endswith('.dist-info'):
            if not entry.name.lower().startswith(pinned_dist_prefixes):
                selected_dist_infos.append(entry)

    # 1. Mixed-package .py -> _ikun_mixed.zip (leaving .pyd/.dll/.pyi/data files intact on disk).
    # Collapses ~3,200+ loose .py files from scipy/sklearn/skimage/fontTools/onnxruntime/PIL/numpy/etc.
    mixed_modules = 0
    mixed_removed = []
    with zipfile.ZipFile(mixed_zip_path, 'w', compression=zipfile.ZIP_STORED) as mzf:
        for pkg_dir in mixed_dirs:
            pyd_stems_by_dir = {}
            for pyd_file in pkg_dir.rglob('*.pyd'):
                stem = pyd_file.name.split('.', 1)[0]
                pyd_stems_by_dir.setdefault(pyd_file.parent, set()).add(stem)
            for py_file in sorted(pkg_dir.rglob('*.py')):
                # Never shadow compiled .pyd extensions (e.g. mypyc/cython modules with sibling .py).
                if py_file.stem in pyd_stems_by_dir.get(py_file.parent, ()):
                    continue
                rel = py_file.relative_to(sp).as_posix()
                try:
                    data = compile_to_pyc_bytes(py_file, rel, scratch_dir)
                except py_compile.PyCompileError:
                    continue
                write_zip_entry(mzf, rel[:-3] + '.pyc', data)
                mixed_removed.append(py_file)
                mixed_modules += 1
    for py_file in mixed_removed:
        py_file.unlink()

    # 2. Pinned unpacked packages (pdf2zh_next, babeldoc) precompiled bytecode cache (< 1.5 MB).
    hot_compiled = 0
    with zipfile.ZipFile(pyc_cache_path, 'w', compression=zipfile.ZIP_STORED) as hzf:
        for pkg_name in ('babeldoc', 'pdf2zh_next'):
            pkg_dir = sp / pkg_name
            if not pkg_dir.is_dir():
                continue
            for py_file in sorted(pkg_dir.rglob('*.py')):
                rel = py_file.relative_to(sp).as_posix()
                try:
                    data = compile_to_pyc_bytes(py_file, rel, scratch_dir)
                except py_compile.PyCompileError:
                    continue
                write_zip_entry(hzf, rel[:-3] + '.pyc', data)
                hot_compiled += 1

    hook_source = '''"""Read-only ZIP_STORED bytecode loader for mixed & pinned unpacked site-packages."""
import importlib.abc as _abc
import importlib.machinery as _machinery
import importlib._bootstrap_external as _be
import marshal
import os
import sys
import threading
import zipfile

_installed = False


class _MixedZipLoader(_abc.ExecutionLoader):
    def __init__(self, zf, lock, key, origin, is_pkg):
        self._zf = zf
        self._lock = lock
        self._key = key
        self._origin = origin
        self._is_pkg = is_pkg

    def get_filename(self, fullname):
        return self._origin

    def is_package(self, fullname):
        return self._is_pkg

    def get_code(self, fullname):
        with self._lock:
            raw = self._zf.read(self._key)
        if len(raw) <= 16 or raw[:4] != _be.MAGIC_NUMBER:
            raise ImportError(f'Corrupt bytecode entry: {self._key}')
        return marshal.loads(raw[16:])

    def get_source(self, fullname):
        return None

    def get_data(self, path):
        with open(path, 'rb') as handle:
            return handle.read()

    def create_module(self, spec):
        return None

    def exec_module(self, module):
        code = self.get_code(module.__name__)
        exec(code, module.__dict__)


class _MixedZipFinder(_abc.MetaPathFinder):
    def __init__(self, sp, zf, lock):
        self._sp = sp
        self._zf = zf
        self._lock = lock
        self._modules = {}
        self._pkg_dirs = set()
        for name in zf.namelist():
            if not name.endswith('.pyc'):
                continue
            no_ext = name[:-4]
            parts = no_ext.split('/')
            if parts[-1] == '__init__':
                fullname = '.'.join(parts[:-1])
                self._modules[fullname] = (name, True, '/'.join(parts[:-1]))
                for i in range(1, len(parts)):
                    self._pkg_dirs.add('.'.join(parts[:i]))
            else:
                fullname = '.'.join(parts)
                self._modules[fullname] = (name, False, no_ext)
                for i in range(1, len(parts)):
                    self._pkg_dirs.add('.'.join(parts[:i]))

    def find_spec(self, fullname, path, target=None):
        entry = self._modules.get(fullname)
        if entry is not None:
            key, is_pkg, rel = entry
            origin = os.path.join(self._sp, *(rel.split('/')), '__init__.py') if is_pkg else os.path.join(self._sp, *(rel.split('/'))) + '.py'
            loader = _MixedZipLoader(self._zf, self._lock, key, origin, is_pkg)
            spec = _machinery.ModuleSpec(fullname, loader, origin=origin, is_package=is_pkg)
            spec.has_location = True
            if is_pkg:
                spec.submodule_search_locations = [os.path.join(self._sp, *(rel.split('/')))]
            return spec
        # Support PEP 420 implicit namespace packages (e.g. scipy._external, google, azure)
        # whose submodules live in _ikun_mixed.zip even after empty directories are pruned.
        if fullname in self._pkg_dirs:
            disk_dir = os.path.join(self._sp, *fullname.split('.'))
            spec = _machinery.ModuleSpec(fullname, None, is_package=True)
            spec.submodule_search_locations = [disk_dir]
            return spec
        return None


def install():
    global _installed
    if _installed:
        return
    sp = os.path.normcase(os.path.abspath(os.path.dirname(__file__)))
    if sp.endswith('.zip'):
        sp = os.path.dirname(sp)

    # 1. Mount mixed-package .pyc archive with real disk origins/search locations for sibling .pyd & data files.
    mixed_zip = os.path.join(sp, '_ikun_mixed.zip')
    if os.path.isfile(mixed_zip):
        mzf = zipfile.ZipFile(mixed_zip, 'r')
        mlock = threading.Lock()
        finder = _MixedZipFinder(sp, mzf, mlock)
        # Insert after BuiltinImporter & FrozenImporter, before PathFinder? No: AFTER PathFinder?
        # Wait: if a sibling .pyd exists (e.g. foo/_bar.pyd), PathFinder finds it on disk;
        # for .py modules removed from disk, PathFinder returns None and _MixedZipFinder resolves them!
        # Wait: for packages whose __init__.py was removed, PathFinder would treat the directory as a namespace package!
        # Therefore _MixedZipFinder MUST come BEFORE PathFinder so real packages get their __init__.pyc + __path__!
        # Since _MixedZipFinder ONLY matches entries in _modules (which are strictly .py modules, never .pyd),
        # sibling .pyd extensions ALWAYS fall through cleanly to PathFinder!
        insert_at = len(sys.meta_path)
        for idx, item in enumerate(sys.meta_path):
            if getattr(item, '__name__', '') == 'PathFinder':
                insert_at = idx
                break
        sys.meta_path.insert(insert_at, finder)

    # 2. Attach fast bytecode cache for pinned unpacked packages (babeldoc, pdf2zh_next).
    cache_zip = os.path.join(sp, '_ikun_pyc_cache.zip')
    if os.path.isfile(cache_zip):
        zf = zipfile.ZipFile(cache_zip, 'r')
        entries = frozenset(zf.namelist())
        lock = threading.Lock()
        magic = _be.MAGIC_NUMBER
        prefix = sp + os.sep
        prefix_len = len(prefix)
        orig_get_code = _be.SourceFileLoader.get_code

        def cached_get_code(self, fullname):
            path = getattr(self, 'path', None)
            if path and path.endswith('.py'):
                abs_path = os.path.abspath(path)
                if os.path.normcase(abs_path).startswith(prefix):
                    rel = abs_path[prefix_len:].replace('\\\\', '/')
                    key = rel[:-3] + '.pyc'
                    if key in entries:
                        try:
                            with lock:
                                raw = zf.read(key)
                            if len(raw) > 16 and raw[:4] == magic:
                                return marshal.loads(raw[16:])
                        except Exception:
                            pass
            return orig_get_code(self, fullname)

        _be.SourceFileLoader.get_code = cached_get_code
    _installed = True
'''

    module_count = 0
    dist_file_count = 0
    with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_STORED) as zf:
        hook_py = scratch_dir / '_ikun_pyc_hook.py'
        hook_py.write_text(hook_source, encoding='utf-8')
        write_zip_entry(zf, '_ikun_pyc_hook.pyc', compile_to_pyc_bytes(hook_py, '_ikun_pyc_hook.py', scratch_dir))
        for pkg_dir in selected_dirs:
            for py_file in sorted(pkg_dir.rglob('*.py')):
                rel = py_file.relative_to(sp).as_posix()
                pyc_arc = rel[:-3] + '.pyc'
                data = compile_to_pyc_bytes(py_file, rel, scratch_dir)
                write_zip_entry(zf, pyc_arc, data)
                module_count += 1
        for py_file in selected_modules:
            rel = py_file.name
            pyc_arc = rel[:-3] + '.pyc'
            data = compile_to_pyc_bytes(py_file, rel, scratch_dir)
            write_zip_entry(zf, pyc_arc, data)
            module_count += 1
        for dist_dir in selected_dist_infos:
            for file in sorted(dist_dir.rglob('*')):
                if not file.is_file():
                    continue
                if file.name in {'RECORD', 'INSTALLER', 'REQUESTED', 'direct_url.json'}:
                    continue
                rel = file.relative_to(sp).as_posix()
                write_zip_entry(zf, rel, file.read_bytes())
                dist_file_count += 1

    for pkg_dir in selected_dirs:
        shutil.rmtree(pkg_dir)
    for py_file in selected_modules:
        py_file.unlink()
    for dist_dir in selected_dist_infos:
        shutil.rmtree(dist_dir)
    remove_empty_dirs(sp, {sp})

    pth_path.write_text('_ikun_pure.zip\nimport _ikun_pyc_hook; _ikun_pyc_hook.install()\n', encoding='utf-8')
    return {
        'archive': 'Lib/site-packages/_ikun_pure.zip',
        'packages': len(selected_dirs),
        'topModules': len(selected_modules),
        'distInfos': len(selected_dist_infos),
        'compiledModules': module_count,
        'distFiles': dist_file_count,
        'bytes': zip_path.stat().st_size,
        'mixedArchive': 'Lib/site-packages/_ikun_mixed.zip',
        'mixedCompiledModules': mixed_modules,
        'mixedBytes': mixed_zip_path.stat().st_size,
        'hotPycArchive': 'Lib/site-packages/_ikun_pyc_cache.zip',
        'hotCompiledModules': hot_compiled,
        'hotPycBytes': pyc_cache_path.stat().st_size,
    }


def verify_staged_runtime(runtime: Path) -> dict:
    python = runtime / 'python.exe'
    probe = """
import json, sys, ssl, sqlite3, ctypes, importlib.metadata as m
import pymupdf, pdf2zh_next, babeldoc, flask, werkzeug, pypdf, toml, tomlkit
import onnxruntime, cv2, scipy, scipy.linalg, scipy.ndimage
import sklearn, sklearn.cluster, skimage, skimage.filters, networkx
import openai, httpx, requests, tiktoken, psutil, lxml, lxml.etree
import fontTools, fontTools.ttLib, uharfbuzz, xsdata, pydantic, rich
import cryptography, cryptography.fernet, PIL, PIL.Image, bitstring
import packaging, tenacity, tqdm, yaml, peewee, chardet
import deepl, ollama, orjson, msgpack, hyperscan, freetype
import tiktoken_ext.openai_public
assert 'o200k_base' in tiktoken.list_encoding_names(), tiktoken.list_encoding_names()
versions = {
    name: m.version(name)
    for name in ['PyMuPDF', 'pdf2zh_next', 'BabelDOC', 'flask', 'openai', 'pypdf', 'psutil', 'tomlkit']
}
print(json.dumps({
    'python': sys.version.split()[0],
    'versions': versions,
    'zipPaths': [p for p in sys.path if p.endswith('.zip')],
}))
"""
    env = {
        **os.environ,
        'PYTHONNOUSERSITE': '1',
        'PYTHONDONTWRITEBYTECODE': '1',
        'PYTHONUTF8': '1',
    }
    env.pop('PYTHONPATH', None)
    env.pop('PYTHONHOME', None)
    for flags in (['-I', '-B'], ['-s', '-B']):
        proc = subprocess.run(
            [str(python), *flags, '-c', probe],
            capture_output=True,
            text=True,
            env=env,
            timeout=60,
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f'Staged runtime verification failed ({flags}):\n{proc.stdout}\n{proc.stderr}'
            )
    return json.loads(proc.stdout.strip().splitlines()[-1])


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit('Usage: optimize-runtime.py <staged-python-runtime-dir>')
    runtime = Path(sys.argv[1]).resolve()
    if not (runtime / 'python.exe').is_file():
        raise RuntimeError(f'Not a python-runtime directory: {runtime}')
    repo_runtime = Path(__file__).resolve().parents[2] / 'resources' / 'python-runtime'
    if runtime == repo_runtime.resolve():
        raise RuntimeError('Refusing to optimize workspace resources/python-runtime in place')

    with tempfile.TemporaryDirectory(prefix='ikun-pyc-') as tmp:
        scratch = Path(tmp)
        stdlib_stats = pack_stdlib(runtime, scratch)
        site_stats = pack_site_packages(runtime, scratch)
    verified = verify_staged_runtime(runtime)
    remaining_files = sum(1 for p in runtime.rglob('*') if p.is_file())
    remaining_bytes = sum(p.stat().st_size for p in runtime.rglob('*') if p.is_file())
    summary = {
        'stdlib': stdlib_stats,
        'sitePackages': site_stats,
        'verified': verified,
        'remainingFiles': remaining_files,
        'remainingMB': round(remaining_bytes / 1048576, 2),
    }
    print(json.dumps(summary, ensure_ascii=False))


if __name__ == '__main__':
    main()
