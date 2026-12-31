const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const http=require('node:http');const {EventEmitter}=require('node:events');
const {Settings}=require('../electron/settings.cjs');const {SSEParser,safeTask,TaskHub}=require('../electron/task-hub.cjs');const {clearScratch}=require('../electron/cache.cjs');const {visiblePosition}=require('../electron/pill.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));async function until(check){for(let i=0;i<150;i++){if(check())return;await wait(20);}assert.ok(check(),'Timed out');}
test('atomic preferences survive reload, reject malformed patches and preserve old value on replacement failure',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'ikun-settings-'));const settings=new Settings(directory);
 settings.update({theme:'dark',miniPill:false,pillPosition:{x:-1600,y:400}});assert.equal(new Settings(directory).snapshot().theme,'dark');
 assert.throws(()=>settings.update({notifications:'yes'}));assert.throws(()=>settings.update({unknown:true}));
 fs.mkdirSync(settings.file+'.tmp');assert.throws(()=>settings.update({theme:'light'}));assert.equal(new Settings(directory).snapshot().theme,'dark');
});
test('SSE parses chunk boundaries, comments, CRLF and multiline; task payload excludes config and paths',()=>{
 const data=[];const parser=new SSEParser(value=>data.push(value));
 for(const chunk of [': heartbeat\r\n\r\ndata: {"type":\r','\ndata: "tasks", "data":[]}\r\n','\r\n'])parser.push(chunk);
 assert.equal(data[0].type,'tasks');assert.equal(data.length,1);
 const task=safeTask({taskId:'1',fileName:'文献',status:'完成',fileList:['a.pdf'],config:{apiKey:'hidden'},message:'sk-secret https://secret/credential',outputDir:'C:/secret'});
 assert.equal(task.progress,100);assert.equal(task.hasOutput,true);assert.ok(!JSON.stringify(task).includes('sk-secret'));assert.ok(!('config'in task));assert.ok(!('outputDir'in task));
});
test('saved capsule positions remain fully visible across removed monitors and negative coordinates',()=>{
 const displays=[{workArea:{x:-1920,y:0,width:1920,height:1040}},{workArea:{x:0,y:0,width:1920,height:1040}}];
 assert.deepEqual(visiblePosition({x:-1800,y:800},displays,displays[1]),{x:-1800,y:800});
 assert.deepEqual(visiblePosition({x:1900,y:1020},displays,displays[1]),{x:1612,y:968});
 assert.deepEqual(visiblePosition({x:-1800,y:800},[displays[1]]),{x:1612,y:968});
});
test('scratch cleanup is bounded and retains translated PDFs, history, OmniPaper cache, TeX cache and offline assets',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'ikun-cache-'));for(const dir of ['tmp/nested','translated/omni-paper','omni-paper','cache/omni-texmf','cache/omni-win-profile','cache/omni-arxiv','home/.cache/babeldoc'])fs.mkdirSync(path.join(root,dir),{recursive:true});
 fs.writeFileSync(path.join(root,'tmp/nested/scratch'),'12345');fs.writeFileSync(path.join(root,'translated/translated.pdf'),'keep');fs.writeFileSync(path.join(root,'translated/omni-paper/paper.pdf'),'keep');fs.writeFileSync(path.join(root,'omni-paper/translations.sqlite3'),'keep');fs.writeFileSync(path.join(root,'cache/omni-texmf/pkg.sty'),'keep');fs.writeFileSync(path.join(root,'cache/omni-win-profile/font.cache'),'keep');fs.writeFileSync(path.join(root,'cache/omni-arxiv/2601.00001.src'),'keep');fs.writeFileSync(path.join(root,'desktop-activity.json'),'keep');
 assert.deepEqual(await clearScratch(root),{bytes:5,files:1});assert.ok(fs.existsSync(path.join(root,'translated/translated.pdf')));assert.ok(fs.existsSync(path.join(root,'translated/omni-paper/paper.pdf')));assert.ok(fs.existsSync(path.join(root,'omni-paper/translations.sqlite3')));assert.ok(fs.existsSync(path.join(root,'cache/omni-texmf/pkg.sty')));assert.ok(fs.existsSync(path.join(root,'cache/omni-win-profile/font.cache')));assert.ok(fs.existsSync(path.join(root,'cache/omni-arxiv/2601.00001.src')));assert.ok(fs.existsSync(path.join(root,'desktop-activity.json')));
 const outside=fs.mkdtempSync(path.join(os.tmpdir(),'ikun-protected-'));fs.writeFileSync(path.join(outside,'keep'),'keep');fs.symlinkSync(outside,path.join(root,'tmp/link'),'junction');
 await assert.rejects(clearScratch(root),/链接/);assert.equal(fs.readFileSync(path.join(outside,'keep'),'utf8'),'keep');
});
test('task hub merges real routes, reconnects SSE, emits one terminal transition and cancels through POST',async()=>{
 let tasks=[{taskId:'old',fileName:'historical.pdf',status:'success',finished:true,fileList:['old.pdf']}],streams=new Set(),connections=0,cancelled=0;let history=[...tasks];
 const server=http.createServer((req,res)=>{
  if(req.url==='/events'){connections++;res.writeHead(200,{'Content-Type':'text/event-stream'});streams.add(res);res.write('data: '+JSON.stringify({type:'tasks',data:tasks})+'\n\n');req.on('close',()=>streams.delete(res));return;}
  if(req.url==='/api/task/cancel'){cancelled++;tasks=tasks.map(t=>({...t,finished:true,status:'cancelled'}));res.end('{}');return;}
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url==='/api/tasks'?{tasks}:req.url==='/api/history'?{history}:{contact:null,tasks}));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const sidecar=new EventEmitter();const state={status:'running',pid:123,port:server.address().port};sidecar.snapshot=()=>state;sidecar.health=async()=>({});
 const hub=new TaskHub(sidecar,{retryBase:30,retryMax:120});const terminal=[];hub.on('terminal',task=>terminal.push(task));
 const push=()=>{for(const stream of streams)stream.write('data: '+JSON.stringify({type:'tasks',data:tasks})+'\n\n');};
 try{
  await until(()=>hub.initialized&&hub.state.connection==='connected');assert.equal(terminal.length,0);
  tasks=[{taskId:'live',fileName:'live.pdf',progress:12,status:'running'}];push();await until(()=>hub.state.tasks.some(t=>t.taskId==='live'));
  tasks=[{...tasks[0],progress:70}];push();await until(()=>hub.state.tasks.find(t=>t.taskId==='live').progress===70);
  for(const stream of streams)stream.end();await until(()=>connections>=2&&hub.state.connection==='connected');
  tasks=[{...tasks[0],finished:true,status:'完成',fileList:['translated.pdf']}];history=[...history,...tasks];push();await until(()=>terminal.length===1);push();await wait(50);assert.equal(terminal.length,1);
  tasks=[{taskId:'cancel-me',fileName:'cancel.pdf',status:'running'}];push();await until(()=>hub.state.tasks.some(t=>t.taskId==='cancel-me'));
  await hub.cancel('cancel-me');assert.equal(cancelled,1);assert.equal(hub.state.tasks.find(t=>t.taskId==='cancel-me').status,'cancelled');
  tasks=[{taskId:'fast',fileName:'fast.pdf',finished:true,status:'success'}];push();await until(()=>terminal.some(t=>t.taskId==='fast'));push();await wait(30);assert.equal(terminal.filter(t=>t.taskId==='fast').length,1);
  sidecar.emit('status',{status:'stopped',message:'stopped'});sidecar.emit('status',state);await until(()=>hub.state.connection==='connected'&&hub.initialized);
  assert.equal(hub.state.unavailable,'');
 }finally{hub.close();for(const stream of streams)stream.destroy();await new Promise(r=>server.close(r));}
});
