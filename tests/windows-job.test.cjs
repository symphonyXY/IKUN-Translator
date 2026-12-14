const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const python = path.join(root, 'resources', 'python-runtime', 'python.exe');
const delay = ms => new Promise(r => setTimeout(r, ms));
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

for (const victim of ['supervisor', 'job-owner']) test(`Windows job cleans grandchildren after forced ${victim} exit`, { skip: process.platform !== 'win32' || !fs.existsSync(python), timeout: 20000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikun-job-test-'));
  const report = path.join(dir, 'pids.json');
  const code = `import sys,os,json,time,subprocess\nsys.path.insert(0,sys.argv[1])\nfrom desktop_runtime import own_process_tree\njob=own_process_tree(int(sys.argv[2]))\np=subprocess.Popen([sys.executable,'-c','import subprocess,sys,time; subprocess.Popen([sys.executable,"-c","import time; time.sleep(120)"],creationflags=0x08000000);time.sleep(120)'],creationflags=0x08000000)\ntime.sleep(1)\nimport psutil\nwith open(sys.argv[3]+'.tmp','w') as f:\n f.write(json.dumps([os.getpid()]+[c.pid for c in psutil.Process().children(recursive=True)]))\nos.replace(sys.argv[3]+'.tmp',sys.argv[3])\ntime.sleep(120)`;
  const supervisorCode = `const {spawn}=require('child_process');const child=spawn(${JSON.stringify(python)},['-I','-B','-c',${JSON.stringify(code)},${JSON.stringify(path.join(root,'resources','backend'))},String(process.pid),${JSON.stringify(report)}],{windowsHide:true,stdio:'ignore'});setInterval(()=>{},1000);`;
  const supervisor = spawn(process.execPath, ['-e', supervisorCode], { windowsHide: true, stdio: 'ignore' });
  let pids = [];
  try {
    for (let i=0;i<100&&!fs.existsSync(report);i++) await delay(100);
    assert.ok(fs.existsSync(report), 'Job helper failed');
    pids = JSON.parse(fs.readFileSync(report));
    assert.ok(pids.length >= 3, 'Expected job owner, child and grandchild (Windows may add helper processes)');
    process.kill(victim === 'supervisor' ? supervisor.pid : pids[0]);
    for (let i=0;i<50&&pids.some(alive);i++) await delay(100);
    assert.ok(pids.every(pid => !alive(pid)), `Residual process: ${pids.filter(alive)}`);
  } finally {
    if (alive(supervisor.pid)) spawnSync('taskkill.exe', ['/PID', String(supervisor.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    for (const pid of pids) if (alive(pid)) spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    assert.equal(path.dirname(dir), os.tmpdir());
    assert.ok(path.basename(dir).startsWith('ikun-job-test-'));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
