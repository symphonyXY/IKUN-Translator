const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { StringDecoder } = require('node:string_decoder');

const {redact}=require('./environment/privacy.cjs');
class RotatingLog {
  constructor(directory) {
    fs.mkdirSync(directory, { recursive: true });
    this.file = path.join(directory, 'backend.log');
  }
  write(text) {
    text = redact(text);
    if (fs.existsSync(this.file) && fs.statSync(this.file).size + Buffer.byteLength(text) > 2 * 1024 * 1024) {
      for (let i = 4; i >= 1; i--) {
        const src = i === 1 ? this.file : `${this.file}.${i - 1}`;
        const dst = `${this.file}.${i}`;
        if (fs.existsSync(dst)) fs.unlinkSync(dst);
        if (fs.existsSync(src)) fs.renameSync(src, dst);
      }
    }
    fs.appendFileSync(this.file, text);
  }
  capture(stream, label) {
    const decoder = new StringDecoder('utf8');
    let pending = '';
    stream.on('data', chunk => {
      pending += decoder.write(chunk);
      const lines = pending.split(/[\r\n]/);
      pending = lines.pop();
      for (const line of lines) if (line) this.write(`[${new Date().toISOString()}] ${label} ${line}\n`);
      // Do not persist an incomplete long secret-bearing line.
      if (pending.length > 65536) pending = '[oversized log line omitted]';
    });
    stream.on('end', () => { pending += decoder.end(); if (pending) this.write(`${label} ${pending}\n`); });
  }
}
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function available(port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', () => reject(new Error(`端口 ${port} 已被占用，请停止其他服务或切换端口。`)));
    server.listen({ host: '127.0.0.1', port, exclusive: true }, () => server.close(resolve));
  });
}
class Sidecar extends EventEmitter {
  constructor({ resources, dataDir }) {
    super();
    this.resources = resources;
    this.dataDir = dataDir;
    fs.mkdirSync(dataDir, { recursive: true });
    this.log = new RotatingLog(path.join(dataDir, 'logs'));
    this.settingsFile = path.join(dataDir, 'desktop.json');
    let port = 8890;
    try { const saved = JSON.parse(fs.readFileSync(this.settingsFile)); if (Number.isInteger(saved.port) && saved.port >= 1024 && saved.port <= 65535) port = saved.port; } catch {}
    this.state = { status: 'stopped', port, message: '引擎已停止', pid: null };
    this.queue = Promise.resolve();
    this.child = null;
    this.timer = null;
  }
  snapshot() { return { ...this.state }; }
  update(values) { Object.assign(this.state, values); this.emit('status', this.snapshot()); }
  action(fn) {
    const result = this.queue.then(fn);
    this.queue = result.catch(() => {});
    return result;
  }
  start() { this.cancelStart = false; return this.action(() => this._start()); }
  stop() { this.cancelStart = true; return this.action(() => this._stop()); }
  restart() { this.cancelStart = false; return this.action(async () => { await this._stop(); return this._start(); }); }
  setPort(port) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return Promise.reject(new Error('端口必须为 1024–65535 的整数'));
    this.cancelStart = false;
    return this.action(async () => {
      if (port === this.state.port) return this.snapshot();
      await available(port); // Reject without disturbing the current service.
      const wasRunning = !!this.child;
      await this._stop();
      fs.writeFileSync(this.settingsFile + '.tmp', JSON.stringify({ port }));
      fs.renameSync(this.settingsFile + '.tmp', this.settingsFile);
      this.update({ port });
      return wasRunning ? this._start() : this.snapshot();
    });
  }
  async health() {
    const child = this.child, port = this.state.port;
    if (!child?.pid) throw new Error('本应用引擎未运行');
    const response = await fetch(`http://127.0.0.1:${this.state.port}/health`, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) throw new Error(`Health HTTP ${response.status}`);
    const result = await response.json();
    if (child !== this.child || port !== this.state.port || !Number.isInteger(result.pid) || result.status !== 'ok' || result.desktop !== 'IKUN Translator' || result.pid !== child.pid) throw new Error('服务身份校验失败');
    return result;
  }
  async activity() {
    if (!this.child || this.state.status !== 'running') return { contact: null, tasks: [], unavailable: '引擎未运行' };
    const pid = this.child.pid;
    await this.health();
    const response = await fetch(`http://127.0.0.1:${this.state.port}/api/desktop/activity`, { signal: AbortSignal.timeout(2000) });
    if (!response.ok) throw new Error('任务状态读取失败，请重启服务加载更新');
    const result = await response.json();
    if (this.child?.pid !== pid) throw new Error('服务正在重启');
    const fields = ['taskId','fileName','status','message','progress','service','active','finished','startTime','endTime'];
    return { contact: result.contact ? { at: result.contact.at, route: result.contact.route } : null,
      tasks: (result.tasks || []).slice(0,200).map(task => Object.fromEntries(fields.filter(k => k in task).map(k => [k, typeof task[k] === 'string' ? redact(task[k]) : task[k]]))) };
  }
  async cancelTask(taskId) {
    if (typeof taskId !== 'string' || !taskId || taskId.length > 200) throw new Error('任务编号无效');
    await this.health();
    const response = await fetch(`http://127.0.0.1:${this.state.port}/api/task/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ taskId }), signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('取消失败，任务可能已结束');
    return this.activity();
  }
  async _start() {
    if (this.child) return this.snapshot();
    if (this.cancelStart) return this.snapshot();
    this.update({ status: 'starting', message: '正在启动内置引擎…', pid: null });
    try {
      const python = path.join(this.resources, 'python-runtime', 'python.exe');
      for (const required of [python, path.join(this.resources, 'backend-manifest.json'), path.join(this.resources, 'offline-assets', 'manifest.json')]) {
        if (!fs.existsSync(required)) throw new Error('离线后端尚未准备完成，请运行 npm run prepare:backend');
      }
      await available(this.state.port);
      const env = { ...process.env, PYTHONNOUSERSITE: '1', PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1', PYTHONUNBUFFERED: '1' };
      delete env.PYTHONHOME; delete env.PYTHONPATH; delete env.IKUN_DATA_DIR;
      const child = spawn(python, ['-s', '-B', '-u', path.join(this.resources, 'backend', 'bootstrap.py'), '--data-dir', this.dataDir, '--port', String(this.state.port), '--parent-pid', String(process.pid)], { cwd: this.dataDir, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      this.child = child;
      child.stdin.on('error', () => {});
      this.log.capture(child.stdout, 'stdout'); this.log.capture(child.stderr, 'stderr');
      child.once('error', error => this.update({ status: 'error', message: redact(error.message) }));
      child.once('exit', (code, signal) => {
        if (this.child !== child) return;
        this.child = null;
        clearInterval(this.timer);
        this.update({ status: this.state.status === 'stopping' ? 'stopped' : 'error', pid: null, message: this.state.status === 'stopping' ? '引擎已停止' : `引擎退出 (${code ?? signal})，请查看后端日志。` });
      });
      const deadline = Date.now() + 120000;
      while (Date.now() < deadline) {
        if (this.cancelStart) { await this._stop(); return this.snapshot(); }
        if (this.child !== child) throw new Error(this.state.message);
        try {
          const health = await this.health();
          this.update({ status: 'running', message: '引擎运行中', pid: child.pid, version: health.version, python: health.python });
          let checking = false;
          this.timer = setInterval(async () => {
            if (checking || this.state.status === 'stopping') return;
            checking = true;
            try { await this.health(); if (this.child === child && this.state.status !== 'stopping') this.update({ status: 'running', message: '引擎运行中' }); }
            catch { if (this.child === child && this.state.status !== 'stopping') this.update({ status: 'error', message: '引擎健康检查失败，可尝试重启。' }); }
            finally { checking = false; }
          }, 5000);
          this.timer.unref();
          return this.snapshot();
        } catch { await delay(250); }
      }
      throw new Error('引擎启动超时，请查看后端日志。');
    } catch (error) {
      await this._stop();
      this.update({ status: 'error', message: redact(error.message), pid: null });
      this.log.write(`${this.state.message}\n`);
      return this.snapshot();
    }
  }
  async _stop() {
    clearInterval(this.timer);
    const child = this.child;
    if (!child) { this.update({ status: 'stopped', message: '引擎已停止', pid: null }); return this.snapshot(); }
    this.update({ status: 'stopping', message: '正在停止引擎…' });
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.stdin.end('shutdown\n');
    await Promise.race([exited, delay(5000)]);
    if (this.child === child) {
      await new Promise(resolve => {
        const kill = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        kill.once('error', resolve); kill.once('exit', resolve);
      });
      await Promise.race([exited, delay(3000)]);
    }
    if (this.child === child) throw new Error('无法确认后端已退出');
    return this.snapshot();
  }
}
module.exports = { Sidecar, redact, RotatingLog, available };
