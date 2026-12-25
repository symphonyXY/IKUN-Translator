// 仅过滤发布副本中的非运行/开发/WebUI 材料；不修改开发目录原始运行环境。
const EXCLUDED_TOP_DIRS = new Set(['Scripts', 'tcl', 'include', 'libs', 'share']);
const EXCLUDED_STDLIB_DIRS = new Set(['tkinter', 'idlelib', 'turtledemo', 'ensurepip', 'test']);
const EXCLUDED_SITE_PACKAGES = new Set([
  // pdf2zh_next WebUI / MCP / linter 依赖（桌面端无头 CLI 永不加载）
  'gradio',
  'gradio_client',
  'gradio_pdf',
  'gradio_i18n',
  'fastapi',
  'starlette',
  'sse_starlette',
  'uvicorn',
  'aiofiles',
  'ffmpy',
  'groovy',
  'pydub',
  'python_multipart',
  'multipart',
  'ruff',
  'safehttpx',
  'semantic_version',
  'shellingham',
  'typer',
  'annotated_doc',
  // gradio 间接引入的数据帧/时区/离线无关组件
  'pandas',
  'pytz',
  'tzdata',
  'dateutil',
  'python_dateutil',
  'huggingface_hub',
  'hf_xet',
  'fsspec',
  'filelock',
  'langcodes',
  'language_data',
  'marisa_trie',
  // 离线运行期不需要的包管理器与历史遗留孤儿包
  'pip',
  'rtree',
  'rapidfuzz',
  'levenshtein',
  'pyzstd',
  'opentelemetry',
  'opentelemetry_api',
  'websockets',
]);
const TESTED_PACKAGES = new Set([
  'numpy',
  'scipy',
  'sklearn',
  'networkx',
  'joblib',
  'onnx',
  'skimage',
  'cv2',
  'fontTools',
  'lxml',
  'cryptography',
  'PIL',
  'pypdf',
  'pydantic',
  'openai',
  'rich',
  'httpx',
  'aiohttp',
  'regex',
  'babeldoc',
  'pdf2zh_next',
]);
const EXCLUDED_EXTENSIONS = /\.(?:pyc|pyo|pyi|map|svelte|h|hpp|c|cpp|cc|pxd|pxi|pyx|lib|a|pdb)$/i;

function normalizeDistBase(entry) {
  const dist = entry.match(/^(.+?)-[\d].*\.dist-info$/i);
  const raw = dist ? dist[1] : entry.replace(/\.py$/i, '');
  return raw.toLowerCase().replaceAll('-', '_');
}

export function includeRuntimePath(relative) {
  const parts = relative.replaceAll('\\', '/').split('/').filter(Boolean);
  if (!parts.length) return true;
  if (parts.some((p) => ['__pycache__', 'pip-cache', '.git'].includes(p))) return false;
  const top = parts[0];
  const name = parts.at(-1) || '';
  if (EXCLUDED_TOP_DIRS.has(top)) return false;
  if (top === 'DLLs' && /^(?:tcl|tk|_tkinter)/i.test(name)) return false;
  if (EXCLUDED_EXTENSIONS.test(name)) {
    // skimage 通过 lazy_loader.attach_stub 在运行时读取 __init__.pyi。
    if (!(top === 'Lib' && parts[1] === 'site-packages' && parts[2] === 'skimage' && /\.pyi$/i.test(name))) {
      return false;
    }
  }
  if (name === 'meson.build') return false;

  if (top === 'Lib' && parts.length >= 2) {
    if (parts[1] !== 'site-packages') {
      if (EXCLUDED_STDLIB_DIRS.has(parts[1])) return false;
      return true;
    }
    if (parts.length >= 3) {
      const entry = parts[2];
      const normalized = normalizeDistBase(entry);
      if (EXCLUDED_SITE_PACKAGES.has(normalized)) return false;
      // 保留 numpy.testing / scipy._lib 等公开帮助模块，去掉明确的 tests / 特定 test 树。
      if (TESTED_PACKAGES.has(entry) && parts.slice(3).includes('tests')) return false;
      if (entry === 'joblib' && parts[3] === 'test') return false;
      if (entry === 'onnx' && parts[3] === 'backend' && parts[4] === 'test') return false;
      // OpenCV 视频编解码动态库（~39 MB），PDF 翻译永不调用。
      if (entry === 'cv2' && /^opencv_videoio_ffmpeg.*\.dll$/i.test(name)) return false;
    }
  }
  return true;
}
