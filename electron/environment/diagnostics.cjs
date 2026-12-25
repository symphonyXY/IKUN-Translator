// 汇总分阶段实时自检、首启就绪等待、错峰校验、端口修复与脱敏诊断包导出。
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { pythonIntegrity, assetsIntegrity } = require('./integrity.cjs');
const { portInfo, findFreePort } = require('./windows.cjs');
const { redact, recentLogs, configurationSecrets } = require('./privacy.cjs');
const { textZip } = require('./archive.cjs');

const CHECK_ORDER = ['python', 'assets', 'health', 'port', 'zotero', 'plugin', 'data'];
const CHECK_TITLES = {
  python: 'Python 3.12 运行库',
  assets: '离线 AI 模型与中文字体',
  health: '翻译引擎 /health',
  port: '本地服务端口',
  zotero: 'Zotero 安装与运行状态',
  plugin: '离线 .xpi 插件',
  data: '用户数据目录',
};
const DEFAULT_ACTIONS = {
  python: 'resources',
  assets: 'resources',
  health: 'engine',
  port: 'copy',
  zotero: 'zotero',
  plugin: 'plugin',
  data: 'data',
};

function row(id, title, status, detail, action) {
  return { id, title, status, detail, action };
}

function isAbortError(error) {
  return Boolean(error && (error.code === 'ABORT_ERR' || error.name === 'AbortError'));
}

async function dataIntegrity(directory) {
  const probe = path.join(directory, '.write-check-' + crypto.randomUUID());
  let writable = false;
  try {
    const handle = await fs.open(probe, 'wx');
    try {
      await handle.writeFile('IKUN self-check');
      await handle.sync();
      writable = true;
    } finally {
      await handle.close();
    }
  } finally {
    await fs.rm(probe, { force: true });
  }
  const disk = await fs.statfs(directory);
  return { writable, freeBytes: disk.bavail * disk.bsize };
}

class Diagnostics {
  constructor({
    resources,
    dataDir,
    sidecar,
    zotero,
    settings,
    hub,
    startupMetrics,
    onProgress,
    probes,
  } = {}) {
    Object.assign(this, {
      resources,
      dataDir,
      sidecar,
      zotero,
      settings,
      hub,
      startupMetrics,
      onProgress,
    });
    this.probes = {
      pythonIntegrity,
      assetsIntegrity,
      portInfo,
      dataIntegrity,
      ...probes,
    };
    this.last = null;
    this.inFlight = null;
    this.controller = null;
  }

  async summary() {
    const started = performance.now();
    const zotero = await this.zotero.detect();
    this.startupMetrics?.recordDuration?.('zoteroProbeMs', performance.now() - started);
    return { zotero, service: this.sidecar.snapshot() };
  }

  cancel() {
    if (this.controller) {
      this.controller.abort();
      return true;
    }
    return false;
  }

  run(options = {}) {
    if (this.inFlight) return this.inFlight;
    const controller = new AbortController();
    this.controller = controller;
    const progressSink = options.onProgress || this.onProgress;
    this.inFlight = this.inspect({ signal: controller.signal, onProgress: progressSink }).finally(
      () => {
        if (this.controller === controller) this.controller = null;
        this.inFlight = null;
      },
    );
    return this.inFlight;
  }

  async inspect({ signal, onProgress } = {}) {
    const start = performance.now();
    const map = new Map(
      CHECK_ORDER.map((id) => [
        id,
        row(id, CHECK_TITLES[id], 'pending', '等待检查…', DEFAULT_ACTIONS[id]),
      ]),
    );
    const emit = (label) => {
      if (typeof onProgress !== 'function') return;
      const checks = CHECK_ORDER.map((id) => map.get(id));
      const completed = checks.filter((c) => ['green', 'yellow', 'red'].includes(c.status)).length;
      onProgress({
        running: true,
        label,
        completed,
        total: CHECK_ORDER.length,
        checks,
        service: this.sidecar.snapshot(),
      });
    };
    const setItem = (id, status, detail, action = DEFAULT_ACTIONS[id]) => {
      map.set(id, row(id, CHECK_TITLES[id], status, detail, action));
    };
    const ensureNotAborted = () => {
      if (signal?.aborted) {
        const error = new Error('环境体检已取消');
        error.code = 'ABORT_ERR';
        throw error;
      }
    };

    try {
      // 阶段 1：先跑轻量级项（数据目录与 Zotero），毫秒级反馈给界面。
      setItem('data', 'checking', '正在检查数据目录写入权限与可用空间…');
      setItem('zotero', 'checking', '正在检测本机 Zotero 安装与配置…');
      setItem('plugin', 'checking', '正在校验内置 .xpi 插件…');
      emit('正在检查用户数据目录与 Zotero 状态…');

      const [dataRes, zoteroRes] = await Promise.allSettled([
        this.probes.dataIntegrity(this.dataDir),
        this.zotero.detect({ force: true }),
      ]);
      ensureNotAborted();

      const zoteroValue = zoteroRes.status === 'fulfilled' ? zoteroRes.value : null;
      const profile = zoteroValue?.profiles[0];
      setItem(
        'data',
        dataRes.status === 'fulfilled' && dataRes.value.writable
          ? dataRes.value.freeBytes < 1024 ** 3
            ? 'yellow'
            : 'green'
          : 'red',
        dataRes.status === 'fulfilled'
          ? `可写 · 剩余 ${(dataRes.value.freeBytes / 1024 ** 3).toFixed(1)} GB · %LOCALAPPDATA%/IKUN Translator`
          : '数据目录无法写入或读取磁盘空间，请检查权限与磁盘空间',
        'data',
      );
      setItem(
        'zotero',
        zoteroValue?.error ? 'red' : zoteroValue?.installs.length ? 'green' : 'yellow',
        zoteroValue?.error ||
          (zoteroValue?.installs.length
            ? `Zotero ${zoteroValue.installs[0].version || '版本未知'} · ${zoteroValue.running.length ? '运行中' : '未运行'} · ${zoteroValue.profiles.length} 个配置`
            : '未发现安装路径，请安装 Zotero 或启动后重试'),
        'zotero',
      );
      setItem(
        'plugin',
        !zoteroValue?.bundled.valid
          ? 'red'
          : ['current', 'newer'].includes(profile?.state)
            ? 'green'
            : 'yellow',
        zoteroValue?.bundled.valid
          ? `内置 ${zoteroValue.bundled.version} · ${profile ? profile.name + '：' + pluginLabel(profile) : '未发现配置，请先启动 Zotero 一次'}`
          : '内置插件缺失或校验失败',
        zoteroValue?.bundled.valid ? 'plugin' : 'resources',
      );
      emit('数据目录与 Zotero 检查完成');

      // 阶段 2：协同等待首启引擎就绪，杜绝新设备首次启动期间抢跑误报红灯。
      let service = this.sidecar.snapshot();
      if (service.status === 'starting') {
        const waitDetail =
          service.phase === 'preparing-assets'
            ? '首次启动正在准备离线模型与中文字体，体检将等待完成后继续…'
            : '内置引擎正在完成启动，体检将等待就绪后自动检测…';
        setItem('health', 'checking', waitDetail, 'engine');
        setItem('port', 'checking', '等待引擎绑定本地端口…', 'copy');
        emit(waitDetail);
        if (typeof this.sidecar.whenSettled === 'function') {
          service = await this.sidecar.whenSettled(signal);
        }
      }
      ensureNotAborted();

      setItem('health', 'checking', '正在核验翻译引擎 /health 响应…', 'engine');
      setItem('port', 'checking', '正在检测本地服务端口占用…', 'copy');
      emit('正在核验翻译引擎与本地服务端口…');

      const [healthRes, portRes] = await Promise.allSettled([
        (async () => {
          const started = performance.now();
          const value = await this.sidecar.health();
          return { ok: true, ms: Math.round(performance.now() - started), version: value.version };
        })(),
        this.probes.portInfo(service.port, this.sidecar.child?.pid, signal),
      ]);
      ensureNotAborted();

      service = this.sidecar.snapshot();
      setItem(
        'health',
        healthRes.status === 'fulfilled'
          ? 'green'
          : service.status === 'stopped'
            ? 'yellow'
            : 'red',
        healthRes.status === 'fulfilled'
          ? `身份与 PID 校验通过 · ${healthRes.value.ms} ms`
          : '未通过健康检查 · ' + (service.status === 'stopped' ? '引擎已停止' : service.message),
        'engine',
      );
      const portValue = portRes.status === 'fulfilled' ? portRes.value : null;
      setItem(
        'port',
        !portValue
          ? 'red'
          : portValue.external
            ? 'red'
            : portValue.owners.length
              ? 'green'
              : portValue.free
                ? 'yellow'
                : 'red',
        portValue
          ? `${portValue.address} · ${portValue.owners.map((x) => `${x.name} / PID ${x.pid}${x.owned ? '（本应用引擎）' : ''}`).join('；') || (portValue.free ? '空闲，等待引擎启动' : '无法绑定，可能被系统保留')}`
          : '无法读取端口信息，请重新检测',
        portValue?.external || (!portValue?.free && !portValue?.owners.length) ? 'port' : 'copy',
      );
      emit('翻译引擎与端口检查完成');

      // 阶段 3：引擎首启磁盘拷贝已完成，错峰顺序校验离线模型与 Python 运行库，避免冷盘争抢超时。
      setItem('assets', 'checking', '正在逐文件校验离线 AI 模型与中文字体 SHA-256…', 'resources');
      emit('正在校验离线 AI 模型与中文字体…');
      const [assetsRes] = await Promise.allSettled([
        this.probes.assetsIntegrity(this.resources, signal),
      ]);
      ensureNotAborted();
      const assetsGood = assetsRes.status === 'fulfilled' && assetsRes.value.ok;
      setItem(
        'assets',
        assetsGood ? 'green' : 'red',
        assetsGood
          ? `${assetsRes.value.total} 个文件 SHA-256 校验通过`
          : assetsRes.status === 'rejected'
            ? String(assetsRes.reason.message)
            : `${assetsRes.value.failures?.length || 0} 个文件缺失或损坏；请用完整离线安装包修复`,
        'resources',
      );
      emit('离线模型与字体校验完成');

      setItem('python', 'checking', '正在校验 Python 3.12 运行库与核心模块…', 'resources');
      emit('正在校验 Python 3.12 运行库…');
      const [pythonRes] = await Promise.allSettled([
        this.probes.pythonIntegrity(this.resources, signal),
      ]);
      ensureNotAborted();
      const pythonGood = pythonRes.status === 'fulfilled' && pythonRes.value.ok;
      setItem(
        'python',
        pythonGood ? 'green' : 'red',
        pythonGood
          ? `${pythonRes.value.total} 个文件 SHA-256 校验通过${pythonRes.value.version ? ' · ' + pythonRes.value.version : ''}`
          : pythonRes.status === 'rejected'
            ? String(pythonRes.reason.message)
            : `${pythonRes.value.failures?.length || 0} 个文件缺失或损坏；请用完整离线安装包修复`,
        'resources',
      );

      const checks = CHECK_ORDER.map((id) => map.get(id));
      const report = {
        checkedAt: new Date().toISOString(),
        durationMs: Math.round(performance.now() - start),
        cancelled: false,
        service,
        checks,
        port: portValue,
        zotero: zoteroValue,
        health: healthRes.status === 'fulfilled' ? healthRes.value : { ok: false },
        data: dataRes.status === 'fulfilled' ? dataRes.value : null,
      };
      this.last = report;
      if (typeof onProgress === 'function') {
        onProgress({
          running: false,
          label: '环境体检已完成',
          completed: CHECK_ORDER.length,
          total: CHECK_ORDER.length,
          checks,
          service,
          report,
        });
      }
      return report;
    } catch (error) {
      if (isAbortError(error)) {
        const checks = CHECK_ORDER.map((id) => {
          const item = map.get(id);
          if (item.status === 'checking' || item.status === 'pending') {
            return row(id, item.title, 'pending', '已取消', item.action);
          }
          return item;
        });
        if (typeof onProgress === 'function') {
          onProgress({
            running: false,
            cancelled: true,
            label: '已取消环境体检',
            completed: checks.filter((c) => ['green', 'yellow', 'red'].includes(c.status)).length,
            total: CHECK_ORDER.length,
            checks,
            service: this.sidecar.snapshot(),
          });
        }
        return {
          checkedAt: new Date().toISOString(),
          durationMs: Math.round(performance.now() - start),
          cancelled: true,
          service: this.sidecar.snapshot(),
          checks,
          port: null,
          zotero: null,
          health: { ok: false },
          data: null,
        };
      }
      throw error;
    }
  }

  async switchPort() {
    const activity = await this.hub.refresh();
    if (this.sidecar.child && activity.unavailable)
      throw Error('无法确认任务状态，请恢复连接后重试');
    if (this.hub.state.tasks.some((x) => !x.finished)) throw Error('请等待当前翻译结束后再切换端口');
    const port = await findFreePort(this.sidecar.snapshot().port),
      service = await this.sidecar.setPort(port);
    this.settings.update({ port });
    return { service, message: `已切换到 ${port}，请同步修改 Zotero 插件中的服务端口。` };
  }

  async logs() {
    return recentLogs(this.dataDir);
  }

  async exportTo(file, versions) {
    // 不遍历打包数据目录，不读取 PDF、任务正文、settings.json 或用户配置。
    const report = await this.run(),
      secrets = await configurationSecrets(this.dataDir);
    if (report?.cancelled) throw Error('诊断导出已取消');
    // 先逐值脱敏再序列化，避免错误信息中的引号或 api_key 字样破坏报告 JSON。
    const scrub = (value) =>
      typeof value === 'string'
        ? redact(value, secrets)
        : Array.isArray(value)
          ? value.map(scrub)
          : value && typeof value === 'object'
            ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scrub(item)]))
            : value;
    const sanitize = (value) => JSON.stringify(scrub(value), null, 2);
    const safeReport = {
      ...report,
      zotero: report.zotero
        ? {
            ...report.zotero,
            profiles: report.zotero.profiles.map((p, i) => ({
              name: `Profile ${i + 1}`,
              default: p.default,
              state: p.state,
              fileVersion: p.fileVersion,
              registeredVersion: p.registeredVersion,
              active: p.active,
            })),
            installs: report.zotero.installs.map((x) => ({ version: x.version })),
            running: report.zotero.running.map((x) => ({ pid: x.pid })),
          }
        : null,
    };
    const archive = textZip({
      'system.json': sanitize({
        app: versions,
        platform: os.platform(),
        release: os.release(),
        arch: os.arch(),
        totalMemoryGB: Math.round(os.totalmem() / 1024 ** 3),
        startupMetrics: this.startupMetrics?.snapshot?.() || null,
      }),
      'self-check.json': sanitize(safeReport),
      'recent-logs.txt': redact(await this.logs(), secrets),
      'readme.txt': '本诊断包仅含系统信息、自检报告与脱敏日志。未包含论文 PDF、用户配置或密钥。\n',
    });
    const temporary = file + '.' + crypto.randomUUID() + '.tmp';
    try {
      const handle = await fs.open(temporary, 'wx');
      try {
        await handle.writeFile(archive);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await fs.rename(temporary, file);
    } finally {
      await fs.rm(temporary, { force: true });
    }
    return { file, bytes: archive.length };
  }
}

function pluginLabel(profile) {
  const names = {
    current: '已安装并启用',
    newer: '已安装较新版本',
    outdated: '可离线更新',
    pending: '已写入，待 Zotero 确认',
    missing: '未安装',
    disabled: '已禁用，请在 Zotero 中启用',
    inactive: '尚未启用',
    unreadable: '扩展信息无法读取',
  };
  return `${profile.fileVersion || profile.registeredVersion || '无版本'} · ${names[profile.state] || '待检查'}`;
}

module.exports = { Diagnostics, dataIntegrity, pluginLabel };
