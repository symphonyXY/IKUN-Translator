// 维护者只读上游体检工具：免 GitHub API 配额比对锁定提交与上游 main / Release，并扫描自有适配层高危契约变更。
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  UpstreamChecker,
  parseDiffFilenames,
  UPSTREAM_REPO,
} = require('../electron/environment/upstream.cjs');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const COUPLED_SYMBOLS = [
  {
    file: 'server/server.py',
    patterns: [
      'config_folder',
      'output_folder',
      'config_path',
      'prepare_path',
      'execute_with_progress',
      'PDFTranslator',
      'translate_pdf_next',
      '_classify_exc',
      '_QuietAccessHandler',
      'task_cancel',
      '/health',
      '/events',
      'wenyi',
    ],
  },
  {
    file: 'server/utils/execute.py',
    patterns: [
      'prepare_deepseek_runtime_command',
      'prepare_table_runtime_command',
      '_record_engine_text',
      '_parse_progress',
      'recent_engine_output',
      '_begin_engine_run',
      '_record_engine_exit',
    ],
  },
  {
    file: 'server/utils/task_manager.py',
    patterns: ['complete_task', 'update_task', 'get_task'],
  },
  {
    file: 'server/omni_local.py',
    patterns: ['OMNI_DATA_DIR', 'OMNI_OUTPUT_DIR', 'OMNI_NEXT_RUNTIME', 'OMNI_HYMT', 'def attach'],
  },
  {
    file: 'server/omni_paper/runtime.py',
    patterns: ['OMNI_TEXMF', 'OMNI_WIN_PROFILE'],
  },
];

const sources = JSON.parse(await readFile(path.join(root, 'scripts', 'backend-sources.json'), 'utf8'));
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const localCommit = sources.upstreamCommit;
const localPluginVersion = sources.pluginVersion;

console.log(`本地锁定上游提交: ${localCommit.slice(0, 12)} | 内置插件: ${localPluginVersion}`);

const checker = new UpstreamChecker({
  resources: path.join(root, 'resources'),
  appVersion: pkg.version,
});
const result = await checker.check({ force: true });

console.log(
  `\n上游最新 Release: ${result.upstream.latestRelease?.tag || '无'} | 领先提交数: ${result.upstream.aheadBy}`,
);
console.log(`判定结论: [${result.verdict}] ${result.headline}`);
console.log(`说明: ${result.summary}`);

const { dependency, server, plugin, docs, other } = result.upstream.categories;
console.log(
  `\n变更分布: 依赖基线 ${dependency.length} · 服务端 ${server.length} · 插件源码 ${plugin.length} · 文档/测试 ${docs.length} · 其他 ${other.length}`,
);

if (result.upstream.aheadBy > 0) {
  // 对挂钩文件拉取 diff 做契约符号扫描
  const diffRes = await fetch(
    `https://github.com/${UPSTREAM_REPO}/compare/${localCommit}...main.diff`,
    { headers: { 'User-Agent': 'IKUN-Translator-maintainer' }, signal: AbortSignal.timeout(15000) },
  );
  if (diffRes.ok) {
    const diffText = await diffRes.text();
    const touched = new Set(parseDiffFilenames(diffText));
    const warnings = [];
    for (const rule of COUPLED_SYMBOLS) {
      if (!touched.has(rule.file)) continue;
      const hits = rule.patterns.filter((sym) => diffText.includes(sym));
      warnings.push({ file: rule.file, hits });
    }
    if (warnings.length) {
      console.log('\n[适配层契约预警] 以下与 bootstrap.py / engine_errors.py 挂钩的上游文件存在变更:');
      for (const w of warnings) {
        console.log(`  - ${w.file}${w.hits.length ? `（涉及符号: ${w.hits.join(', ')}）` : ''}`);
      }
    }
  }
}

if (result.upstream.commits.length) {
  console.log('\n最近上游提交:');
  for (const c of result.upstream.commits) {
    console.log(`  - ${c.sha} ${c.message}`);
  }
}

console.log('\n建议维护动作:');
if (
  result.verdict === 'up-to-date' ||
  result.verdict === 'no-action-needed' ||
  result.verdict === 'plugin-unreleased'
) {
  console.log('  当前无需同步；保持现有锁定版本即可。');
} else {
  if (server.length || other.length || result.upstream.truncated) {
    console.log('  1) 仅同步服务端提交: node scripts/prepare-backend.mjs --refresh-server');
  }
  if (result.upstream.latestRelease?.tag && result.upstream.latestRelease.tag !== localPluginVersion) {
    console.log(
      `  2) 同步上游新 Release .xpi: node scripts/prepare-backend.mjs --plugin-tag ${result.upstream.latestRelease.tag}`,
    );
  }
  if (dependency.length) {
    console.log('  3) 依赖基线有变，请核对 scripts/backend-sources.json 中的 baseline 并重跑 prepare:backend --refresh-deps');
  }
  console.log('  4) 同步后务必执行: npm.cmd test && npm.cmd run verify:backend && npm.cmd run package:check');
}
