import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Sidecar } = require('../electron/sidecar.cjs');
const { TaskHub } = require('../electron/task-hub.cjs');
const root = path.resolve(import.meta.dirname, '..');
const dataDir = path.join(process.env.LOCALAPPDATA, 'IKUN Translator', 'verification');
const resources = process.argv.includes('--packaged') ? path.join(root, 'release/win-unpacked/resources') : path.join(root, 'resources');
fs.mkdirSync(dataDir, { recursive: true });
const service = new Sidecar({ resources, dataDir });
const hub = new TaskHub(service);
const progressSamples=[];const completedTasks=[];
hub.on('changed',state=>{for(const task of state.tasks)if(!task.finished)progressSamples.push({id:task.taskId,progress:task.progress,message:task.message});});
hub.on('terminal',task=>completedTasks.push(task));
const report = { startedAt: new Date().toISOString(), checks: [] };
const check = (name, detail) => { report.checks.push({ name, passed: true, detail }); console.log(`PASS ${name}`, detail || ''); };
const wait = ms => new Promise(r => setTimeout(r, ms));
function inventory(dir) {
  return Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => { const p = path.join(e.parentPath, e.name); const s = fs.statSync(p); return [p, [s.size, s.mtimeMs]]; }));
}
const before = inventory(resources);
process.env.IKUN_BLOCK_EXTERNAL = '1';
let mock;
try {
  await service.setPort(18890);
  const start = await service.start();
  assert.equal(start.status, 'running', start.message);
  check('sidecar starts', start);
  const base = `http://127.0.0.1:${start.port}`;
  for (const route of ['/health', '/api/tasks', '/api/history', '/api/config', '/translatedInfo']) {
    const r = await fetch(base + route); assert.equal(r.status, 200);
    const payload = await r.json();
    if (route === '/health') {
      assert.equal(payload.omniPaper, true, 'OmniPaper should be attached on loopback');
      assert.equal(payload.omniPaperStatus, 'ready', 'OmniPaper status should be ready');
    }
    check(route, payload);
  }
  const paperRes = await fetch(base + '/paper');
  assert.equal(paperRes.status, 200);
  const paperHtml = await paperRes.text();
  assert.match(paperHtml, /OmniPaper/i);
  check('/paper workbench', { bytes: paperHtml.length });
  const sseAbort = new AbortController();
  const sse = await fetch(base + '/events', { signal: sseAbort.signal });
  assert.match(sse.headers.get('content-type'), /text\/event-stream/);
  await sse.body.getReader().read(); sseAbort.abort(); check('/events stream');
  for (const route of ['/translate', '/crop', '/crop-compare', '/compare', '/api/task/cancel']) {
    const r = await fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.notEqual(r.status, 404); assert.ok(r.status >= 400); check(`${route} validation`, r.status);
  }
  const fixture = path.join(dataDir, 'fixture.pdf');
  const py = spawnSync(path.join(resources, 'python-runtime', 'python.exe'), ['-I', '-B', '-c', 'import pymupdf,sys; d=pymupdf.open(); p=d.new_page(); p.insert_textbox((60,60,530,500), "A scientific document for offline integration testing.\\nThis experiment verifies that the bundled model identifies paragraphs and uses local Chinese fonts.\\nThe translator receives text through a local test endpoint.\\nResults are generated as a translated PDF and a bilingual PDF.", fontsize=14); d.save(sys.argv[1])', fixture], { windowsHide: true, encoding: 'utf8' });
  assert.equal(py.status, 0, py.stderr);
  const fileContent = fs.readFileSync(fixture).toString('base64');
  const post = async (route, body) => {
    const response = await fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) });
    const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data;
  };
  const crop = await post('/crop', { engine: 'pdf2zh_next', fileName: 'fixture.pdf', fileContent });
  assert.equal(crop.status, 'success', JSON.stringify(crop)); check('real PDF crop', crop);
  const download = await fetch(base + '/translatedFile/' + encodeURIComponent(crop.fileList[0]));
  assert.equal(download.status, 200); assert.equal(Buffer.from(await download.arrayBuffer()).subarray(0, 4).toString(), '%PDF'); check('download PDF');
  let requests = 0;
  let holdResponses = false;
  mock = http.createServer(async (req, res) => {
    let text = ''; for await (const chunk of req) text += chunk;
    requests++;
    if (holdResponses) return;
    const body = JSON.parse(text || '{}');
    const prompt = JSON.stringify(body.messages || []);
    const content = /glossary|terminolog/i.test(prompt) ? '{"terms":[]}' : '这是用于离线集成测试的科学文档。实验验证内置模型可以识别段落，并使用本地中文字体生成译文和双语文件。';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: 'local-test', object: 'chat.completion', created: Math.floor(Date.now()/1000), model: 'local-test', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 20, total_tokens: 40 } }));
  });
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  const translated = await post('/translate', { engine: 'pdf2zh_next', next_service: 'openai', fileName: 'fixture.pdf', fileContent, sourceLang: 'en', targetLang: 'zh-CN', noWatermark: true, disableGlossary: true, ignoreCache: true, qps: 1, poolSize: 1, llm_api: { apiKey: 'sk-IKUN-TEST-SECRET', apiUrl: `http://127.0.0.1:${mock.address().port}/v1`, model: 'local-test', extraData: {} } });
  assert.equal(translated.status, 'success', JSON.stringify(translated));
  assert.ok(requests > 0, 'No translator calls'); check('real engine with local mock translator (not translation quality)', { requests, ...translated });
  for(let i=0;i<50&&!completedTasks.some(t=>t.status==='success');i++)await wait(100);
  assert.ok(progressSamples.some(t=>t.progress>0&&t.progress<100),'No real in-flight SSE progress');
  assert.ok(completedTasks.some(t=>t.status==='success'),'No completion transition');
  check('central task hub delivers real SSE stages and completion', {samples:progressSamples.slice(-8),completed:completedTasks.filter(t=>t.status==='success').length});
  for (const route of ['/compare', '/crop-compare']) {
    const dual = translated.fileList.find(f => f.includes('dual'));
    const result = await post(route, { engine: 'pdf2zh_next', fileName: dual, fileContent: fs.readFileSync(path.join(dataDir, 'translated', dual)).toString('base64') });
    assert.equal(result.status, 'success', JSON.stringify(result)); check(route + ' real PDF', result);
  }
  holdResponses = true;
  const countBeforeCancel = requests;
  const pending = await post('/translate', { asyncJob:true, engine:'pdf2zh_next',next_service:'openai',fileName:'cancel-probe.pdf',fileContent,disableGlossary:true,ignoreCache:true,qps:1,poolSize:1,llm_api:{apiKey:'sk-IKUN-TEST-SECRET',apiUrl:`http://127.0.0.1:${mock.address().port}/v1`,model:'local-test'} });
  assert.equal(pending.status,'accepted');
  for(let i=0;i<300&&requests===countBeforeCancel;i++) await wait(100);
  assert.ok(requests>countBeforeCancel,'Engine did not reach translator');
  const descendants=spawnSync(path.join(resources,'python-runtime','python.exe'),['-I','-B','-c','import psutil,sys,json;print(json.dumps([p.pid for p in psutil.Process(int(sys.argv[1])).children(recursive=True) if p.name().lower() == "python.exe"]))',String(service.snapshot().pid)],{windowsHide:true,encoding:'utf8'});
  const pids=JSON.parse(descendants.stdout);assert.ok(pids.length>0);
  for(let i=0;i<50&&!hub.state.tasks.some(t=>t.taskId===pending.taskId);i++)await wait(100);
  const cancelled=await hub.cancel(pending.taskId);assert.ok(cancelled.tasks.some(t=>t.taskId===pending.taskId&&t.status==='cancelled'));
  await wait(500);
  for(const pid of pids) assert.throws(()=>process.kill(pid,0),`Residual cancelled worker ${pid}`);
  const history=await (await fetch(base+'/api/history')).json();
  assert.ok(history.history.some(item=>item.taskId===pending.taskId&&item.status==='cancelled'));check('cancel real engine task and worker tree',{pids});
  holdResponses=false;
  const blocked = net.createServer(); await new Promise(r => blocked.listen(18891, '127.0.0.1', r));
  await assert.rejects(service.setPort(18891), /占用/); assert.equal(service.snapshot().status, 'running'); blocked.close(); check('occupied port preserves running engine');
  const oldPid = service.snapshot().pid;
  await service.restart(); assert.equal(service.snapshot().status, 'running'); assert.notEqual(service.snapshot().pid, oldPid); check('restart', service.snapshot());
  await service.setPort(18892); assert.equal(service.snapshot().status, 'running'); assert.equal(service.snapshot().port, 18892); check('switch port');
  await service.stop();
  await assert.rejects(fetch('http://127.0.0.1:18892/health', { signal: AbortSignal.timeout(1000) })); check('stop releases port');
  assert.deepEqual(inventory(resources), before); check('resources unchanged after runtime');
  const log = fs.readFileSync(path.join(dataDir, 'logs', 'backend.log'), 'utf8');
  assert.ok(!log.includes('sk-IKUN-TEST-SECRET')); check('secret redaction');
} finally {
  hub.close();
  await service.stop();
  mock?.closeAllConnections(); mock?.close();
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version;
  const output = path.join(root, 'artifacts', version, 'backend');
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'verification.json'), JSON.stringify(report, null, 2));
}
