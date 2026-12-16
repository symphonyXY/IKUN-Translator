// 手动检测程序更新、流式下载并严格校验 SHA-256，支持安装版自动拉起覆盖升级与绿色版定位压缩包。
const fs = require('node:fs/promises');
const { createReadStream, createWriteStream } = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { compareVersions } = require('./profiles.cjs');
const { APP_REPO } = require('./upstream.cjs');

const CHECK_TIMEOUT_MS = 12 * 1000;
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 15 * 1000;
const MAX_REDIRECTS = 5;

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

function normalizeVersion(tag) {
  return String(tag || '')
    .trim()
    .replace(/^v/i, '');
}

function expectedAssetName(version, portable) {
  const clean = normalizeVersion(version);
  if (!clean) return '';
  return portable
    ? `IKUN-Translator-Portable-${clean}-x64.zip`
    : `IKUN-Translator-Setup-${clean}-x64.exe`;
}

function buildReleaseUrls(tag, portable, repo = APP_REPO) {
  const safeTag = String(tag || '').trim();
  const version = normalizeVersion(safeTag);
  const assetName = expectedAssetName(version, portable);
  const encodedTag = encodeURIComponent(safeTag);
  return {
    version,
    tag: safeTag,
    assetName,
    releaseUrl: safeTag
      ? `https://github.com/${repo}/releases/tag/${encodedTag}`
      : `https://github.com/${repo}/releases`,
    assetUrl:
      safeTag && assetName
        ? `https://github.com/${repo}/releases/download/${encodedTag}/${encodeURIComponent(assetName)}`
        : null,
    checksumUrl: safeTag
      ? `https://github.com/${repo}/releases/download/${encodedTag}/SHA256SUMS.txt`
      : null,
  };
}

function parseSha256Sums(text) {
  const map = new Map();
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([0-9a-f]{64})\s+\*?(.+)$/i);
    if (!match) continue;
    map.set(match[2].trim(), match[1].toLowerCase());
  }
  return map;
}

function isAllowedDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

class AppUpdater {
  constructor({
    appVersion = '1.0.0',
    portable = false,
    downloadsDir = '',
    repo = APP_REPO,
    fetcher = globalThis.fetch,
    onProgress = null,
    sidecar = null,
    hub = null,
    shell = null,
    spawnImpl = spawn,
    quitApp = null,
  } = {}) {
    this.appVersion = normalizeVersion(appVersion) || '1.0.0';
    this.portable = Boolean(portable);
    this.downloadsDir = downloadsDir;
    this.repo = repo;
    this.fetcher = fetcher;
    this.onProgress = onProgress;
    this.sidecar = sidecar;
    this.hub = hub;
    this.shell = shell;
    this.spawnImpl = spawnImpl;
    this.quitApp = quitApp;

    this.lastCheckedMs = 0;
    this.checkInFlight = null;
    this.downloadInFlight = null;
    this.downloadController = null;
    this.state = {
      status: 'idle',
      currentVersion: this.appVersion,
      portable: this.portable,
      checkedAt: null,
      available: false,
      latestVersion: null,
      latestTag: null,
      releaseUrl: `https://github.com/${this.repo}/releases`,
      assetName: null,
      assetUrl: null,
      checksumUrl: null,
      downloadedBytes: 0,
      totalBytes: 0,
      percent: 0,
      downloadedPath: null,
      verifiedSha256: null,
      message: '',
      error: '',
    };
  }

  getState() {
    return { ...this.state };
  }

  _emit(patch = {}) {
    this.state = { ...this.state, ...patch };
    const snapshot = this.getState();
    if (typeof this.onProgress === 'function') {
      try {
        this.onProgress(snapshot);
      } catch {}
    }
    return snapshot;
  }

  async _fetchWithAllowedRedirects(url, { signal, timeoutMs = CHECK_TIMEOUT_MS } = {}) {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isAllowedDownloadUrl(current)) {
        throw Error('更新下载链接指向不受信任的域名，已中止操作。');
      }
      const combinedSignal = signal
        ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs);
      let response;
      try {
        response = await this.fetcher(current, {
          redirect: 'manual',
          headers: { 'User-Agent': `IKUN-Translator/${this.appVersion}` },
          signal: combinedSignal,
        });
      } catch (error) {
        if (signal?.aborted) {
          const aborted = Error('已取消下载');
          aborted.code = 'ABORTED';
          throw aborted;
        }
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
          throw Error('连接 GitHub 超时，请检查网络或代理后重试。');
        }
        throw Error('无法连接 GitHub，请检查当前网络环境后重试。');
      }
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.get?.('location');
        if (!location) throw Error('GitHub 重定向响应缺少目标地址。');
        current = new URL(location, current).toString();
        continue;
      }
      return response;
    }
    throw Error('更新下载重定向次数过多，请稍后重试。');
  }

  async check({ force = false } = {}) {
    if (
      !force &&
      this.state.checkedAt &&
      Date.now() - this.lastCheckedMs < COOLDOWN_MS &&
      ['up-to-date', 'available', 'ready'].includes(this.state.status)
    ) {
      return this.getState();
    }
    if (this.checkInFlight) return this.checkInFlight;
    if (['downloading', 'verifying', 'installing'].includes(this.state.status)) {
      return this.getState();
    }
    this.checkInFlight = this._runCheck().finally(() => {
      this.checkInFlight = null;
    });
    return this.checkInFlight;
  }

  async _runCheck() {
    this._emit({ status: 'checking', error: '', message: '正在连接 GitHub 检测程序新版本…' });
    const latestUrl = `https://github.com/${this.repo}/releases/latest`;
    let response;
    try {
      response = await this.fetcher(latestUrl, {
        redirect: 'manual',
        headers: { 'User-Agent': `IKUN-Translator/${this.appVersion}` },
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      });
    } catch (error) {
      const msg =
        error?.name === 'TimeoutError' || error?.name === 'AbortError'
          ? '连接 GitHub 超时，请检查网络或代理后重试。'
          : '无法连接 GitHub，请检查当前网络环境后重试。';
      this._emit({ status: 'error', error: msg, message: msg });
      throw Error(msg);
    }

    let target = '';
    if (response.status >= 300 && response.status < 400) {
      target = response.headers?.get?.('location') || '';
    } else if (response.status === 200 && response.url) {
      target = response.url;
    } else if (response.status === 404) {
      this.lastCheckedMs = Date.now();
      return this._emit({
        status: 'up-to-date',
        checkedAt: new Date().toISOString(),
        available: false,
        latestVersion: this.appVersion,
        latestTag: `v${this.appVersion}`,
        releaseUrl: `https://github.com/${this.repo}/releases`,
        assetName: null,
        assetUrl: null,
        checksumUrl: null,
        message: '当前已是最新版本。',
        error: '',
      });
    } else if (response.status === 429) {
      const msg = 'GitHub 访问过于频繁，请稍后再试。';
      this._emit({ status: 'error', error: msg, message: msg });
      throw Error(msg);
    } else {
      const msg = `获取最新版本失败（HTTP ${response.status}），请稍后重试。`;
      this._emit({ status: 'error', error: msg, message: msg });
      throw Error(msg);
    }

    const match = String(target).match(/\/releases\/tag\/([^/?#]+)/);
    const latestTag = match ? decodeURIComponent(match[1]) : null;
    const latestVersion = latestTag ? normalizeVersion(latestTag) : null;
    const available = Boolean(latestVersion && compareVersions(latestVersion, this.appVersion) > 0);
    const urls = latestTag
      ? buildReleaseUrls(latestTag, this.portable, this.repo)
      : {
          version: this.appVersion,
          tag: `v${this.appVersion}`,
          assetName: null,
          releaseUrl: `https://github.com/${this.repo}/releases`,
          assetUrl: null,
          checksumUrl: null,
        };

    // 若已下载并校验过同一版本且文件仍存在，保持 ready 状态避免重复下载。
    let keepReady = false;
    if (
      available &&
      this.state.downloadedPath &&
      this.state.verifiedSha256 &&
      this.state.latestVersion === latestVersion &&
      this.state.assetName === urls.assetName
    ) {
      try {
        await fs.access(this.state.downloadedPath);
        keepReady = true;
      } catch {
        keepReady = false;
      }
    }

    this.lastCheckedMs = Date.now();
    return this._emit({
      status: available ? (keepReady ? 'ready' : 'available') : 'up-to-date',
      checkedAt: new Date().toISOString(),
      available,
      latestVersion: latestVersion || this.appVersion,
      latestTag: latestTag || `v${this.appVersion}`,
      releaseUrl: urls.releaseUrl,
      assetName: available ? urls.assetName : null,
      assetUrl: available ? urls.assetUrl : null,
      checksumUrl: available ? urls.checksumUrl : null,
      downloadedBytes: keepReady ? this.state.downloadedBytes : 0,
      totalBytes: keepReady ? this.state.totalBytes : 0,
      percent: keepReady ? 100 : 0,
      downloadedPath: keepReady ? this.state.downloadedPath : null,
      verifiedSha256: keepReady ? this.state.verifiedSha256 : null,
      message: available
        ? keepReady
          ? `新版 v${latestVersion} 已下载并校验通过，可直接${this.portable ? '打开压缩包' : '安装更新'}。`
          : `发现新版本 v${latestVersion}（当前 v${this.appVersion}）。`
        : `当前 v${this.appVersion} 已是最新版本。`,
      error: '',
    });
  }

  async download() {
    if (this.downloadInFlight) return this.downloadInFlight;
    if (!this.state.available || !this.state.assetUrl || !this.state.assetName) {
      await this.check({ force: true });
    }
    if (!this.state.available || !this.state.assetUrl || !this.state.assetName) {
      throw Error('当前已是最新版本，无需下载更新。');
    }
    if (!this.downloadsDir) throw Error('缺少更新下载目录配置。');

    const controller = new AbortController();
    this.downloadController = controller;
    this.downloadInFlight = this._runDownload(controller.signal).finally(() => {
      if (this.downloadController === controller) this.downloadController = null;
      this.downloadInFlight = null;
    });
    return this.downloadInFlight;
  }

  cancelDownload() {
    if (!this.downloadController) return { cancelled: false };
    this.downloadController.abort();
    return { cancelled: true };
  }

  async _fetchExpectedSha256(checksumUrl, assetName, signal) {
    const res = await this._fetchWithAllowedRedirects(checksumUrl, {
      signal,
      timeoutMs: CHECK_TIMEOUT_MS,
    });
    if (!res.ok) {
      throw Error(
        `无法获取校验清单 SHA256SUMS.txt（HTTP ${res.status}），请前往 Release 页面手动核对下载。`,
      );
    }
    const sums = parseSha256Sums(await res.text());
    const expected = sums.get(assetName);
    if (!expected) {
      throw Error(`发布校验清单中未包含 ${assetName}，请前往 Release 页面手动下载。`);
    }
    return expected;
  }

  async _runDownload(signal) {
    const { assetName, assetUrl, checksumUrl, latestVersion } = this.state;
    await fs.mkdir(this.downloadsDir, { recursive: true });
    const destination = path.join(this.downloadsDir, assetName);
    const partPath = destination + '.part';

    this._emit({
      status: 'downloading',
      downloadedBytes: 0,
      totalBytes: 0,
      percent: 0,
      downloadedPath: null,
      verifiedSha256: null,
      error: '',
      message: `正在获取 v${latestVersion} 校验清单…`,
    });

    try {
      const expectedSha = await this._fetchExpectedSha256(checksumUrl, assetName, signal);

      // 若目标文件已存在且 SHA-256 精确匹配，直接复用。
      try {
        const stat = await fs.stat(destination);
        if (stat.isFile()) {
          this._emit({ status: 'verifying', message: '检测到已下载文件，正在校验 SHA-256…' });
          const existingSha = await sha256File(destination);
          if (existingSha === expectedSha) {
            return this._emit({
              status: 'ready',
              downloadedBytes: stat.size,
              totalBytes: stat.size,
              percent: 100,
              downloadedPath: destination,
              verifiedSha256: expectedSha,
              message: `v${latestVersion} 校验通过，已就绪。`,
              error: '',
            });
          }
        }
      } catch {}

      this._emit({
        status: 'downloading',
        message: `正在下载 ${assetName}…`,
      });

      const response = await this._fetchWithAllowedRedirects(assetUrl, {
        signal,
        timeoutMs: DOWNLOAD_TIMEOUT_MS,
      });
      if (!response.ok || !response.body) {
        throw Error(`下载更新包失败（HTTP ${response.status}），请稍后重试或前往 Release 页面下载。`);
      }

      const totalBytes = Number(response.headers?.get?.('content-length') || 0);
      const hash = crypto.createHash('sha256');
      const writer = createWriteStream(partPath);
      const reader = response.body.getReader();
      let downloadedBytes = 0;
      let lastReportMs = 0;
      let lastPercent = -1;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = Buffer.from(value);
          hash.update(chunk);
          downloadedBytes += chunk.length;
          if (!writer.write(chunk)) {
            await new Promise((resolve, reject) => {
              writer.once('drain', resolve);
              writer.once('error', reject);
            });
          }
          const now = Date.now();
          const percent =
            totalBytes > 0 ? Math.min(99, Math.floor((downloadedBytes / totalBytes) * 100)) : 0;
          if (now - lastReportMs >= 120 || percent >= lastPercent + 2) {
            lastReportMs = now;
            lastPercent = percent;
            this._emit({
              status: 'downloading',
              downloadedBytes,
              totalBytes,
              percent,
              message:
                totalBytes > 0
                  ? `正在下载 v${latestVersion}（${percent}%）…`
                  : `正在下载 v${latestVersion}（${(downloadedBytes / 1024 / 1024).toFixed(1)} MB）…`,
            });
          }
        }
        await new Promise((resolve, reject) => {
          writer.end((err) => (err ? reject(err) : resolve()));
        });
      } catch (err) {
        writer.destroy();
        await fs.rm(partPath, { force: true }).catch(() => {});
        throw err;
      }

      this._emit({
        status: 'verifying',
        downloadedBytes,
        totalBytes: totalBytes || downloadedBytes,
        percent: 100,
        message: '下载完成，正在核对 SHA-256 完整性…',
      });

      const actualSha = hash.digest('hex');
      if (actualSha !== expectedSha) {
        await fs.rm(partPath, { force: true }).catch(() => {});
        throw Error('安装包 SHA-256 校验失败，已自动删除异常文件，请重试或前往 Release 页面手动下载。');
      }

      await fs.rm(destination, { force: true }).catch(() => {});
      await fs.rename(partPath, destination);

      return this._emit({
        status: 'ready',
        downloadedBytes,
        totalBytes: totalBytes || downloadedBytes,
        percent: 100,
        downloadedPath: destination,
        verifiedSha256: actualSha,
        message: this.portable
          ? `新版绿色包 v${latestVersion} 已下载并通过 SHA-256 校验，可打开目录替换更新。`
          : `新版安装程序 v${latestVersion} 已下载并通过 SHA-256 校验，可立即安装升级。`,
        error: '',
      });
    } catch (error) {
      await fs.rm(partPath, { force: true }).catch(() => {});
      if (error?.code === 'ABORTED' || signal.aborted) {
        return this._emit({
          status: 'available',
          downloadedBytes: 0,
          totalBytes: 0,
          percent: 0,
          message: '已取消下载。',
          error: '',
        });
      }
      const msg = error instanceof Error ? error.message : String(error);
      this._emit({
        status: 'error',
        error: msg,
        message: msg,
      });
      throw Error(msg);
    }
  }

  async install() {
    const filePath = this.state.downloadedPath;
    const expectedSha = this.state.verifiedSha256;
    if (this.state.status !== 'ready' || !filePath || !expectedSha) {
      throw Error('请先下载并通过校验后再执行安装。');
    }

    if (this.hub?.state?.tasks?.some((t) => !t.finished)) {
      throw Error('当前有正在进行的翻译任务，请等待完成或取消后再更新程序。');
    }

    // 启动前再次验证本地文件完整性，防止下载后被篡改或损坏。
    let actualSha;
    try {
      actualSha = await sha256File(filePath);
    } catch {
      this._emit({
        status: 'available',
        downloadedPath: null,
        verifiedSha256: null,
        message: '已下载的更新文件不存在，请重新下载。',
      });
      throw Error('已下载的更新文件已被移动或删除，请重新下载。');
    }
    if (actualSha !== expectedSha) {
      await fs.rm(filePath, { force: true }).catch(() => {});
      this._emit({
        status: 'error',
        downloadedPath: null,
        verifiedSha256: null,
        error: '更新文件完整性复核失败，已删除异常文件，请重新下载。',
        message: '更新文件完整性复核失败，请重新下载。',
      });
      throw Error('更新文件完整性复核失败，已删除异常文件，请重新下载。');
    }

    if (this.portable) {
      this.shell?.showItemInFolder?.(filePath);
      const message =
        '已在资源管理器中定位新版绿色压缩包。退出当前程序后，解压覆盖程序文件并保留原 data 文件夹即可完成升级。';
      this._emit({ message });
      return { launched: false, portable: true, path: filePath, message };
    }

    this._emit({
      status: 'installing',
      message: '正在关闭本地引擎并启动新版安装程序…',
      error: '',
    });

    try {
      if (this.sidecar?.stop) {
        await this.sidecar.stop();
      }
      const child = this.spawnImpl(filePath, [], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.unref?.();
    } catch (error) {
      const msg = `启动安装程序失败：${error instanceof Error ? error.message : String(error)}`;
      this._emit({ status: 'error', error: msg, message: msg });
      throw Error(msg);
    }

    const message = '已启动新版安装程序，当前应用即将退出以完成覆盖升级。';
    this._emit({ message });
    if (typeof this.quitApp === 'function') {
      setTimeout(() => {
        try {
          this.quitApp();
        } catch {}
      }, 250);
    }
    return { launched: true, portable: false, path: filePath, message };
  }

  async openDownloadedFile() {
    if (!this.state.downloadedPath) throw Error('尚未下载更新文件。');
    await fs.access(this.state.downloadedPath);
    this.shell?.showItemInFolder?.(this.state.downloadedPath);
    return true;
  }
}

module.exports = {
  AppUpdater,
  normalizeVersion,
  expectedAssetName,
  buildReleaseUrls,
  parseSha256Sums,
  isAllowedDownloadUrl,
  sha256File,
};
