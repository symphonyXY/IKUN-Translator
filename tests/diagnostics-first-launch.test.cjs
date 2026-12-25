// 验证首启引擎竞态体检不误报、体检中途取消、多屏窗口纠偏、启动打卡指标与全新 1.0.0 配置自愈。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Diagnostics } = require('../electron/environment/diagnostics.cjs');
const { Sidecar } = require('../electron/sidecar.cjs');
const { Settings, SCHEMA_VERSION } = require('../electron/settings.cjs');
const { clampWindowBounds } = require('../electron/desktop/window-bounds.cjs');
const { StartupMetrics } = require('../electron/desktop/startup-metrics.cjs');
const { readExeVersionFast } = require('../electron/environment/windows.cjs');

test('first-launch diagnostics waits for starting engine instead of reporting false red health error', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikun-diag-first-'));
  try {
    const timeline = [];
    const sidecar = new EventEmitter();
    sidecar.state = {
      status: 'starting',
      phase: 'preparing-assets',
      port: 8890,
      message: '正在准备离线 AI 模型与中文字体…',
      pid: null,
    };
    sidecar.child = null;
    sidecar.snapshot = () => ({ ...sidecar.state });
    sidecar.whenSettled = Sidecar.prototype.whenSettled.bind(sidecar);
    sidecar.health = async () => {
      timeline.push('health');
      assert.equal(sidecar.state.status, 'running', 'health must only run after engine settles');
      return { status: 'ok', version: '4.3.6', pid: 4242 };
    };

    const zotero = {
      detect: async () => {
        timeline.push('zotero');
        return {
          installs: [{ path: 'C:/Zotero/zotero.exe', version: '11.0' }],
          running: [],
          bundled: { valid: true, version: '4.3.6' },
          profiles: [{ name: 'default', state: 'current', fileVersion: '4.3.6' }],
        };
      },
    };

    const progressEvents = [];
    const diagnostics = new Diagnostics({
      resources: dir,
      dataDir: dir,
      sidecar,
      zotero,
      probes: {
        dataIntegrity: async () => {
          timeline.push('data');
          return { writable: true, freeBytes: 20 * 1024 ** 3 };
        },
        portInfo: async (port, pid) => {
          timeline.push('port');
          return {
            port,
            address: `http://127.0.0.1:${port}`,
            owners: [{ pid, name: 'python', owned: true }],
            free: false,
            external: false,
          };
        },
        assetsIntegrity: async () => {
          timeline.push('assets');
          return { ok: true, total: 12, failures: [] };
        },
        pythonIntegrity: async () => {
          timeline.push('python');
          return { ok: true, total: 100, version: '3.12.16', failures: [] };
        },
      },
    });

    setTimeout(() => {
      sidecar.child = { pid: 4242 };
      sidecar.state = {
        status: 'running',
        phase: 'ready',
        port: 8890,
        message: '引擎运行中',
        pid: 4242,
      };
      sidecar.emit('status', sidecar.snapshot());
    }, 60);

    const report = await diagnostics.run({ onProgress: (evt) => progressEvents.push(evt) });
    assert.equal(report.cancelled, false);
    assert.equal(report.checks.length, 7);
    for (const item of report.checks) {
      assert.equal(
        item.status,
        'green',
        `expected ${item.id} green, got ${item.status}: ${item.detail}`,
      );
    }
    assert.ok(progressEvents.some((e) => e.label.includes('首次启动正在准备离线模型')));
    assert.ok(timeline.indexOf('health') < timeline.indexOf('assets'));
    assert.ok(timeline.indexOf('assets') < timeline.indexOf('python'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('diagnostics accurately reports red when starting engine genuinely fails and supports cancellation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikun-diag-err-'));
  try {
    const sidecar = new EventEmitter();
    sidecar.state = {
      status: 'starting',
      phase: 'booting',
      port: 8890,
      message: '启动中',
      pid: null,
    };
    sidecar.child = null;
    sidecar.snapshot = () => ({ ...sidecar.state });
    sidecar.whenSettled = Sidecar.prototype.whenSettled.bind(sidecar);
    sidecar.health = async () => {
      throw new Error('本应用引擎未运行');
    };
    const baseProbes = {
      dataIntegrity: async () => ({ writable: true, freeBytes: 5 * 1024 ** 3 }),
      portInfo: async (port) => ({
        port,
        address: `http://127.0.0.1:${port}`,
        owners: [],
        free: true,
        external: false,
      }),
      assetsIntegrity: async () => ({ ok: true, total: 5, failures: [] }),
      pythonIntegrity: async () => ({ ok: true, total: 10, version: '3.12.16', failures: [] }),
    };
    const zotero = {
      detect: async () => ({
        installs: [],
        running: [],
        bundled: { valid: true, version: '4.3.6' },
        profiles: [],
      }),
    };

    const diagFail = new Diagnostics({
      resources: dir,
      dataDir: dir,
      sidecar,
      zotero,
      probes: baseProbes,
    });
    setTimeout(() => {
      sidecar.state = {
        status: 'error',
        phase: 'error',
        port: 8890,
        message: '引擎退出 (1)',
        pid: null,
      };
      sidecar.emit('status', sidecar.snapshot());
    }, 30);
    const failedReport = await diagFail.run();
    assert.equal(failedReport.checks.find((c) => c.id === 'health').status, 'red');

    sidecar.state = {
      status: 'starting',
      phase: 'preparing-assets',
      port: 8890,
      message: '准备中',
      pid: null,
    };
    const diagCancel = new Diagnostics({
      resources: dir,
      dataDir: dir,
      sidecar,
      zotero,
      probes: baseProbes,
    });
    const pending = diagCancel.run();
    setTimeout(() => diagCancel.cancel(), 30);
    const cancelledReport = await pending;
    assert.equal(cancelledReport.cancelled, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('clampWindowBounds preserves valid monitor placement and recovers disconnected displays', () => {
  const displays = [
    { workArea: { x: 0, y: 0, width: 1920, height: 1040 }, isPrimary: true },
    { workArea: { x: 1920, y: 0, width: 1920, height: 1040 }, isPrimary: false },
  ];
  const onSecond = clampWindowBounds(
    { x: 2050, y: 120, width: 1240, height: 820, maximized: false },
    displays,
    { width: 1240, height: 820, minWidth: 860, minHeight: 620 },
  );
  assert.equal(onSecond.x, 2050);
  assert.equal(onSecond.y, 120);

  const recovered = clampWindowBounds(
    { x: 2050, y: 120, width: 1240, height: 820, maximized: true },
    [displays[0]],
    { width: 1240, height: 820, minWidth: 860, minHeight: 620 },
  );
  assert.ok(recovered.x >= 0 && recovered.x + recovered.width <= 1920);
  assert.equal(recovered.maximized, true);
});

test('fresh 1.0.0 settings schema supports eyecare, palette, glassOpacity sync and corrupt backup', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikun-settings-v1-'));
  try {
    const settings = new Settings(dir);
    assert.equal(settings.snapshot().schemaVersion, SCHEMA_VERSION);
    assert.equal(settings.snapshot().port, 8890);

    settings.update({ theme: 'eyecare', palette: 'blue', glassOpacity: 15, port: 8912 });
    assert.equal(settings.snapshot().material, 'clear');
    assert.equal(settings.snapshot().palette, 'blue');
    assert.equal(settings.snapshot().port, 8912);
    settings.update({ material: 'solid' });
    assert.equal(settings.snapshot().glassOpacity, 100);

    fs.writeFileSync(settings.file, '{broken json');
    const recovered = new Settings(dir);
    assert.ok(recovered.loadError);
    assert.equal(recovered.snapshot().palette, 'graphite');
    assert.ok(
      fs.readdirSync(dir).some((name) => name.includes('.corrupt.') && name.endsWith('.bak')),
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('startup metrics records millisecond milestones once and flushes clean log summary', () => {
  const origin = performance.now() - 10;
  const metrics = new StartupMetrics(origin);
  metrics.mark('lockMs');
  metrics.mark('windowShownMs');
  metrics.mark('domReadyMs');
  metrics.mark('engineReadyMs');
  metrics.recordDuration('zoteroProbeMs', 28.44);
  const snap = metrics.snapshot();
  assert.ok(snap.lockMs >= 0);
  assert.equal(snap.zoteroProbeMs, 28.4);

  const lines = [];
  const log = { write: (text) => lines.push(text) };
  metrics.maybeFlush(log);
  metrics.maybeFlush(log);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^\[startup\] lock=.*shown=.*engine=.*zotero=28\.4ms\n$/);
});

test('readExeVersionFast extracts UTF-16LE PE ProductVersion without spawning PowerShell', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikun-pe-ver-'));
  try {
    const fakeExe = path.join(dir, 'sample.exe');
    const payload = Buffer.concat([
      Buffer.from('MZ\0\0padding'),
      Buffer.from('ProductVersion\0\0', 'utf16le'),
      Buffer.from('11.0.2\0', 'utf16le'),
    ]);
    fs.writeFileSync(fakeExe, payload);
    assert.equal(await readExeVersionFast(fakeExe), '11.0.2');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
