"""Build immutable cache assets, checking the exact BabelDOC release hashes."""
import concurrent.futures
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import runpy
import sys
import urllib.request

resources = Path(sys.argv[1]).resolve()
destination = resources / 'offline-assets'
home = destination / 'home'
cache = home / '.cache' / 'babeldoc'
home.mkdir(parents=True, exist_ok=True)
os.environ.update(HOME=str(home), USERPROFILE=str(home), TIKTOKEN_CACHE_DIR=str(cache / 'tiktoken'))
prefetch = '--prefetch' in sys.argv
if prefetch:
    metadata = runpy.run_path(str(resources.parent / '.backend-build/babeldoc-source/babeldoc/assets/embedding_assets_metadata.py'))
else:
    from babeldoc.assets import embedding_assets_metadata
    metadata = vars(embedding_assets_metadata)

def digest(file, algorithm='sha3_256'):
    h = hashlib.new(algorithm)
    with file.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()

def retrieve(folder, name, expected, urls):
    output = cache / folder / name
    output.parent.mkdir(parents=True, exist_ok=True)
    if output.is_file() and digest(output) == expected:
        return
    for url in urls:
        for attempt in range(2):
            try:
                print(f'Asset: {name} from {url.split("/")[2]}', flush=True)
                request = urllib.request.Request(url, headers={'User-Agent': 'IKUN-Translator-build'})
                with urllib.request.urlopen(request, timeout=60) as response, output.with_suffix(output.suffix + '.part').open('wb') as out:
                    while chunk := response.read(1024 * 1024):
                        out.write(chunk)
                part = output.with_suffix(output.suffix + '.part')
                if digest(part) != expected:
                    raise ValueError('Upstream SHA3-256 mismatch')
                part.replace(output)
                return
            except Exception as exc:
                print(f'Asset retry: {name}: {exc}', flush=True)
    raise RuntimeError(f'All sources failed for {name}')

jobs = []
for folder, key, sources in [('fonts', 'EMBEDDING_FONT_METADATA', 'FONT_URL_BY_UPSTREAM'), ('cmap', 'CMAP_METADATA', 'CMAP_URL_BY_UPSTREAM')]:
    for name, info in metadata[key].items():
        jobs.append((folder, name, info['sha3_256'], [f(name) for f in metadata[sources].values()]))
jobs.insert(0, ('models', 'doclayout_yolo_docstructbench_imgsz1024.onnx', metadata['DOCLAYOUT_YOLO_DOCSTRUCTBENCH_IMGSZ1024ONNX_SHA3_256'], list(metadata['DOC_LAYOUT_ONNX_MODEL_URL'].values())))
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    list(pool.map(lambda args: retrieve(*args), jobs))
if prefetch:
    sys.exit(0)

# Include every registered tokenizer, not just BabelDOC's default gpt-4o.
import tiktoken
for encoding in tiktoken.list_encoding_names():
    tiktoken.get_encoding(encoding)
from babeldoc.assets import assets
assets.warmup()
for folder, entries in assets.generate_all_assets_file_list().items():
    for entry in entries:
        assert digest(cache / folder / entry['name']) == entry['sha3_256'], entry

# A second warmup under a socket deny hook must hit the cache only.
def offline_audit(event, args):
    if event == 'socket.connect' and args[1][0] not in {'127.0.0.1', '::1'}:
        raise RuntimeError(f'Offline asset verification attempted network: {event}')
    if event == 'socket.getaddrinfo' and args[0] not in {'127.0.0.1', '::1', 'localhost'}:
        raise RuntimeError(f'Offline asset verification attempted network: {event}')
sys.addaudithook(offline_audit)
assets.warmup()
from babeldoc.docvision.doclayout import DocLayoutModel
model = DocLayoutModel.load_available()
from importlib.metadata import version as _pkg_version
babeldoc_version = _pkg_version('BabelDOC')
files = [{'path': p.relative_to(home).as_posix(), 'size': p.stat().st_size, 'sha256': digest(p, 'sha256')} for p in sorted(home.rglob('*')) if p.is_file() and not p.name.endswith('.part')]
(destination / 'manifest.json').write_text(json.dumps({'babeldoc': babeldoc_version, 'offlineWarmupVerified': True, 'files': files}, indent=2), 'utf-8')
print(f'Verified {len(files)} offline assets, {sum(f["size"] for f in files)} bytes; model loaded without network.', flush=True)
