// 逐文件校验离线资源与 Python 运行库；流式 SHA-256 + 温和并发 + 支持随时取消与冷启动重试。
const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { commandWithRetry } = require('./windows.cjs');

function checkAborted(signal) {
  if (!signal?.aborted) return;
  const error = new Error('操作已取消');
  error.code = 'ABORT_ERR';
  throw error;
}

async function sha256(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function safePath(root, relative) {
  const file = path.resolve(root, relative);
  if (!relative || path.isAbsolute(relative) || !file.startsWith(path.resolve(root) + path.sep))
    throw Error('资源清单路径无效');
  return file;
}

async function verifyManifest(root, manifest, signal = null) {
  if (!Array.isArray(manifest.files) || !manifest.files.length) throw Error('资源清单为空');
  const failures = [];
  // 每轮限制 8 路并发，在精简文件数后显著加速体检同时避免磁盘 I/O 尖峰。
  for (let start = 0; start < manifest.files.length; start += 8) {
    checkAborted(signal);
    await Promise.all(
      manifest.files.slice(start, start + 8).map(async (item) => {
        try {
          const file = safePath(root, item.path),
            stat = await fs.lstat(file);
          if (!stat.isFile() || stat.size !== item.size || (await sha256(file)) !== item.sha256)
            failures.push(item.path);
        } catch {
          failures.push(item.path);
        }
      }),
    );
  }
  return { total: manifest.files.length, failures };
}

async function pythonIntegrity(resources, signal = null) {
  const root = path.join(resources, 'python-runtime'),
    manifest = JSON.parse(await fs.readFile(path.join(resources, 'runtime-integrity.json'), 'utf8'));
  for (const required of [
    'python.exe',
    'python312.dll',
    'Lib/site-packages/pdf2zh_next/__init__.py',
    'Lib/site-packages/babeldoc/__init__.py',
  ]) {
    if (!manifest.files.some((x) => x.path.replaceAll('\\', '/') === required))
      throw Error('Python 校验清单缺少必要组件');
  }
  const verified = await verifyManifest(root, manifest, signal);
  if (verified.failures.length) return { ...verified, ok: false };
  checkAborted(signal);
  // 新设备首次加载 ONNX/PyMuPDF 原生模块可能触发 Defender 首扫，放宽单次超时并允许 1 次重试。
  const raw = await commandWithRetry(
    path.join(root, 'python.exe'),
    [
      '-I',
      '-B',
      '-c',
      'import sys,json,ssl,sqlite3,ctypes; import pymupdf, pdf2zh_next, babeldoc, flask, onnxruntime; print(json.dumps({"version":sys.version.split()[0],"valid":sys.version_info[:2]==(3,12)}))',
    ],
    60000,
    signal,
    1,
  );
  const result = JSON.parse(raw);
  return { ...verified, ...result, ok: result.valid === true };
}

async function assetsIntegrity(resources, signal = null) {
  const directory = path.join(resources, 'offline-assets'),
    root = path.join(directory, 'home'),
    manifest = JSON.parse(await fs.readFile(path.join(directory, 'manifest.json'), 'utf8'));
  const files = manifest.files || [];
  if (
    !files.some((x) => /\.onnx$/i.test(x.path)) ||
    !files.some((x) => /SourceHanSerifCN-Regular\.ttf$/i.test(x.path))
  ) {
    throw Error('资源清单缺少离线模型或中文字体');
  }
  const result = await verifyManifest(root, manifest, signal);
  return { ...result, ok: !result.failures.length };
}

module.exports = { sha256, safePath, verifyManifest, pythonIntegrity, assetsIntegrity };
