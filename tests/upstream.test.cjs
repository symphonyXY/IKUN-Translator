// 验证上游仓库变更分类规则、免配额 Atom/.diff/Release 重定向解析、ETag 缓存与限流提示。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  classifyUpstreamChanges,
  parseCommitsAtom,
  parseDiffFilenames,
  UpstreamChecker,
} = require('../electron/environment/upstream.cjs');

test('classifies README/docs-only upstream commits as no-action-needed', () => {
  const result = classifyUpstreamChanges({
    aheadBy: 2,
    status: 'ahead',
    files: [{ filename: 'README.md' }, { filename: 'docs/guide.md' }, { filename: 'server/tests/test_x.py' }],
    commits: [{ sha: 'abcdef123456', message: 'docs: polish README' }],
    localCommit: '1111111',
    localPluginVersion: 'v4.1.8',
    latestUpstreamRelease: { tag: 'v4.1.8', url: 'https://github.com/guaguastandup/zotero-pdf2zh/releases/tag/v4.1.8' },
    appVersion: '1.0.0',
    latestAppRelease: { tag: 'v1.0.0', url: 'https://github.com/symphonyXY/IKUN-Translator/releases/tag/v1.0.0' },
  });
  assert.equal(result.verdict, 'no-action-needed');
  assert.equal(result.needsAppUpdate, false);
  assert.match(result.headline, /无需/);
  assert.equal(result.upstream.categories.docs.length, 3);
});

test('classifies README images, i18n docs, and repo tools as non-runtime docs', () => {
  const result = classifyUpstreamChanges({
    aheadBy: 2,
    status: 'ahead',
    files: [
      { filename: 'images/editor-deepseek-annotated.png' },
      { filename: 'images/image3.png' },
      { filename: 'tools/export_readme_pdf.py' },
      { filename: 'i18n/README.en.md' },
      { filename: 'favicon@0.5x.svg' },
    ],
    commits: [{ sha: 'f95578f', message: 'docs: add README PDF export script and annotated images' }],
    localCommit: 'e5d440ca4dda33cd97354d3af0038cfa3b10980e',
    localPluginVersion: 'v4.3.5',
    latestUpstreamRelease: { tag: 'v4.3.5' },
    appVersion: '1.2.0',
    latestAppRelease: { tag: 'v1.2.0' },
  });
  assert.equal(result.verdict, 'no-action-needed');
  assert.equal(result.needsAppUpdate, false);
  assert.equal(result.upstream.categories.other.length, 0);
  assert.equal(result.upstream.categories.docs.length, 5);
});

test('classifies server translation core updates as update-recommended and checks app release availability', () => {
  const pendingApp = classifyUpstreamChanges({
    aheadBy: 1,
    status: 'ahead',
    files: [{ filename: 'server/utils/table_layout.py' }, { filename: 'README.md' }],
    commits: [{ sha: '2222222', message: 'fix: table rendering in dual PDF' }],
    localCommit: '1111111',
    localPluginVersion: 'v4.1.8',
    latestUpstreamRelease: { tag: 'v4.1.8' },
    appVersion: '1.0.0',
    latestAppRelease: { tag: 'v1.0.0', url: 'https://github.com/symphonyXY/IKUN-Translator/releases/tag/v1.0.0' },
  });
  assert.equal(pendingApp.verdict, 'update-recommended');
  assert.equal(pendingApp.needsAppUpdate, true);
  assert.equal(pendingApp.appRelease.available, false);
  assert.match(pendingApp.appGuidance, /等待/);

  const readyApp = classifyUpstreamChanges({
    aheadBy: 1,
    status: 'ahead',
    files: [{ filename: 'server/server.py' }],
    localCommit: '1111111',
    localPluginVersion: 'v4.1.8',
    latestUpstreamRelease: { tag: 'v4.1.8' },
    appVersion: '1.0.0',
    latestAppRelease: { tag: 'v1.1.0', url: 'https://github.com/symphonyXY/IKUN-Translator/releases/tag/v1.1.0' },
  });
  assert.equal(readyApp.verdict, 'update-recommended');
  assert.equal(readyApp.appRelease.available, true);
  assert.equal(readyApp.appRelease.latestVersion, 'v1.1.0');
});

test('classifies unreleased plugin source commits conservatively as plugin-unreleased, and new release/dependency as update-required', () => {
  const unreleased = classifyUpstreamChanges({
    aheadBy: 3,
    status: 'ahead',
    files: [{ filename: 'plugin/src/modules/menu.ts' }],
    localCommit: '1111111',
    localPluginVersion: 'v4.1.8',
    latestUpstreamRelease: { tag: 'v4.1.8' },
    appVersion: '1.0.0',
  });
  assert.equal(unreleased.verdict, 'plugin-unreleased');
  assert.equal(unreleased.needsAppUpdate, false);

  const newRelease = classifyUpstreamChanges({
    aheadBy: 0,
    status: 'identical',
    files: [],
    localCommit: '1111111',
    localPluginVersion: 'v4.1.8',
    latestUpstreamRelease: { tag: 'v4.3.0' },
    appVersion: '1.0.0',
  });
  assert.equal(newRelease.verdict, 'update-required');
  assert.equal(newRelease.needsAppUpdate, true);

  const depChange = classifyUpstreamChanges({
    aheadBy: 1,
    status: 'ahead',
    files: [{ filename: 'server/doc/dependency-baseline.md' }],
    localCommit: '1111111',
    localPluginVersion: 'v4.1.8',
    latestUpstreamRelease: { tag: 'v4.1.8' },
    appVersion: '1.0.0',
  });
  assert.equal(depChange.verdict, 'update-required');
  assert.equal(depChange.upstream.categories.dependency.length, 1);
});

test('treats truncated diffs, unknown paths, and rewritten history conservatively as update-recommended', () => {
  const truncated = classifyUpstreamChanges({
    aheadBy: 300,
    status: 'ahead',
    truncated: true,
    files: [{ filename: 'README.md' }],
    localCommit: '1111111',
    localPluginVersion: 'v4.1.8',
  });
  assert.equal(truncated.verdict, 'update-recommended');
  assert.equal(truncated.needsAppUpdate, true);

  const unknownPath = classifyUpstreamChanges({
    aheadBy: 1,
    status: 'ahead',
    files: [{ filename: 'core_engine/new_worker.py' }],
    localCommit: '1111111',
    localPluginVersion: 'v4.1.8',
  });
  assert.equal(unknownPath.verdict, 'update-recommended');

  const rewritten = classifyUpstreamChanges({
    historyRewritten: true,
    status: 'diverged',
    localCommit: '1111111',
    localPluginVersion: 'v4.1.8',
  });
  assert.equal(rewritten.verdict, 'update-recommended');
});

test('parses GitHub Atom commit feeds and unified diff file paths accurately', () => {
  const shaNew = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const shaOld = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const atom = `<feed>
    <entry><id>tag:github.com,2008:Grit::Commit/${shaNew}</id><link href="https://github.com/u/r/commit/${shaNew}"/><title>docs: fix &amp; polish</title><updated>2026-12-14T00:00:00Z</updated></entry>
    <entry><id>tag:github.com,2008:Grit::Commit/${shaOld}</id><title>init</title></entry>
  </feed>`;
  const commits = parseCommitsAtom(atom);
  assert.equal(commits.length, 2);
  assert.equal(commits[0].sha, shaNew);
  assert.equal(commits[0].message, 'docs: fix & polish');

  const diff = [
    'diff --git a/README.md b/README.md',
    'diff --git "a/docs/old name.md" "b/docs/new name.md"',
    'diff --git a/server/server.py b/server/server.py',
  ].join('\n');
  const names = parseDiffFilenames(diff);
  assert.ok(names.includes('README.md'));
  assert.ok(names.includes('docs/new name.md'));
  assert.ok(names.includes('server/server.py'));
});

test('UpstreamChecker uses zero-API-quota endpoints with ETag 304 caching and cooldown', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikun-upstream-'));
  const shaOld = '1111111111111111111111111111111111111111';
  const shaNew = '2222222222222222222222222222222222222222';
  try {
    fs.writeFileSync(
      path.join(dir, 'backend-manifest.json'),
      JSON.stringify({ upstreamCommit: shaOld, plugin: { version: 'v4.3.0' } }),
    );
    let calls = 0;
    const seenIfNoneMatch = [];
    const checker = new UpstreamChecker({
      resources: dir,
      appVersion: '1.0.0',
      fetcher: async (url, opts) => {
        calls++;
        assert.ok(!url.includes('api.github.com'), 'should not rely on rate-limited api.github.com');
        if (opts.headers['If-None-Match']) seenIfNoneMatch.push(opts.headers['If-None-Match']);
        if (opts.headers['If-None-Match'] === '"etag-atom"') {
          return { status: 304, ok: false, headers: new Map() };
        }
        if (url.endsWith('/releases/latest')) {
          const tag = url.includes('IKUN-Translator') ? 'v1.0.0' : 'v4.3.0';
          return {
            status: 302,
            ok: false,
            headers: new Map([['location', `https://github.com/org/repo/releases/tag/${tag}`]]),
          };
        }
        if (url.endsWith('/commits/main.atom')) {
          return {
            status: 200,
            ok: true,
            headers: new Map([['etag', '"etag-atom"']]),
            text: async () =>
              `<feed><entry><id>Commit/${shaNew}</id><title>docs: typo</title></entry><entry><id>Commit/${shaOld}</id><title>base</title></entry></feed>`,
          };
        }
        if (url.endsWith('.diff')) {
          return {
            status: 200,
            ok: true,
            headers: new Map(),
            text: async () => 'diff --git a/README.md b/README.md\n',
          };
        }
        throw new Error('unexpected url: ' + url);
      },
    });

    const first = await checker.check();
    assert.equal(first.verdict, 'no-action-needed');
    assert.equal(first.fromCache, false);
    assert.equal(calls, 4);

    // 冷却期内命中内存缓存，不再发请求
    const second = await checker.check();
    assert.equal(second.fromCache, true);
    assert.equal(calls, 4);

    // 强制刷新时携带 ETag，304 正常复用数据
    const third = await checker.check({ force: true });
    assert.equal(third.verdict, 'no-action-needed');
    assert.ok(seenIfNoneMatch.includes('"etag-atom"'));

    // 429 返回清晰中文提示
    const limited = new UpstreamChecker({
      resources: dir,
      appVersion: '1.0.0',
      fetcher: async () => ({ status: 429, ok: false, headers: new Map() }),
    });
    await assert.rejects(limited.check(), /过于频繁/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('UpstreamChecker streams large multi-MB diffs and preserves category counts across chunk splits', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikun-upstream-stream-'));
  const shaOld = '3333333333333333333333333333333333333333';
  const shaNew = '4444444444444444444444444444444444444444';
  try {
    fs.writeFileSync(
      path.join(dir, 'backend-manifest.json'),
      JSON.stringify({ upstreamCommit: shaOld, plugin: { version: 'v4.3.6' } }),
    );
    const pad = '+' + 'x'.repeat(250 * 1024) + '\n';
    const chunks = [
      'diff --git a/server/req',
      'uirements.txt b/server/requirements.txt\n+httpx>=0.27,<1\n',
      ...Array.from({ length: 10 }, () => pad),
      'diff --git a/server/omni_local.py b/server/omni_local.py\n+def attach(): pass\n',
      'diff --git a/plugin/src/index.ts b/plugin/src/index.ts\n+export {}\n',
      'diff --git a/README.md b/README.md\n+updated\n',
    ].map((s) => Buffer.from(s, 'utf8'));

    const checker = new UpstreamChecker({
      resources: dir,
      appVersion: '1.0.0',
      fetcher: async (url) => {
        if (url.endsWith('/releases/latest')) {
          const tag = url.includes('IKUN-Translator') ? 'v1.0.0' : 'v4.4.4';
          return {
            status: 302,
            ok: false,
            headers: new Map([['location', `https://github.com/org/repo/releases/tag/${tag}`]]),
          };
        }
        if (url.endsWith('/commits/main.atom')) {
          return {
            status: 200,
            ok: true,
            headers: new Map(),
            text: async () =>
              `<feed><entry><id>Commit/${shaNew}</id><title>Release 4.4.4</title></entry><entry><id>Commit/${shaOld}</id><title>Release 4.3.6</title></entry></feed>`,
          };
        }
        if (url.endsWith('.diff')) {
          let i = 0;
          return {
            status: 200,
            ok: true,
            headers: new Map([['content-length', String(3 * 1024 * 1024)]]),
            body: {
              getReader() {
                return {
                  async read() {
                    if (i >= chunks.length) return { done: true, value: undefined };
                    return { done: false, value: chunks[i++] };
                  },
                  async cancel() {},
                  releaseLock() {},
                };
              },
            },
          };
        }
        throw new Error('unexpected url: ' + url);
      },
    });

    const result = await checker.check({ force: true });
    assert.equal(result.verdict, 'update-required');
    assert.equal(result.upstream.truncated, false);
    assert.deepEqual(result.upstream.categories.dependency, ['server/requirements.txt']);
    assert.deepEqual(result.upstream.categories.server, ['server/omni_local.py']);
    assert.deepEqual(result.upstream.categories.plugin, ['plugin/src/index.ts']);
    assert.deepEqual(result.upstream.categories.docs, ['README.md']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
