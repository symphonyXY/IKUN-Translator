// 手动检测上游仓库变更并按文件路径分类；优先使用免 API 配额的 GitHub 公开端点（Release 重定向 / Atom / .diff），彻底规避 60 次/小时匿名限流。
const fs = require('node:fs/promises');
const path = require('node:path');
const { compareVersions } = require('./profiles.cjs');

const UPSTREAM_REPO = 'guaguastandup/zotero-pdf2zh';
const APP_REPO = 'symphonyXY/IKUN-Translator';
const COOLDOWN_MS = 30 * 1000;
const REQUEST_TIMEOUT_MS = 12 * 1000;
const DIFF_TIMEOUT_MS = 25 * 1000;
const MAX_DIFF_SCAN_BYTES = 32 * 1024 * 1024;

const DEPENDENCY_BASELINE_FILES = new Set([
  'server/requirements.txt',
  'server/config/venv.json.example',
  'server/doc/dependency-baseline.md',
]);

function normalizePath(filename) {
  return String(filename || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
}

function isDependencyBaselinePath(filename) {
  return DEPENDENCY_BASELINE_FILES.has(normalizePath(filename).toLowerCase());
}

function isNonRuntimePath(filename) {
  const p = normalizePath(filename);
  if (!p) return true;
  if (isDependencyBaselinePath(p)) return false;
  if (/^readme(\.[^/]+)?$/i.test(p)) return true;
  if (/^server\/readme(\.[^/]+)?$/i.test(p)) return true;
  if (/\.md$/i.test(p) || /\.pdf$/i.test(p)) return true;
  if (/^(docs|\.github|\.vscode|assets|images|img|screenshots|i18n|tools)\//i.test(p)) return true;
  if (/^[^/]+\.(png|jpe?g|gif|webp|svg|ico|txt)$/i.test(p)) return true;
  if (/^server\/(doc|tests|warmup)\//i.test(p)) return true;
  if (/^plugin\/(tests|typings)\//i.test(p)) return true;
  if (/^plugin\/(eslint\.config|tsconfig|\.prettier|\.env|\.git)/i.test(p)) return true;
  if (
    /^(license|notice|\.mailmap|\.gitignore|\.gitattributes|\.prettierignore|\.editorconfig)$/i.test(
      p,
    )
  ) {
    return true;
  }
  return false;
}

function categorizeFiles(files = []) {
  const categories = {
    dependency: [],
    server: [],
    plugin: [],
    docs: [],
    other: [],
  };
  const seen = new Set();
  for (const item of files) {
    const filename = normalizePath(typeof item === 'string' ? item : item?.filename);
    if (!filename || seen.has(filename)) continue;
    seen.add(filename);
    if (isDependencyBaselinePath(filename)) {
      categories.dependency.push(filename);
    } else if (isNonRuntimePath(filename)) {
      categories.docs.push(filename);
    } else if (/^server\//i.test(filename)) {
      categories.server.push(filename);
    } else if (/^plugin\//i.test(filename)) {
      categories.plugin.push(filename);
    } else {
      categories.other.push(filename);
    }
  }
  return categories;
}

function decodeXmlEntities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .trim();
}

/** 解析 GitHub commits/main.atom，提取最近提交的完整 SHA、标题、时间与链接。 */
function parseCommitsAtom(xml) {
  const commits = [];
  const entries = String(xml || '').match(/<entry>[\s\S]*?<\/entry>/gi) || [];
  for (const entry of entries) {
    const shaMatch = entry.match(/Commit\/([0-9a-f]{40})/i);
    if (!shaMatch) continue;
    const sha = shaMatch[1].toLowerCase();
    const titleMatch = entry.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const updatedMatch = entry.match(/<updated>([^<]+)<\/updated>/i);
    const linkMatch = entry.match(/<link[^>]+href="([^"]+)"/i);
    commits.push({
      sha,
      message: decodeXmlEntities(titleMatch?.[1] || '')
        .split(/\r?\n/)[0]
        .slice(0, 120),
      date: updatedMatch?.[1]?.trim() || '',
      url: linkMatch?.[1] || `https://github.com/${UPSTREAM_REPO}/commit/${sha}`,
    });
  }
  return commits;
}

/** 解析单行 git unified diff 头（支持带引号路径与重命名）。 */
function parseDiffHeaderLine(line, names) {
  if (!line.startsWith('diff --git ')) return;
  const quoted = line.match(/^diff --git "a\/((?:[^"\\]|\\.)+)" "b\/((?:[^"\\]|\\.)+)"$/);
  if (quoted) {
    const a = quoted[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    const b = quoted[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    names.add(b);
    if (a !== b) names.add(a);
    return;
  }
  const plain = line.match(/^diff --git a\/(.+?) b\/(.+?)$/);
  if (plain) {
    names.add(plain[2]);
    if (plain[1] !== plain[2]) names.add(plain[1]);
  }
}

/** 解析 git unified diff（.diff）中的全部变更文件路径（支持带引号路径与重命名）。 */
function parseDiffFilenames(diffText) {
  const names = new Set();
  const lines = String(diffText || '').split(/\r?\n/);
  for (const line of lines) {
    parseDiffHeaderLine(line, names);
  }
  return Array.from(names);
}

/**
 * 纯函数：结合上游 compare 结果、上游 Release 与本项目 Release 输出结构化判定结论。
 */
function classifyUpstreamChanges({
  aheadBy = 0,
  status = 'identical',
  truncated = false,
  historyRewritten = false,
  files = [],
  commits = [],
  localCommit = '',
  localPluginVersion = '',
  latestUpstreamRelease = null,
  appVersion = '1.0.0',
  latestAppRelease = null,
  compareUrl = `https://github.com/${UPSTREAM_REPO}/commits/main`,
} = {}) {
  const categories = categorizeFiles(files);
  const hasNewUpstreamRelease = Boolean(
    latestUpstreamRelease?.tag &&
      localPluginVersion &&
      compareVersions(latestUpstreamRelease.tag, localPluginVersion) > 0,
  );
  const appUpdateAvailable = Boolean(
    latestAppRelease?.tag && appVersion && compareVersions(latestAppRelease.tag, appVersion) > 0,
  );

  let verdict = 'up-to-date';
  let needsAppUpdate = false;
  let headline = '已是最新版本，无需更新';
  let summary = '当前内置的上游服务端与 Zotero 插件均已与上游仓库保持一致。';

  if (hasNewUpstreamRelease || categories.dependency.length > 0) {
    verdict = 'update-required';
    needsAppUpdate = true;
    headline = '上游有重要功能或依赖更新，需要更新程序';
    const reasons = [];
    if (hasNewUpstreamRelease) {
      reasons.push(
        `上游发布了新版 Zotero 插件 ${latestUpstreamRelease.tag}（当前内置 ${localPluginVersion}）`,
      );
    }
    if (categories.dependency.length > 0) {
      reasons.push(`翻译引擎依赖基线发生变更（${categories.dependency.join('、')}）`);
    }
    if (categories.server.length > 0) {
      reasons.push(`同步包含 ${categories.server.length} 个服务端代码文件更新`);
    }
    summary = reasons.join('；') + '。';
  } else if (historyRewritten || status === 'diverged' || truncated) {
    verdict = 'update-recommended';
    needsAppUpdate = true;
    headline = '上游改动较多或历史已变更，建议更新程序';
    summary = historyRewritten
      ? '上游仓库提交历史已改写，无法精确比对文件差异；为稳妥起见，建议关注并更新程序版本。'
      : `上游累计变更较大（差异达到比对上限），建议更新程序版本以同步最新修复。`;
  } else if (categories.server.length > 0 || categories.other.length > 0) {
    verdict = 'update-recommended';
    needsAppUpdate = true;
    const hasServer = categories.server.length > 0;
    headline = hasServer
      ? '上游翻译核心已更新，建议更新程序'
      : '上游仓库有其他文件变更，建议关注';
    const count = categories.server.length + categories.other.length;
    const sample = [...categories.server, ...categories.other].slice(0, 3).join('、');
    summary = hasServer
      ? `上游新增 ${aheadBy || 1} 处提交，涉及 ${count} 个核心代码文件（如 ${sample}${count > 3 ? ' 等' : ''}），建议更新程序版本以获取最新能力与修复。`
      : `上游新增 ${aheadBy || 1} 处提交，涉及 ${count} 个未分类文件（如 ${sample}${count > 3 ? ' 等' : ''}），建议查看提交差异确认是否需要同步。`;
  } else if (categories.plugin.length > 0) {
    verdict = 'plugin-unreleased';
    needsAppUpdate = false;
    headline = '上游插件正在开发中，暂无需更新';
    summary = `上游新增 ${aheadBy || 1} 处提交，改动了 Zotero 插件源码（${categories.plugin.length} 个文件），但尚未发布正式 .xpi 版本；当前程序无需更新，待上游发版后再同步。`;
  } else if (aheadBy > 0) {
    verdict = 'no-action-needed';
    needsAppUpdate = false;
    headline = '上游仅有文档或配置更新，程序无需变化';
    const sample = categories.docs.slice(0, 3).join('、');
    summary = `上游新增 ${aheadBy} 处提交，但仅涉及文档、说明或测试文件（如 ${sample || 'README.md'}），不影响翻译与插件功能，当前程序无需更新。`;
  }

  let appGuidance = '';
  if (appUpdateAvailable) {
    appGuidance = `IKUN Translator 已有新版 ${latestAppRelease.tag} 可供下载。`;
    if (!needsAppUpdate) {
      headline = `发现桌面端新版 ${latestAppRelease.tag}，建议更新`;
      needsAppUpdate = true;
      verdict = 'update-recommended';
    }
  } else if (needsAppUpdate) {
    appGuidance = 'IKUN Translator 尚未发布对应的适配新版，请等待后续桌面版同步更新。';
  }

  return {
    checkedAt: new Date().toISOString(),
    verdict,
    needsAppUpdate,
    headline,
    summary,
    appGuidance,
    local: {
      appVersion,
      upstreamCommit: localCommit,
      pluginVersion: localPluginVersion,
    },
    upstream: {
      repo: UPSTREAM_REPO,
      aheadBy,
      status,
      truncated,
      historyRewritten,
      compareUrl,
      latestRelease: latestUpstreamRelease,
      categories,
      commits: commits.slice(0, 8).map((c) => ({
        sha: String(c.sha || '').slice(0, 7),
        message: String(c.message || c.commit?.message || '')
          .split(/\r?\n/)[0]
          .slice(0, 120),
        date: c.date || c.commit?.committer?.date || c.commit?.author?.date || '',
        url: c.html_url || c.url || compareUrl,
      })),
    },
    appRelease: {
      repo: APP_REPO,
      available: appUpdateAvailable,
      latestVersion: latestAppRelease?.tag || null,
      url: latestAppRelease?.url || `https://github.com/${APP_REPO}/releases`,
      publishedAt: latestAppRelease?.publishedAt || null,
    },
    fromCache: false,
  };
}

class UpstreamChecker {
  constructor({ resources, appVersion, fetcher = globalThis.fetch } = {}) {
    this.resources = resources;
    this.appVersion = appVersion || '1.0.0';
    this.fetcher = fetcher;
    this.etags = new Map();
    this.lastResult = null;
    this.lastCheckedMs = 0;
    this.inFlight = null;
  }

  async _fetch(url, options = {}) {
    const headers = {
      'User-Agent': `IKUN-Translator/${this.appVersion}`,
      ...options.headers,
    };
    const cached = options.useEtag ? this.etags.get(url) : null;
    if (cached?.etag) headers['If-None-Match'] = cached.etag;

    let response;
    try {
      const timeoutMs = options.timeoutMs || REQUEST_TIMEOUT_MS;
      const { useEtag: _useEtag, timeoutMs: _timeoutMs, ...fetchOptions } = options;
      response = await this.fetcher(url, {
        ...fetchOptions,
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw Error('连接 GitHub 超时，请检查网络或代理后重试。');
      }
      throw Error('无法连接 GitHub，请检查当前网络环境后重试。');
    }

    if (response.status === 304 && cached) {
      return { status: 304, cached, text: cached.text, headers: response.headers };
    }
    return { status: response.status, response, headers: response.headers };
  }

  /** 通过 github.com/<repo>/releases/latest 的 302 重定向获取最新 Release tag，不消耗 GitHub API 配额。 */
  async _fetchLatestRelease(repo) {
    const url = `https://github.com/${repo}/releases/latest`;
    const { status, response, headers } = await this._fetch(url, { redirect: 'manual' });
    let target = '';
    if (status >= 300 && status < 400) {
      target = headers?.get?.('location') || '';
    } else if (status === 200 && response?.url) {
      target = response.url;
    } else if (status === 404) {
      return null;
    } else if (status === 429) {
      throw Error('GitHub 访问过于频繁，请稍后再试。');
    } else {
      throw Error(`获取仓库 Release 状态失败（HTTP ${status}），请稍后重试。`);
    }
    const match = String(target).match(/\/releases\/tag\/([^/?#]+)/);
    if (!match) return null;
    const tag = decodeURIComponent(match[1]);
    return {
      tag,
      url: target.startsWith('http') ? target : `https://github.com${target}`,
      publishedAt: null,
    };
  }

  async _fetchTextWithEtag(url, { allowNotFound = false } = {}) {
    const result = await this._fetch(url, { useEtag: true });
    if (result.status === 304) return { status: 304, text: result.text };
    if (allowNotFound && result.status === 404) return { status: 404, text: '' };
    if (result.status === 429) {
      throw Error('GitHub 访问过于频繁，请稍后再试。');
    }
    if (!result.response?.ok) {
      throw Error(`GitHub 返回异常（HTTP ${result.status}），请稍后重试。`);
    }
    const text = await result.response.text();
    const etag = result.headers?.get?.('etag');
    if (etag) this.etags.set(url, { etag, text });
    return { status: result.status, text };
  }

  /**
   * 流式扫描 .diff 文件头（仅提取 diff --git 路径，不缓存正文字节），
   * 即使跨版本含大型字体/压缩包也能低内存统计完整变更分布。
   */
  async _fetchDiffFilenames(url) {
    const result = await this._fetch(url, { useEtag: true, timeoutMs: DIFF_TIMEOUT_MS });
    if (result.status === 304 && result.cached) {
      return {
        status: 304,
        files: result.cached.files || [],
        truncated: Boolean(result.cached.truncated),
      };
    }
    if (result.status === 404) return { status: 404, files: [], truncated: false };
    if (result.status === 406 || result.status === 422) {
      return { status: result.status, files: [], truncated: true };
    }
    if (result.status === 429) {
      throw Error('GitHub 访问过于频繁，请稍后再试。');
    }
    if (!result.response?.ok) {
      throw Error(`GitHub 返回异常（HTTP ${result.status}），请稍后重试。`);
    }

    const names = new Set();
    let truncated = false;
    const body = result.response.body;

    if (body && typeof body.getReader === 'function') {
      const reader = body.getReader();
      const decoder = new TextDecoder('utf-8');
      let scannedBytes = 0;
      let pending = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          scannedBytes += value.byteLength || value.length || 0;
          pending += decoder.decode(value, { stream: true });
          let newline = pending.indexOf('\n');
          while (newline !== -1) {
            const line = pending.slice(0, newline).replace(/\r$/, '');
            if (line.startsWith('diff --git ')) parseDiffHeaderLine(line, names);
            pending = pending.slice(newline + 1);
            newline = pending.indexOf('\n');
          }
          if (pending.length > 8192 && !pending.startsWith('diff --git ')) {
            pending = '';
          }
          if (scannedBytes > MAX_DIFF_SCAN_BYTES) {
            truncated = true;
            await reader.cancel().catch(() => {});
            break;
          }
        }
        pending += decoder.decode();
        if (pending) {
          for (const line of pending.split(/\r?\n/)) {
            if (line.startsWith('diff --git ')) parseDiffHeaderLine(line, names);
          }
        }
      } finally {
        try {
          reader.releaseLock();
        } catch {}
      }
    } else {
      const text = await result.response.text();
      if (text.length > MAX_DIFF_SCAN_BYTES) truncated = true;
      for (const file of parseDiffFilenames(text.slice(0, MAX_DIFF_SCAN_BYTES))) {
        names.add(file);
      }
    }

    const files = Array.from(names);
    const etag = result.headers?.get?.('etag');
    if (etag && !truncated) this.etags.set(url, { etag, files, truncated: false });
    return { status: result.status, files, truncated };
  }

  async check({ force = false } = {}) {
    if (!force && this.lastResult && Date.now() - this.lastCheckedMs < COOLDOWN_MS) {
      return { ...this.lastResult, fromCache: true };
    }
    if (this.inFlight) return this.inFlight;
    this.inFlight = this._run().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  async _run() {
    const manifest = JSON.parse(
      await fs.readFile(path.join(this.resources, 'backend-manifest.json'), 'utf8'),
    );
    const localCommit = String(manifest.upstreamCommit || '')
      .trim()
      .toLowerCase();
    const localPluginVersion = String(manifest.plugin?.version || '').trim();
    if (!localCommit) throw Error('本地缺少上游版本记录（backend-manifest.json）');

    const atomUrl = `https://github.com/${UPSTREAM_REPO}/commits/main.atom`;
    const [atomRes, latestUpstreamRelease, latestAppRelease] = await Promise.all([
      this._fetchTextWithEtag(atomUrl),
      this._fetchLatestRelease(UPSTREAM_REPO),
      this._fetchLatestRelease(APP_REPO).catch(() => null),
    ]);

    const feedCommits = parseCommitsAtom(atomRes.text);
    const latestMainSha = feedCommits[0]?.sha || '';
    const compareUrl = `https://github.com/${UPSTREAM_REPO}/compare/${localCommit}...main`;

    let aheadBy = 0;
    let status = 'identical';
    let truncated = false;
    let historyRewritten = false;
    let files = [];
    let newCommits = [];

    if (latestMainSha && latestMainSha !== localCommit) {
      const localIndex = feedCommits.findIndex((c) => c.sha === localCommit);
      newCommits = localIndex >= 0 ? feedCommits.slice(0, localIndex) : feedCommits;
      aheadBy = localIndex >= 0 ? localIndex : feedCommits.length;
      status = 'ahead';

      const diffUrl = `https://github.com/${UPSTREAM_REPO}/compare/${encodeURIComponent(localCommit)}...main.diff`;
      const diffRes = await this._fetchDiffFilenames(diffUrl);
      if (diffRes.status === 404) {
        historyRewritten = true;
        status = 'diverged';
      } else {
        files = diffRes.files || [];
        truncated = Boolean(diffRes.truncated);
        if (!files.length && aheadBy > 0 && localIndex < 0) {
          // 既不在最近提交窗口里又拿不到 diff，保守按改动较大处理
          truncated = true;
        }
      }
    }

    const result = classifyUpstreamChanges({
      aheadBy,
      status,
      truncated,
      historyRewritten,
      files,
      commits: newCommits,
      localCommit,
      localPluginVersion,
      latestUpstreamRelease,
      appVersion: this.appVersion,
      latestAppRelease,
      compareUrl,
    });

    this.lastResult = result;
    this.lastCheckedMs = Date.now();
    return result;
  }
}

module.exports = {
  UpstreamChecker,
  classifyUpstreamChanges,
  categorizeFiles,
  parseCommitsAtom,
  parseDiffFilenames,
  isNonRuntimePath,
  isDependencyBaselinePath,
  UPSTREAM_REPO,
  APP_REPO,
};
