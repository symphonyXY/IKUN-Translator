// Compare the real HWND icons with the same ICO used by Windows shortcuts.
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { root, removeOwned } from './release-utils.mjs';
import { inspect, until } from './release-inspector.mjs';

const executable = path.resolve(
  process.argv.slice(2).find((arg) => !arg.startsWith('--')) ||
    'release/win-unpacked/IKUN Translator.exe',
);
const version = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')).version;
const output = path.join(root, 'artifacts', version, 'taskbar');
await fs.mkdir(output, { recursive: true });
const qa = await fs.mkdtemp(path.join(output, 'run-'));
const report = { executable, runs: [], passed: false };
async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
let child, client;
try {
  for (const scale of process.argv.includes('--all-scales') ? [1, 1.25, 1.5, 2] : [1]) {
    const port = await freePort();
    const data = path.join(qa, String(scale), 'IKUN Translator', 'preferences');
    await fs.mkdir(data, { recursive: true });
    await fs.writeFile(
      path.join(data, 'settings.json'),
      JSON.stringify({ port: await freePort(), notifications: false }),
    );
    child = spawn(
      executable,
      [
        `--inspect=127.0.0.1:${port}`,
        '--desktop-test',
        '--silent',
        `--force-device-scale-factor=${scale}`,
      ],
      {
        cwd: path.dirname(executable),
        windowsHide: true,
        stdio: 'ignore',
        env: {
          ...process.env,
          IKUN_QA_DATA_DIR: path.dirname(path.dirname(data)),
          IKUN_BLOCK_EXTERNAL: '1',
        },
      },
    );
    const exited = new Promise((resolve) => child.once('exit', resolve));
    client = await inspect(port);
    await until(() => client.evaluate(`!!(${client.main})?.webContents.getURL()`), 'main window');
    await until(() => client.renderer('!!window.desktop'), 'renderer');
    const hwnd = await client.evaluate(
      `${client.main}.getNativeWindowHandle().readBigUInt64LE().toString()`,
    );
    const icon = path.join(path.dirname(executable), 'resources/icons/app.ico');
    const probe = () =>
      JSON.parse(
        execFileSync(
          path.join(root, 'resources/python-runtime/python.exe'),
          ['-I', '-B', path.join(root, 'scripts/windows-icon-probe.py'), hwnd, icon],
          { windowsHide: true, encoding: 'utf8' },
        ),
      );
    const run = { scale, beforeShow: probe(), afterShow: null, afterRestore: null };
    report.runs.push(run);
    await client.evaluate(`${client.main}.show(); true`);
    run.afterShow = probe();
    await client.evaluate(`${client.main}.hide(); ${client.main}.show(); true`);
    run.afterRestore = probe();
    console.log(JSON.stringify(run, null, 2));
    await client.evaluate('setTimeout(() => qaElectron.app.quit(), 100); true');
    client.close();
    client = null;
    await Promise.race([
      exited,
      new Promise((_, reject) =>
        setTimeout(() => reject(Error('Application exit timed out')), 20000).unref(),
      ),
    ]);
    child = null;
    for (const identity of [run.beforeShow, run.afterShow, run.afterRestore]) {
      assert.equal(
        identity.smallIconPixels?.matchesBrandIcon,
        true,
        'Small HWND icon differs from shortcut ICO',
      );
      assert.equal(
        identity.largeIconPixels?.matchesBrandIcon,
        true,
        'Taskbar HWND icon differs from shortcut ICO',
      );
    }
  }
  report.passed = true;
} catch (error) {
  report.error = error.stack;
  process.exitCode = 1;
} finally {
  client?.close();
  if (child?.pid) {
    try {
      execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    } catch {}
  }
  await fs.writeFile(
    path.join(output, 'verification.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
  if (report.passed) await removeOwned(qa, output, 'run-');
  console.log(report.passed ? 'PASS taskbar icon pixels' : report.error);
}
