// 对最终产物核对 EXE 图标资源、离线 ICO、校验清单与可重建源码。
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { root, hash, reusableScripts } from './release-utils.mjs';
process.on('uncaughtException', error => { console.error(error); process.exit(1); });
const require = createRequire(import.meta.url), { NtExecutable, NtExecutableResource, Resource } = require('resedit');
const version = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')).version;
const app = path.join(root, 'release/win-unpacked');
const report = { version, checks: [] };
for (const file of ['IKUN Translator.exe', `../IKUN-Translator-Setup-${version}-x64.exe`]) {
 const literal = path.join(app, file).replaceAll("'", "''");
 const info = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', `$v=(Get-Item -LiteralPath '${literal}').VersionInfo; @{file=$v.FileVersion;product=$v.ProductVersion}|ConvertTo-Json -Compress`], { windowsHide: true, encoding: 'utf8' }));
 assert.ok(info.product === version || info.product === version + '.0');
 assert.ok(info.file === version || info.file === version + '.0');
 report.checks.push({ executableVersion: { path: file, ...info } });
}
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const ico = await fs.readFile(path.join(root, 'build/icon.ico'));
const exe = NtExecutable.from(await fs.readFile(path.join(app, 'IKUN Translator.exe')));
const entries = NtExecutableResource.from(exe).entries;
const group = Resource.IconGroupEntry.fromEntries(entries)[0];
assert.equal(group.icons.length, ico.readUInt16LE(4));
for (let i = 0; i < group.icons.length; i++) {
 const offset = 6 + i * 16, size = ico.readUInt32LE(offset + 8), start = ico.readUInt32LE(offset + 12);
 const entry = entries.find(r => r.type === 3 && r.id === group.icons[i].iconID && r.lang === group.lang);
 assert.equal(digest(new Uint8Array(entry.bin)), digest(ico.subarray(start, start + size)));
}
assert.equal(await hash(path.join(app, 'resources/icons/app.ico')), digest(ico));
report.checks.push('EXE 16/20/24/32/40/48/64/128/256 icon resources match generated ICO byte-for-byte');
for (const file of ['README.md', 'LICENSE', 'AGENTS.md', 'docs/contributing.md', 'docs/changelog.md', 'docs/architecture.md', 'docs/third-party-notices.md', 'docs/usage.md', 'docs/development.md', 'docs/troubleshooting.md', 'docs/images/overview-light.png', 'docs/images/overview-dark.png', 'assets/icons/app-512.png']) assert.equal(await hash(path.join(app, file)), await hash(path.join(root, file)));
report.checks.push('Distributed README, linked guides, images and root license match source');
const expected = ['electron/main.cjs', 'electron/windows-branding.cjs', 'electron-builder.cjs', 'package.json', 'package-lock.json', 'README.md', 'LICENSE', 'build/installer.nsh', ...reusableScripts.map(f => 'scripts/' + f)];
const sourceCode = `
import pathlib, zipfile, json, sys
r = pathlib.Path(sys.argv[1])
with zipfile.ZipFile(sys.argv[2]) as z:
    names = json.loads(sys.argv[3])
    assert z.testzip() is None
    for name in names:
        assert z.read(name) == (r / name).read_bytes(), name
    for prefix in ('upstream/plugin/', 'engines/babeldoc/', 'engines/pdf2zh_next/'):
        assert any(name.startswith(prefix) for name in z.namelist()), prefix
    print(json.dumps({'matchedFiles': len(names), 'members': len(z.namelist())}))
`;
const sourceCheck = JSON.parse(execFileSync(path.join(root, 'resources/python-runtime/python.exe'), ['-I', '-B', '-c',
 sourceCode,
 root, path.join(app, 'CORRESPONDING-SOURCE.zip'), JSON.stringify(expected)], { windowsHide: true, encoding: 'utf8' }));
report.checks.push({ correspondingSource: sourceCheck });
const manifest = JSON.parse(await fs.readFile(path.join(root, 'release/release-manifest.json'), 'utf8'));
for (const artifact of manifest.artifacts) assert.equal(await hash(path.join(root, 'release', artifact.file)), artifact.sha256);
report.checks.push('Final EXE SHA-256 matches release manifest');
report.passed = true;
const output = path.join(root, 'artifacts', version, 'installation'); await fs.mkdir(output, { recursive: true });
await fs.writeFile(path.join(output, 'package-audit.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
process.exit(0);
