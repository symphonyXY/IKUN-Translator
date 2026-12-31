// 在含中文和空格的新目录中实跑打包后的安装版载荷；PATH 只留 Windows，网络仅允许环回。
import fs from'node:fs/promises';import path from'node:path';import os from'node:os';import net from'node:net';import assert from'node:assert/strict';import{spawn,execFileSync}from'node:child_process';import{setTimeout as delay}from'node:timers/promises';
import{root,hash,walk,removeOwned}from'./release-utils.mjs';import{inspect,until,consoleWindows}from'./release-inspector.mjs';
const version=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8')).version;
const output=path.join(root,'artifacts',version,'release');await fs.mkdir(output,{recursive:true});
const qaRoot=await fs.mkdtemp(path.join(os.tmpdir(),'IKUN 发布终验 with spaces ')),appDir=path.join(qaRoot,'安装 程序'),localRoot=path.join(qaRoot,'Local'),roamingRoot=path.join(qaRoot,'Roaming'),data=path.join(localRoot,'IKUN Translator'),prefs=path.join(roamingRoot,'IKUN Translator');
const report={version,startedAt:new Date().toISOString(),qaRoot,checks:[],runs:[],limitations:['本机 Windows 11 隔离环境，并非全新 Windows 虚拟机。','100%/150% 使用 Electron force-device-scale-factor，未更改整机显示设置。']};
const check=(name,detail)=>{report.checks.push({name,detail,passed:true});console.log('PASS',name);};
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port;await new Promise(r=>s.close(r));return port;}
function processes(){return JSON.parse(execFileSync('powershell.exe',['-NoProfile','-Command',"[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); Get-CimInstance Win32_Process | Where-Object { $_.Name -in @('IKUN Translator.exe','python.exe','conhost.exe') } | Select-Object ProcessId,ParentProcessId,Name,ExecutablePath | ConvertTo-Json -Compress"],{windowsHide:true,encoding:'utf8'})||'[]');}
let child,client;let passed=false;
try{
 const unpacked=path.join(root,'release/win-unpacked');
 await fs.cp(unpacked,appDir,{recursive:true});
 const initial=await walk(appDir);assert.ok(!initial.some(f=>/(?:^|[\\/])(?:__pycache__|pip-cache|artifacts)(?:[\\/])/.test(path.relative(appDir,f))));
 assert.equal(await fs.access(path.join(appDir,'portable.flag')).then(()=>true,()=>false),false);
 check('打包载荷复制完成，无开发脚本/缓存与 portable 残留',{files:initial.length});
 const before=new Map();for(const f of initial)before.set(f,await hash(f));
 await fs.mkdir(prefs,{recursive:true});await fs.mkdir(data,{recursive:true});const servicePort=await freePort();
 await fs.writeFile(path.join(prefs,'settings.json'),JSON.stringify({port:servicePort,dataDir:data,notifications:false,closeBehavior:'exit'}));
 const system=process.env.SystemRoot||'C:\\Windows',env={...process.env};for(const key of Object.keys(env))if(/^(path|python.*|electron_run_as_node)$/i.test(key))delete env[key];
 env.PATH=[path.join(system,'System32'),system,path.join(system,'System32/Wbem'),path.join(system,'System32/WindowsPowerShell/v1.0')].join(';');env.LOCALAPPDATA=localRoot;env.APPDATA=roamingRoot;env.IKUN_BLOCK_EXTERNAL='1';env.HTTP_PROXY='http://127.0.0.1:9';env.HTTPS_PROXY='http://127.0.0.1:9';env.NO_PROXY='127.0.0.1,localhost,::1';
 check('隔离 PATH 不含 Python/Node，Python 外网连接由审计钩子阻断',env.PATH);
 for(const scale of [1,1.5]){
  const inspector=await freePort(),baseline=processes(),baselineIds=new Set([baseline].flat().map(p=>p.ProcessId));
  child=spawn(path.join(appDir,'IKUN Translator.exe'),[`--inspect=127.0.0.1:${inspector}`,`--force-device-scale-factor=${scale}`,'--proxy-server=127.0.0.1:9','--proxy-bypass-list=<-loopback>'],{cwd:appDir,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
  const exit=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));let logs='';child.stderr.on('data',x=>{logs+=x;});child.stdout.on('data',x=>{logs+=x;});
  client=await inspect(inspector);assert.equal(await client.evaluate('qaElectron.app.getVersion()'),version);await until(()=>client.evaluate(`!!(${client.main})`),'主窗口创建');await client.evaluate(`${client.main}.webContents.setBackgroundThrottling(false); ${client.main}.show(); ${client.main}.focus(); true`);await until(()=>client.renderer('!!window.desktop'),'主界面 IPC');
  const nativeHandle=await client.evaluate(`${client.main}.getNativeWindowHandle().readBigUInt64LE().toString()`);
  const identity=JSON.parse(execFileSync(path.join(root,'resources/python-runtime/python.exe'),['-I','-B',path.join(root,'scripts/windows-icon-probe.py'),nativeHandle,path.join(appDir,'resources/icons/app.ico')],{windowsHide:true,encoding:'utf8'}));
  assert.equal(identity.appId,'IKUN.Translator');assert.equal(identity.iconResource,path.join(appDir,'resources/icons/app.ico')+',0');
  assert.equal(identity.relaunchCommand,'"'+path.join(appDir,'IKUN Translator.exe')+'"');assert.ok(identity.smallIcon&&identity.largeIcon);
  assert.equal(identity.smallIconPixels.matchesBrandIcon,true);assert.equal(identity.largeIconPixels.matchesBrandIcon,true);
  check(`${scale*100}% Windows 原生任务栏属性与窗口图标句柄`,identity);
  await client.evaluate("qaElectron.session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(details,callback)=>callback({cancel:true})); true");
  const engine=await until(async()=>{const state=await client.renderer('window.desktop.getEngine()');return state.status==='running'&&state;},'离线引擎启动');
  const health=await (await fetch(`http://127.0.0.1:${servicePort}/health`)).json();assert.equal(health.pid,engine.pid);assert.equal(health.status,'ok');assert.equal(health.omniPaper,true);
  assert.equal(await client.evaluate("qaElectron.app.getPath('userData')"),path.join(data,'runtime-shell'));
  assert.equal(await fs.realpath(health.outputDir),await fs.realpath(path.join(data,'translated')));
  const runResult={scale,engine,health,screenshots:[]};report.runs.push(runResult);
  const observed=[processes()].flat().filter(p=>!baselineIds.has(p.ProcessId));runResult.processes=observed;runResult.consoleWindows=consoleWindows(path.join(appDir,'resources/python-runtime/python.exe'),observed.filter(p=>p.Name==='conhost.exe'&&[child.pid,engine.pid].includes(p.ParentProcessId)).map(p=>p.ProcessId));assert.ok(runResult.consoleWindows.every(w=>!w.visible),'出现可见控制台窗口');
  check(`${scale*100}% 真 EXE /health、隔离用户数据目录和无可见控制台窗口`,{pid:child.pid,backend:engine.pid});
  for(const theme of ['light','dark']){
   await client.renderer(`window.desktop.updateSettings({theme:${JSON.stringify(theme)},motion:'off',notifications:false})`);await delay(350);
   const accent=await client.renderer("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase()");
   assert.equal(accent,theme==='light'?'#1d1d1f':'#e5e5ea','钛金石墨配色被其他样式覆盖');
   const dpr=await client.renderer('window.devicePixelRatio');assert.ok(Math.abs(dpr-scale)<0.02);
   assert.equal(await client.renderer('document.fonts.load(\'14px "IKUN Offline Sans"\').then(v=>v.length>0)'),true);
   for(const page of ['概览','设置','环境配置']){
    await client.renderer(`Array.from(document.querySelectorAll('.nav button')).find(b=>b.textContent.trim()===${JSON.stringify(page)})?.click()`);await until(()=>client.renderer(`document.querySelector('h1')?.textContent.trim()===${JSON.stringify(page)}`),'目标页面 '+page);await client.evaluate(`${client.main}.show(); ${client.main}.focus(); true`);await client.renderer('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    assert.ok(await client.renderer('document.documentElement.scrollWidth<=innerWidth+1 && document.querySelector("main").scrollWidth<=document.querySelector("main").clientWidth+1'),page+'横向裁切');
    if(page==='环境配置'){
     await client.renderer("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='一键全面体检')?.click()");
     const diag=await client.renderer('window.desktop.runDiagnostics()');runResult.diagnostics=diag.checks;
     for(const id of ['python','assets','health','port','data'])assert.equal(diag.checks.find(x=>x.id===id).status,'green',JSON.stringify(diag.checks));await until(()=>client.renderer("document.querySelector('.diagnostic-checks')?.getAttribute('aria-busy')==='false'"),'自检结果已绘制');
    }
    await client.renderer('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');const name=`${scale*100}-${theme}-${page}.png`,file=path.join(output,name);
    await client.evaluate(`${client.main}.webContents.capturePage().then(image=>qaFs.writeFileSync(${JSON.stringify(file)},image.toPNG()))`);runResult.screenshots.push(name);
   }
   await client.renderer('window.desktop.preview()');await delay(700);
   const pill="qaElectron.BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('window=pill'))";
   const bounds=await client.evaluate(`${pill}.getBounds()`);assert.ok(Math.abs(bounds.width-292)<=1&&Math.abs(bounds.height-56)<=1);
   const name=`${scale*100}-${theme}-pill.png`;await client.evaluate(`${pill}.webContents.capturePage().then(image=>qaFs.writeFileSync(${JSON.stringify(path.join(output,name))},image.toPNG()))`);runResult.screenshots.push(name);
   await delay(6000);
   check(`${scale*100}% ${theme} 三页面、中文后备字体、胶囊尺寸通过`,{dpr,bounds});
  }
  await client.renderer("window.desktop.updateSettings({closeBehavior:'exit'})");
  // 通过真实关闭按钮 IPC 退出，释放调试连接以免 inspector 阻止进程结束。
  await client.evaluate(`setTimeout(()=>${client.main}.close(),200); true`);client.close();client=null;
  const result=await Promise.race([exit,delay(20000).then(()=>{throw Error('退出超时');})]);assert.equal(result.code,0);await delay(1000);
  assert.throws(()=>process.kill(engine.pid,0));const leftovers=[processes()].flat().filter(p=>p.ExecutablePath?.startsWith(appDir));assert.deepEqual(leftovers,[]);
  await assert.rejects(fetch(`http://127.0.0.1:${servicePort}/health`,{signal:AbortSignal.timeout(1000)}));
  runResult.exit=result;check(`${scale*100}% 关闭后零本次应用/Python残留且端口释放`);await fs.writeFile(path.join(output,`launch-${scale}.log`),logs);child=null;
 }
 for(const [file,digest]of before)assert.equal(await hash(file),digest,'运行时改写程序文件：'+file);
 const added=(await walk(appDir)).filter(f=>!before.has(f));assert.deepEqual(added,[]);
 check('运行前后程序目录逐文件 SHA-256 一致且零新增文件',{immutableFiles:before.size});
 passed=true;report.passed=true;
}catch(error){report.passed=false;report.error=error.stack;console.error(error);process.exitCode=1;}
finally{
 client?.close();if(child?.pid){try{execFileSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});}catch{}}
 report.finishedAt=new Date().toISOString();await fs.writeFile(path.join(output,'verification.json'),JSON.stringify(report,null,2)+'\n');
 if(passed)await removeOwned(qaRoot,os.tmpdir(),'IKUN 发布终验 with spaces ');else console.log('失败现场保留：'+qaRoot);
}
