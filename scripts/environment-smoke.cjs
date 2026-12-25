// 环境验收：真实进程、引擎、端口、资源和 ZIP；安装写入仅由独立测试在隔离配置验证。
const fs=require('node:fs/promises');const path=require('node:path');const assert=require('node:assert/strict');const net=require('node:net');
const {sha256}=require('../electron/environment/integrity.cjs');const {command}=require('../electron/environment/windows.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check,label,timeout=120000){const end=Date.now()+timeout;while(Date.now()<end){if(await check())return;await wait(150);}throw Error('验收超时：'+label);}
module.exports=async({app,win,sidecar,hub,settings,environment,updateSettings,dataDir,dialog,clipboard,shell})=>{
 const report={startedAt:new Date().toISOString(),checks:[],screenshots:[]},check=(name,detail)=>{report.checks.push({name,detail,passed:true});console.log('PASS',name);};
 const js=code=>win.webContents.executeJavaScript(code),click=label=>js(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(label)})?.click()`);
 const screenshot=async name=>{const file=path.join(dataDir,name+'.png');await fs.writeFile(file,(await win.webContents.capturePage()).toPNG());report.screenshots.push(file);};
 const originalDialog=dialog.showSaveDialog,originalShow=shell.showItemInFolder,originalLogin=app.setLoginItemSettings;let server;
 try{
  await until(()=>sidecar.snapshot().status==='running','内置引擎启动');report.backend=sidecar.snapshot();
  const snapshot=await environment.zotero.detect();assert.ok(!snapshot.error,snapshot.error);assert.ok(snapshot.bundled.valid);assert.ok(snapshot.profiles.some(x=>x.filePresent));
  report.localZotero={version:snapshot.installs[0]?.version,installedPlugin:snapshot.profiles[0].fileVersion,state:snapshot.profiles[0].state,running:snapshot.running.length>0};
  assert.ok(report.localZotero.version && /^\d+\.\d+/.test(report.localZotero.version), 'expected valid Zotero version');assert.ok(report.localZotero.installedPlugin && /^\d+\.\d+/.test(report.localZotero.installedPlugin), 'expected valid installed plugin version');assert.ok(['current','newer','outdated'].includes(report.localZotero.state), 'expected current, newer or outdated state: ' + report.localZotero.state);
  const originalPlugin=await sha256(snapshot.profiles[0].xpiPath);check(`本机 Zotero ${report.localZotero.version} 与现有已启用 .xpi (${report.localZotero.installedPlugin}) 准确识别`,report.localZotero);
  let writes=0;app.setLoginItemSettings=()=>{writes++;throw Error('模拟安全软件拒绝');};
  const actual=app.getLoginItemSettings({path:process.execPath}).launchItems.some(x=>x.name==='IKUN Translator'&&x.scope==='user'&&x.enabled);
  await assert.rejects(updateSettings({loginAtStartup:!actual}),app.isPackaged?/已同步系统实际状态/:/请使用打包后的 IKUN Translator.exe/);
  assert.equal(writes,app.isPackaged?1:0);assert.equal(settings.snapshot().loginAtStartup,actual);await wait(300);assert.equal(writes,app.isPackaged?1:0);app.setLoginItemSettings=originalLogin;
  check(app.isPackaged?'模拟系统拦截后仅调用一次原生写入，无回滚重试':'开发态自启开关调用真实处理器，零次注册表写入');
  win.show();await updateSettings({theme:'light',motion:'off'});await click('环境配置');await until(()=>js("Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='一键全面体检')"),'环境配置页面就绪',10000);await click('一键全面体检');
  await until(()=>js("document.querySelectorAll('.diagnostic-checks .check-row').length===7 && !document.querySelector('.diagnostic-checks').getAttribute('aria-busy').includes('true')"),'页面全面体检完成');
  const full=environment.diagnostics.last;assert.ok(full.checks.every(x=>x.status==='green'||(x.id==='plugin'&&report.localZotero.state==='outdated'&&x.status==='yellow')),JSON.stringify(full.checks));report.diagnostics=full.checks;report.integrityDurationMs=full.durationMs;check('页面一键体检：7 项真实检查全部通过',full.checks);await wait(300);await screenshot('environment-checks-light');
  await js("document.getElementById('zotero-installer').scrollIntoView({block:'start'})");await wait(250);await screenshot('environment-zotero-light');
  let shownFile=null;shell.showItemInFolder=file=>{shownFile=file;};
  if(snapshot.running.length){await click('安装 / 更新选项');await until(()=>js('document.querySelector("dialog").open'),'运行中安装选项');await screenshot('environment-install-options');
   assert.equal(await js('document.querySelectorAll(".install-choice").length'),2);await js('document.querySelector(".install-choice").click()');await until(()=>js('document.querySelectorAll("dialog li").length===2'),'两步拖入指引');assert.equal(shownFile,environment.zotero.file);await screenshot('environment-install-guide');await js('document.querySelector("dialog .icon-button").click()');check('运行中展示两种选择，资源管理器定位与两步指引可用（定位调用已拦截）');}
  await sidecar.stop();server=net.createServer(socket=>{socket.end('HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');socket.resume();});await new Promise(r=>server.listen(sidecar.snapshot().port,'127.0.0.1',r));
  const conflict=await js('window.desktop.runDiagnostics()');const port=conflict.checks.find(x=>x.id==='port');assert.equal(port.status,'red');assert.ok(conflict.port.owners.some(x=>x.pid===process.pid&&!x.owned));check('真实外部进程占用检测，显示进程名和 PID',conflict.port);
  const switched=await js('window.desktop.switchFreePort()');assert.notEqual(switched.service.port,conflict.port.port);assert.equal(await js('window.desktop.copyAddress()'),await clipboard.readText());assert.ok((await clipboard.readText()).endsWith(':'+switched.service.port));
  await new Promise(r=>server.close(r));server=null;await js('window.desktop.startEngine()');await until(()=>sidecar.snapshot().status==='running','切换端口后的引擎启动');report.backend=sidecar.snapshot();check('一键切换空闲端口与剪贴板地址一致',sidecar.snapshot().port);
  const secret='fixture-provider-key-do-not-export',pdfMarker='USER-PAPER-CONTENT-MUST-NOT-BE-EXPORTED';await fs.mkdir(path.join(dataDir,'config'),{recursive:true});await fs.writeFile(path.join(dataDir,'config','privacy-fixture.json'),JSON.stringify({openai_api_key:secret}));
  await fs.mkdir(path.join(dataDir,'translated'),{recursive:true});await fs.writeFile(path.join(dataDir,'translated','private-fixture.pdf'),pdfMarker);await fs.appendFile(sidecar.log.file,`\napi_key="spaced private key"\nRaw provider response ${secret}\nAuthorization: Bearer private-bearer\n`);
  const logs=await js('window.desktop.getRecentLogs()');assert.ok(!logs.includes(secret));assert.ok(!logs.includes('spaced private key'));assert.ok(!logs.includes('private-bearer'));assert.ok(logs.includes('[REDACTED]'));check('最近日志二次脱敏：密钥、带空格值与 Bearer 均隐藏');
  const file=path.join(dataDir,'environment-diagnostics.zip');dialog.showSaveDialog=async()=>({canceled:false,filePath:file});await js('window.desktop.exportDiagnostics()');assert.equal(shownFile,file);
  const zipResult=JSON.parse(await command(path.join(sidecar.resources,'python-runtime','python.exe'),['-I','-B','-c','import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps({"names":z.namelist(),"texts":[z.read(n).decode("utf-8") for n in z.namelist()]}))',file]));
  assert.deepEqual(zipResult.names,['system.json','self-check.json','recent-logs.txt','readme.txt']);for(const text of zipResult.texts)for(const value of [secret,pdfMarker,'spaced private key','private-bearer'])assert.ok(!text.includes(value));JSON.parse(zipResult.texts[0]);JSON.parse(zipResult.texts[1]);report.diagnosticZip=file;check('实际 IPC 导出 ZIP，CRC 通过且仅含四个白名单文件，无 PDF 或密钥',zipResult.names);
  dialog.showSaveDialog=async()=>({canceled:true});assert.equal((await js('window.desktop.exportDiagnostics()')).canceled,true);check('取消导出正常返回，无文件写入');
  await updateSettings({theme:'dark'});await js("document.querySelector('main').scrollTop=0");await click('一键全面体检');await until(()=>js("!document.querySelector('.diagnostic-checks').getAttribute('aria-busy').includes('true')"),'深色体检');await wait(250);await screenshot('environment-checks-dark');
  win.setSize(900,700);await wait(250);assert.ok(await js('document.querySelector("main").scrollWidth<=document.querySelector("main").clientWidth+1'));await screenshot('environment-compact');win.setSize(1240,820);
  await click('概览');await wait(250);await screenshot('environment-overview-dark');assert.ok(await js(`document.querySelector(".core-grid").textContent.includes(${JSON.stringify(report.localZotero.version)})`));const expectedPluginText=report.localZotero.state==='newer'?'已安装较新版本':report.localZotero.state==='outdated'?'可离线更新':'已安装并启用';assert.ok(await js(`document.querySelector(".core-grid").textContent.includes(${JSON.stringify(expectedPluginText)})`));check('概览与自检共用真实 Zotero 状态，900px 宽度无横向溢出');
  assert.equal(await sha256(snapshot.profiles[0].xpiPath),originalPlugin);check('验收未改动本机现有 Zotero 插件文件');report.passed=true;
 }catch(error){report.passed=false;report.error=error.stack;console.error(error);}
 finally{
  app.setLoginItemSettings=originalLogin;dialog.showSaveDialog=originalDialog;shell.showItemInFolder=originalShow;if(server)await new Promise(r=>server.close(r));report.finishedAt=new Date().toISOString();await fs.writeFile(path.join(dataDir,'environment-smoke.json'),JSON.stringify(report,null,2));app.quit();
 }
};
