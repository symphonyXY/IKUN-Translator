// 所有源码桌面验收使用独立数据目录；成功后仅留下当前版本的报告与截图。
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { root, removeOwned } from '../release-utils.mjs';
const require = createRequire(import.meta.url);

export async function runDesktopCheck(kind, extraFlags = []) {
  const version = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')).version;
  const output = path.join(root, 'artifacts', version, 'source', kind);
  await fs.mkdir(output, { recursive: true });
  const parent = process.env.LOCALAPPDATA || os.tmpdir();
  const qaRoot = await fs.mkdtemp(path.join(parent, 'IKUN-SourceQA-'));
  const data = path.join(qaRoot, 'IKUN Translator');
  await fs.mkdir(path.join(data, 'preferences'), { recursive: true });
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  await fs.writeFile(
    path.join(data, 'preferences/settings.json'),
    JSON.stringify({ port, theme: 'light', motion: 'off', notifications: false }),
  );
  const started = Date.now();
  const child = spawn(
    require('electron'),
    ['.', `--${kind}-test`, ...(kind === 'desktop' ? [] : ['--silent']), ...extraFlags],
    {
      cwd: root,
      env: { ...process.env, IKUN_QA_DATA_DIR: qaRoot, IKUN_BLOCK_EXTERNAL: '1' },
      windowsHide: false,
      stdio: 'inherit',
    },
  );
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(Error('Desktop check timed out: ' + kind));
    }, 600000);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(Error(`Electron exited ${code}`));
    });
  });
  const report = JSON.parse(await fs.readFile(path.join(data, kind + '-smoke.json'), 'utf8'));
  assert.ok(Date.parse(report.startedAt) >= started, 'Stale acceptance report');
  report.version = version;
  report.environment = { platform: os.platform(), release: os.release(), arch: os.arch() };
  const backend = report.backend || report.state;
  if (backend?.pid) {
    assert.throws(() => process.kill(backend.pid, 0), 'Backend survived exit');
    await assert.rejects(
      fetch(`http://127.0.0.1:${backend.port}/health`, { signal: AbortSignal.timeout(1000) }),
    );
    report.zeroResidualBackend = true;
  }
  const alive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  for (let i = 0; i < 30 && report.appPids?.some(alive); i++)
    await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(
    (report.appPids || []).every((pid) => !alive(pid)),
    'Electron child process survived exit',
  );
  report.zeroResidualElectron = true;
  const screenshots = [];
  for (const file of report.screenshots ||
    (kind === 'desktop' ? [path.join(data, 'desktop-smoke.png')] : [])) {
    const destination = path.join(output, path.basename(file));
    await fs.copyFile(file, destination);
    screenshots.push(destination);
  }
  report.screenshots = screenshots;
  if (report.diagnosticZip) {
    const destination = path.join(output, 'diagnostics.zip');
    await fs.copyFile(report.diagnosticZip, destination);
    report.diagnosticZip = destination;
  }
  await fs.writeFile(
    path.join(output, 'verification.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
  assert.equal(report.passed, true, report.error || JSON.stringify(report));
  await removeOwned(qaRoot, parent, 'IKUN-SourceQA-');
  console.log('PASS ' + kind + ': ' + path.relative(root, output));
}
