// 记录主进程冷启动各关键里程碑毫秒耗时，写入脱敏运行日志并供环境诊断使用。
const { performance } = require('node:perf_hooks');

class StartupMetrics {
  constructor(origin = performance.now()) {
    this.origin = origin;
    this.marks = {
      lockMs: null,
      appReadyMs: null,
      windowCreatedMs: null,
      windowShownMs: null,
      domReadyMs: null,
      engineReadyMs: null,
      zoteroProbeMs: null,
    };
    this.flushed = false;
    this.flushTimer = null;
  }

  mark(key) {
    if (!(key in this.marks) || this.marks[key] !== null) return this.marks[key];
    const elapsed = Math.round((performance.now() - this.origin) * 10) / 10;
    this.marks[key] = elapsed;
    return elapsed;
  }

  recordDuration(key, durationMs) {
    if (!(key in this.marks) || this.marks[key] !== null) return this.marks[key];
    if (!Number.isFinite(durationMs) || durationMs < 0) return null;
    const rounded = Math.round(durationMs * 10) / 10;
    this.marks[key] = rounded;
    return rounded;
  }

  snapshot() {
    return { ...this.marks };
  }

  formatLine() {
    const fmt = (value) => (value === null ? '-' : `${value}ms`);
    const m = this.marks;
    return (
      `[startup] lock=${fmt(m.lockMs)} ready=${fmt(m.appReadyMs)} ` +
      `window=${fmt(m.windowCreatedMs)} shown=${fmt(m.windowShownMs)} ` +
      `dom=${fmt(m.domReadyMs)} engine=${fmt(m.engineReadyMs)} ` +
      `zotero=${fmt(m.zoteroProbeMs)}`
    );
  }

  flush(log) {
    if (this.flushed) return false;
    this.flushed = true;
    clearTimeout(this.flushTimer);
    this.flushTimer = null;
    try {
      log?.write?.(this.formatLine() + '\n');
    } catch {}
    return true;
  }

  maybeFlush(log, { silent = false } = {}) {
    if (this.flushed) return;
    const uiDone = silent || (this.marks.windowShownMs !== null && this.marks.domReadyMs !== null);
    if (uiDone && this.marks.engineReadyMs !== null) {
      this.flush(log);
      return;
    }
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => this.flush(log), 12000);
      this.flushTimer.unref?.();
    }
  }
}

module.exports = { StartupMetrics };
