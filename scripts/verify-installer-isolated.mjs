// 独立 appId / GUID / 快捷方式的同负载验收包，不覆盖现有正式安装。
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { root, run, hash, walk, removeOwned } from './release-utils.mjs';
import { withFastNsisPayload } from './release/nsis-fast.mjs';
const require = createRequire(import.meta.url), { build, Platform, Arch } = require('electron-builder');
const version = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')).version;
const output = path.join(root, 'artifacts', version, 'installation');
await fs.mkdir(output, { recursive: true });
const qa = await fs.mkdtemp(path.join(os.tmpdir(), 'IKUN-isolated-installer-'));
const destination = path.join(qa, '中文 安装目录', 'IKUN Translator');
const shortcutName = `IKUN Translator QA ${randomUUID().slice(0, 8)}`;
const qaPackageName = 'ikun-translator-install-qa-' + randomUUID();
const links = [path.join(os.homedir(), 'Desktop', shortcutName + '.lnk'), path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs', shortcutName + '.lnk')];
const report = { version, scope: 'Same release payload and NSIS hooks with independent install identifiers; does not modify or upgrade the existing official installation.', checks: [], timings: {} };
let passed = false;
function powershell(code) { return execFileSync('powershell.exe', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); ' + code], { windowsHide: true, encoding: 'utf8' }); }
function official() { return powershell("Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'IKUN Translator*' -and $_.DisplayName -notlike '*QA*' } | Select-Object PSChildName,DisplayName,DisplayVersion,UninstallString | ConvertTo-Json -Compress").trim(); }
const before = official();
const preferences = path.join(process.env.APPDATA, 'IKUN Translator/settings.json');
const beforePreferences = await hash(preferences).catch(() => null);
try {
 const include = path.join(qa, 'qa-installer.nsh');
 await fs.writeFile(include, `!include "${path.join(root, 'build/installer.nsh')}"\n!macroundef customUnInstall\n!macro customUnInstall\n!macroend\n`);
 const config = require('../electron-builder.cjs');
 assert.equal(config.nsis.uninstallDisplayName, 'IKUN Translator', 'Official NSIS uninstallDisplayName must omit version suffix');
 // 更新器缓存目录由 package name 派生，也必须隔离，避免覆盖正式缓存 installer.exe。
 config.extraMetadata = { name: qaPackageName };
 config.appId = 'IKUN.Translator.InstallQA.' + randomUUID();
 config.directories = { ...config.directories, output: path.join(qa, 'package') };
 config.nsis = { ...config.nsis, guid: randomUUID(), shortcutName, uninstallDisplayName: shortcutName, include, artifactName: 'qa-setup.exe' };
 process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL = '1';
 const prepackaged = path.join(root, 'release/win-unpacked');
 const setup = path.join(qa, 'package/qa-setup.exe');
 await withFastNsisPayload(prepackaged, setup, (effectiveOptionComputed) =>
  build({
   prepackaged,
   targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64),
   config,
   effectiveOptionComputed,
  }),
 );
 for (const stage of ['install', 'reinstall']) {
  assert.equal(powershell("@(Get-Process -Name 'IKUN Translator' -ErrorAction SilentlyContinue).Count").trim(), '0', 'Close IKUN before isolated installer verification');
  const started = performance.now();
  await run(setup, ['/S', '/currentuser', `/D=${destination}`], { windowsVerbatimArguments: true });
  report.timings[stage] = (performance.now() - started) / 1000;
  await fs.access(path.join(destination, 'IKUN Translator.exe'));
  assert.equal(await hash(path.join(destination, 'resources/icons/app.ico')), await hash(path.join(root, 'build/icon.ico')));
  assert.equal(await hash(path.join(destination, 'resources/app.asar')), await hash(path.join(root, 'release/win-unpacked/resources/app.asar')));
  assert.equal(await fs.access(path.join(destination, 'portable.flag')).then(() => true, () => false), false);
  assert.equal(await fs.access(path.join(destination, '.ikun-extract.exe')).then(() => true, () => false), false, 'Temporary streaming extractor helper must be deleted after extraction');
  // 验证不会向 %LOCALAPPDATA%\*-updater\ 冗余拷贝数百 MB 的 installer.exe。
  assert.equal(await fs.access(path.join(process.env.LOCALAPPDATA, qaPackageName + '-updater', 'installer.exe')).then(() => true, () => false), false, 'Redundant updater installer.exe copy must not be created');
  // 从 Shell 读取快捷方式，不只是检查 .lnk 是否存在。
  for (const file of links) {
   await fs.access(file);
   const link = file.replaceAll("'", "''");
   const shortcut = JSON.parse(powershell(`$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${link}'); @{target=$s.TargetPath;icon=$s.IconLocation} | ConvertTo-Json -Compress`));
   assert.equal((await fs.realpath(shortcut.target)).toLowerCase(), (await fs.realpath(path.join(destination, 'IKUN Translator.exe'))).toLowerCase());
   assert.ok(shortcut.icon.endsWith(',0'));
   assert.equal((await fs.realpath(shortcut.icon.slice(0, -2))).toLowerCase(), (await fs.realpath(path.join(destination, 'resources/icons/app.ico'))).toLowerCase());
  }
  const qaReg = JSON.parse(powershell(`Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object DisplayName -eq '${shortcutName}' | Select-Object -First 1 DisplayName,DisplayVersion | ConvertTo-Json -Compress`));
  assert.equal(qaReg.DisplayName, shortcutName);
  assert.equal(qaReg.DisplayVersion, version);
  report.checks.push(stage + ': executable, ASAR, physical icon, shortcuts, clean DisplayName without version suffix and no portable marker');
  console.log(`PASS isolated ${stage}: ${report.timings[stage].toFixed(2)}s`);
 }
 const installed = await walk(destination);
 assert.ok(!installed.some(f => /[\\/]7z-out[\\/]/.test(f)));
 const uninstall = path.join(destination, 'Uninstall IKUN Translator.exe');
 await run(uninstall, ['/S', '/currentuser']);
 const uninstallTargets = [path.join(destination, 'IKUN Translator.exe'), ...links];
 for (let i = 0; i < 120; i++) {
  if ((await Promise.all(uninstallTargets.map(file => fs.access(file).then(() => false, () => true)))).every(Boolean)) break;
  await delay(500);
 }
 assert.equal(await fs.access(path.join(destination, 'IKUN Translator.exe')).then(() => true, () => false), false);
 for (const link of links) assert.equal(await fs.access(link).then(() => true, () => false), false);
 for (let i = 0; i < 30; i++) {
  const remaining = powershell(`@(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object DisplayName -eq '${shortcutName}').Count`).trim();
  if (remaining === '0') break;
  if (i === 29) throw Error('QA uninstall registry entry remains');
  await delay(500);
 }
 assert.equal(official(), before, 'Official install registration changed');
 assert.equal(await hash(preferences).catch(() => null), beforePreferences, 'User preferences changed');
 report.checks.push('uninstall removes QA executable and shortcuts; official registration and preferences unchanged');
 report.passed = true; passed = true;
} catch (error) { report.error = error.stack; report.passed = false; process.exitCode = 1; }
finally {
 report.finishedAt = new Date().toISOString();
 await fs.writeFile(path.join(output, 'installer-verification.json'), JSON.stringify(report, null, 2) + '\n');
 if (passed) {
  await removeOwned(path.join(process.env.LOCALAPPDATA, qaPackageName + '-updater'), process.env.LOCALAPPDATA, 'ikun-translator-install-qa-');
  await removeOwned(qa, os.tmpdir(), 'IKUN-isolated-installer-');
 }
 else console.log('Failed QA retained:', qa);
}
if (!passed) process.exit(1);
