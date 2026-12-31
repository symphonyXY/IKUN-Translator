import { mkdir, readFile, writeFile, cp, rm, access, rename } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const build = path.join(root, '.backend-build');
const resources = path.join(root, 'resources');
const runtime = path.join(resources, 'python-runtime');
const python = path.join(runtime, 'python.exe');
const exists = async p => access(p).then(() => true, () => false);
async function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, windowsHide: true, stdio: 'inherit', ...options });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${path.basename(command)} exited ${code}`)));
  });
}
async function json(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'IKUN-Translator-build' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${r.status}: ${url}`);
  return r.json();
}
async function sha(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function download(url, destination, digest) {
  await mkdir(path.dirname(destination), { recursive: true });
  if (await exists(destination) && (!digest || await sha(destination) === digest.replace('sha256:', ''))) return;
  console.log(`Downloading ${url}`);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(600000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(destination + '.part'));
      if (digest && await sha(destination + '.part') !== digest.replace('sha256:', '')) throw new Error('SHA-256 mismatch');
      await rename(destination + '.part', destination);
      return;
    } catch (error) { if (attempt === 2) throw error; console.warn(error.message); }
  }
}

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Build on Windows x64');
await mkdir(build, { recursive: true });
await mkdir(resources, { recursive: true });
const DEFAULT_BASELINE = [
  'pdf2zh_next==2.10.2',
  'BabelDOC==0.8.2',
  'PyMuPDF==1.28.2',
  'flask>=3.1,<4',
  'pypdf>=7.1,<8',
  'toml>=0.10,<1',
  'packaging>=24,<27',
  'bitstring>=4.3.0,<5',
  'psutil>=6,<8',
  'httpx>=0.27,<1',
];
const argv = process.argv.slice(2);
const refreshAll = argv.includes('--refresh-sources');
const refreshServer = refreshAll || argv.includes('--refresh-server');
const refreshPlugin = refreshAll || argv.includes('--refresh-plugin');
const refreshPython = refreshAll || argv.includes('--refresh-python');
const commitFlagIndex = argv.indexOf('--upstream-commit');
const pinnedCommit = commitFlagIndex >= 0 ? String(argv[commitFlagIndex + 1] || '').trim() : '';
if (commitFlagIndex >= 0 && !/^[0-9a-f]{7,40}$/i.test(pinnedCommit)) {
  throw new Error('--upstream-commit 需要提供有效的 Git SHA（7-40 位十六进制）');
}
const pluginTagIndex = argv.indexOf('--plugin-tag');
const pinnedPluginTag = pluginTagIndex >= 0 ? String(argv[pluginTagIndex + 1] || '').trim() : '';
if (pluginTagIndex >= 0 && !/^v?\d+\.\d+\.\d+/.test(pinnedPluginTag)) {
  throw new Error('--plugin-tag 需要提供有效的版本标签（如 v4.3.0）');
}

const lockPath = path.join(root, 'scripts', 'backend-sources.json');
let sources = (await exists(lockPath)) ? JSON.parse(await readFile(lockPath, 'utf8')) : {};
let sourcesChanged = false;
if (!sources.baseline || !Array.isArray(sources.baseline) || !sources.baseline.length) {
  sources.baseline = DEFAULT_BASELINE;
  sourcesChanged = true;
}
if (pinnedCommit) {
  sources.upstreamCommit = pinnedCommit;
  sourcesChanged = true;
} else if (!sources.upstreamCommit || refreshServer) {
  const commit = await json('https://api.github.com/repos/guaguastandup/zotero-pdf2zh/commits/main');
  sources.upstreamCommit = commit.sha;
  sourcesChanged = true;
}
if (pinnedPluginTag) {
  const normalizedTag = pinnedPluginTag.startsWith('v') ? pinnedPluginTag : `v${pinnedPluginTag}`;
  sources.pluginVersion = normalizedTag;
  sources.plugin = {
    name: 'zotero-pdf-2-zh.xpi',
    browser_download_url: `https://github.com/guaguastandup/zotero-pdf2zh/releases/download/${normalizedTag}/zotero-pdf-2-zh.xpi`,
    digest: '',
  };
  sourcesChanged = true;
} else if (!sources.plugin || !sources.pluginVersion || refreshPlugin) {
  const release = await json('https://api.github.com/repos/guaguastandup/zotero-pdf2zh/releases/latest');
  const xpi = release.assets.find(a => a.name === 'zotero-pdf-2-zh.xpi');
  if (!xpi) throw new Error('Official release .xpi asset missing');
  sources.pluginVersion = release.tag_name;
  sources.plugin = xpi;
  sourcesChanged = true;
}
if (!sources.python || refreshPython) {
  const standalone = await json('https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest');
  const py = standalone.assets.find(a => /^cpython-3\.12\..*x86_64-pc-windows-msvc-install_only_stripped.tar.gz$/.test(a.name));
  if (!py) throw new Error('Official Python standalone asset missing');
  sources.python = py;
  sourcesChanged = true;
}
if (sourcesChanged) {
  await writeFile(lockPath, JSON.stringify(sources, null, 2) + '\n');
}
const checkout = path.join(build, 'upstream');
if (!await exists(path.join(checkout, '.git'))) await run('git', ['clone', '--no-checkout', 'https://github.com/guaguastandup/zotero-pdf2zh.git', checkout]);
await run('git', ['fetch', '--depth', '1', 'origin', sources.upstreamCommit], { cwd: checkout });
await run('git', ['checkout', '--detach', sources.upstreamCommit], { cwd: checkout });
// 先清空再覆盖复制，避免上游删除/重命名模块后残留旧文件。
await rm(path.join(resources, 'backend', 'upstream'), { recursive: true, force: true });
await cp(path.join(checkout, 'server'), path.join(resources, 'backend', 'upstream'), { recursive: true });
await cp(path.join(checkout, 'LICENSE'), path.join(resources, 'backend', 'UPSTREAM-LICENSE'));
const xpiPath = path.join(resources, 'zotero-plugin', 'zotero-pdf-2-zh.xpi');
if (!sources.plugin.digest) {
  await rm(xpiPath, { force: true });
}
await download(sources.plugin.browser_download_url, xpiPath, sources.plugin.digest);
const xpiDigest = `sha256:${await sha(xpiPath)}`;
if (sources.plugin.digest !== xpiDigest) {
  sources.plugin.digest = xpiDigest;
  await writeFile(lockPath, JSON.stringify(sources, null, 2) + '\n');
}
const archive = path.join(build, sources.python.name);
// 已有运行库时不必重新下载解压包；来源哈希继续使用已锁定的官方摘要。
if (!await exists(python) || !sources.python.digest) await download(sources.python.browser_download_url, archive, sources.python.digest);
if (!await exists(python)) {
  await mkdir(runtime, { recursive: true });
  await run('tar.exe', ['-xzf', archive, '--strip-components=1', '-C', runtime]);
}
const buildHome = path.join(build, 'home');
await mkdir(buildHome, { recursive: true });
const env = { ...process.env, PYTHONNOUSERSITE: '1', PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1', PYTHONPATH: '', PYTHONHOME: '', PIP_CONFIG_FILE: 'NUL', PIP_DISABLE_PIP_VERSION_CHECK: '1', PIP_CACHE_DIR: path.join(build, 'pip-cache'), HOME: buildHome, USERPROFILE: buildHome };
await run(python, ['-I', '-c', 'import sys; assert sys.version_info[:2] == (3,12); print(sys.version, sys.executable)'], { env });
const packages = sources.baseline;
const babelSpec = packages.find(p => /^BabelDOC==/i.test(p));
const nextSpec = packages.find(p => /^pdf2zh_next==/i.test(p));
const twoStepBabelOverride = babelSpec === 'BabelDOC==0.8.2' && nextSpec === 'pdf2zh_next==2.10.2';
const constraints = path.join(resources, 'requirements-lock.txt');
const refreshDeps = process.argv.includes('--refresh-deps');
const lockArgs = (await exists(constraints)) && !refreshDeps ? ['--constraint', constraints] : [];
let firstPassLockArgs = lockArgs;
const filteredConstraints = path.join(build, 'constraints-first-pass.txt');
if (twoStepBabelOverride && lockArgs.length) {
  const lines = (await readFile(constraints, 'utf8'))
    .split(/\r?\n/)
    .filter((line) => line.trim() && !/^babeldoc==/i.test(line.trim()));
  await writeFile(filteredConstraints, lines.join('\n') + '\n');
  firstPassLockArgs = ['--constraint', filteredConstraints];
}
let alreadySatisfied = false;
if (!refreshDeps) {
  try {
    await run(
      python,
      [
        '-I',
        '-c',
        `import json, sys
from importlib.metadata import version, PackageNotFoundError
from packaging.requirements import Requirement
from packaging.version import Version
for spec in json.loads(sys.argv[1]):
    req = Requirement(spec)
    try:
        installed = Version(version(req.name))
    except PackageNotFoundError:
        sys.exit(1)
    if req.specifier and installed not in req.specifier:
        sys.exit(1)
print('All baseline Python packages already satisfied; skipping pip reinstall.')`,
        JSON.stringify(packages),
      ],
      { env },
    );
    alreadySatisfied = true;
  } catch {
    alreadySatisfied = false;
  }
}
let installed = alreadySatisfied;
if (!installed) {
  for (const index of ['https://pypi.org/simple', 'https://mirrors.aliyun.com/pypi/simple/', 'https://pypi.tuna.tsinghua.edu.cn/simple']) {
    try {
      if (twoStepBabelOverride) {
        // 上游 4.3.0+ 适配说明：pdf2zh_next 2.10.2 元数据仍声明 BabelDOC<0.8.0，
        // 仅针对此已验证组合按两步安装：先安装其余完整依赖，再升级 BabelDOC==0.8.2。
        const firstPass = packages.filter(p => !/^BabelDOC==/i.test(p));
        await run(python, ['-I', '-m', 'pip', 'install', '--no-compile', '--timeout', '30', '--retries', '2', '--index-url', index, ...firstPassLockArgs, ...firstPass], { env });
        await run(python, ['-I', '-m', 'pip', 'install', '--no-compile', '--timeout', '30', '--retries', '2', '--index-url', index, babelSpec], { env });
      } else {
        await run(python, ['-I', '-m', 'pip', 'install', '--no-compile', '--timeout', '30', '--retries', '2', '--index-url', index, ...lockArgs, ...packages], { env });
      }
      installed = true; break;
    } catch (error) { console.warn(`Index failed: ${index}: ${error.message}`); }
  }
}
await rm(filteredConstraints, { force: true });
if (!installed) throw new Error('All package indexes failed');
// 依赖完整性检查：仅豁免上游已明确文档化的 pdf2zh_next 2.10.2 / BabelDOC 0.8.2 声明冲突，其余冲突仍严格报错。
await run(
  python,
  [
    '-I',
    '-c',
    `import subprocess, sys
p = subprocess.run([sys.executable, '-I', '-m', 'pip', 'check'], capture_output=True, text=True)
lines = [l.strip() for l in (p.stdout + '\\n' + p.stderr).splitlines() if l.strip()]
waived = ${twoStepBabelOverride ? 'True' : 'False'}
unexpected = []
for line in lines:
    if line.lower().startswith('no broken requirements found'):
        continue
    if waived and 'pdf2zh-next 2.10.2 has requirement babeldoc' in line.lower() and '0.8.2' in line:
        print('Waived documented upstream constraint:', line)
        continue
    unexpected.append(line)
if unexpected:
    print('\\n'.join(unexpected), file=sys.stderr)
    sys.exit(1)
print('pip dependency check passed.')`,
  ],
  { env },
);
// Wheels carry redistributable MSVC libraries. Keep app-local copies for ONNX
// instead of relying on another application's globally installed VC runtime.
for (const name of ['msvcp140.dll', 'vcomp140.dll']) {
  await cp(path.join(runtime, 'Lib', 'site-packages', 'sklearn', '.libs', name), path.join(runtime, name));
}
await run(python, ['-I', '-c', 'import pymupdf, pdf2zh_next, babeldoc, flask; from importlib.metadata import version; print({n:version(n) for n in ["PyMuPDF","pdf2zh_next","BabelDOC","flask"]})'], { env });
await run(python, ['-B', path.join(root, 'scripts', 'prepare-assets.py'), resources], { env });
await run(process.execPath, [path.join(root, 'scripts', 'prepare-notices.mjs')]);
await run(python, ['-I', '-c', 'import importlib.metadata as m,json,sys; open(sys.argv[1],"w",encoding="utf-8").write(json.dumps(sorted([{"name":d.metadata["Name"],"version":d.version,"license":d.metadata.get("License-Expression") or d.metadata.get("License")} for d in m.distributions()],key=lambda x:x["name"].lower()),indent=2))', path.join(resources, 'python-packages.json')], { env });
await run(python, ['-I', '-c', 'import importlib.metadata as m,sys; open(sys.argv[1],"w",encoding="utf-8").write("\\n".join(sorted(d.metadata["Name"]+"=="+d.version for d in m.distributions()))+"\\n")', path.join(resources, 'requirements-lock.txt')], { env });
await writeFile(path.join(resources, 'backend-manifest.json'), JSON.stringify({ preparedAt: new Date().toISOString(), upstreamCommit: sources.upstreamCommit, plugin: { version: sources.pluginVersion, url: sources.plugin.browser_download_url, sha256: await sha(xpiPath) }, python: { asset: sources.python.name, url: sources.python.browser_download_url, sha256: sources.python.digest ? sources.python.digest.replace(/^sha256:/, '') : await sha(archive) }, baseline: packages }, null, 2));
await run(process.execPath, [path.join(root, 'scripts', 'prepare-integrity.mjs')]);
console.log('Offline backend prepared and verified.');
