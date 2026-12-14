// 源码推送后发布白名单附件；草稿可重试，已发布版本不覆盖。
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { root } from './release-utils.mjs';
import {
  repository,
  command,
  gh,
  getRelease,
  readArtifacts,
  verifyAssets,
  pruneArchivedPackages,
} from './release/github.mjs';

const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const tag = `v${version}`;
const directory = path.join(root, 'release');
const expected = await readArtifacts(directory, version);
const notesPath = path.join(root, 'docs/releases', `${version}.md`);
const notes = (await fs.readFile(notesPath, 'utf8')).replace(
  /\]\((\.\.?\/[^)]+)\)/g,
  (_, target) => {
    const file = path.posix.normalize(path.posix.join('docs/releases', target));
    assert.ok(!file.startsWith('../'), '发布说明链接越界');
    return `](https://github.com/${repository}/blob/${tag}/${file})`;
  },
);
assert.equal(command('git', ['status', '--porcelain']), '', '请先提交全部源码修改');
assert.equal(command('git', ['branch', '--show-current']), 'main', '从 main 发布');
assert.equal(
  command('git', ['remote', 'get-url', 'origin']),
  pkg.repository.url,
  'origin 仓库不符',
);
gh(['auth', 'status']);
const head = command('git', ['rev-parse', 'HEAD']);
const remoteHead = command('git', ['ls-remote', '--heads', 'origin', 'refs/heads/main']).split(
  /\s+/,
)[0];
assert.equal(remoteHead, head, '请先将当前源码推送到 origin/main');
const remoteTagLines = command('git', [
  'ls-remote',
  '--tags',
  'origin',
  `refs/tags/${tag}`,
  `refs/tags/${tag}^{}`,
]);
if (remoteTagLines) {
  const refs = remoteTagLines.split(/\r?\n/).map((line) => line.split(/\s+/));
  const commit = (refs.find((entry) => entry[1].endsWith('^{}')) || refs[0])[0];
  assert.equal(commit, head, '已存在的远端标签对应其他源码，请使用新版本号');
} else {
  const localTag = command('git', ['tag', '--list', tag]);
  if (localTag) assert.equal(command('git', ['rev-parse', `${tag}^{commit}`]), head);
  else command('git', ['tag', tag, head]);
  console.log(command('git', ['push', 'origin', `refs/tags/${tag}`]));
}

let release = getRelease(tag, true);
if (!release) {
  const tempDirectory = await fs.mkdtemp(path.join(root, '.backend-build/github-release-'));
  try {
    const notesFile = path.join(tempDirectory, 'notes.md');
    await fs.writeFile(notesFile, notes);
    console.log(
      gh([
        'release',
        'create',
        tag,
        '--repo',
        repository,
        '--verify-tag',
        '--draft',
        '--title',
        `IKUN Translator ${version}`,
        '--notes-file',
        notesFile,
      ]),
    );
  } finally {
    assert.equal(path.dirname(tempDirectory), path.join(root, '.backend-build'));
    await fs.rm(tempDirectory, { recursive: true, force: true });
  }
  release = getRelease(tag);
}
if (release.draft) {
  for (const artifact of expected) {
    const existing = release.assets.find((asset) => asset.name === artifact.file);
    if (
      existing?.digest === `sha256:${artifact.sha256}` &&
      existing.size === artifact.bytes &&
      existing.state === 'uploaded'
    )
      continue;
    console.log(`上传 ${artifact.file} (${artifact.bytes} bytes)`);
    console.log(
      gh([
        'release',
        'upload',
        tag,
        path.join(directory, artifact.file),
        '--repo',
        repository,
        '--clobber',
      ]),
    );
  }
  verifyAssets(getRelease(tag), expected);
  console.log(gh(['release', 'edit', tag, '--repo', repository, '--draft=false', '--latest']));
}
release = getRelease(tag);
assert.equal(release.draft, false);
verifyAssets(release, expected);
const latest = JSON.parse(gh(['api', `repos/${repository}/releases/latest`]));
assert.equal(latest.tag_name, tag, '当前版本并非最新正式 Release，保留所有本地包');
const removed = await pruneArchivedPackages(directory, version);
const reportDirectory = path.join(root, 'artifacts', version, 'publication');
await fs.mkdir(reportDirectory, { recursive: true });
await fs.writeFile(
  path.join(reportDirectory, 'github-release.json'),
  JSON.stringify(
    {
      version,
      commit: head,
      url: release.html_url,
      assets: release.assets.map(({ name, size, digest }) => ({ name, size, digest })),
      removedLocalPackages: removed,
    },
    null,
    2,
  ) + '\n',
);
console.log(
  JSON.stringify(
    { url: release.html_url, verifiedAssets: expected.length, removedLocalPackages: removed },
    null,
    2,
  ),
);
