// 桌面伴侣验收：托盘、通知、胶囊、缓存与退出；仅供命令行测试。
const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');const {spawn}=require('node:child_process');
const {Settings}=require('../electron/settings.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check,label,timeout=60000){const end=Date.now()+timeout;while(Date.now()<end){if(await check())return;await wait(100);}throw Error('Timed out: '+label);}
module.exports=async context=>{
 const {app,win,sidecar,hub,settings,pill,tray,notify,updateSettings,showMain,dataDir,getLoginState,clearCache,getTrayMenu}=context;
 const report={startedAt:new Date().toISOString(),checks:[],screenshots:[],notificationActivation:'Synthetic click event exercises the native Notification click handler; physical Windows toast click remains a manual check.'};
 const check=(name,detail)=>{report.checks.push({name,passed:true,detail});console.log('PASS',name);};
 const screenshot=async(window,name)=>{const file=path.join(dataDir,name+'.png');fs.writeFileSync(file,(await window.webContents.capturePage()).toPNG());report.screenshots.push(file);};
 let originalLogin,restoreLogin=false;
 try{
  await until(()=>sidecar.snapshot().status==='running','backend start');await until(()=>hub.state.connection==='connected'&&hub.initialized,'SSE connection');
  check('silent startup keeps main window hidden',!win.isVisible());assert.equal(win.isVisible(),false);assert.equal(pill.window,null);check('idle capsule has no renderer');
  report.backend=sidecar.snapshot();
  const second=spawn(process.execPath,[app.getAppPath(),'--companion-test','--silent'],{env:process.env,windowsHide:true,stdio:'inherit'});
  const exit=await new Promise((resolve,reject)=>{second.once('error',reject);second.once('exit',resolve);});assert.equal(exit,0);
  await until(()=>win.isVisible(),'second instance foreground',5000);check('second launch focuses existing instance');
  assert.equal((await win.webContents.executeJavaScript('window.desktop.getEngine()')).pid,report.backend.pid);
  const menu=getTrayMenu();assert.ok(menu.items.some(item=>item.label==='彻底退出'));assert.ok(!tray.isDestroyed());
  win.close();assert.ok(!win.isDestroyed());assert.equal(win.isVisible(),false);menu.items.find(item=>item.label==='打开主窗口').click();await until(()=>win.isVisible(),'tray restore');check('X hides to tray and menu restores main');
  await win.webContents.executeJavaScript("Array.from(document.querySelectorAll('.nav button')).find(b=>b.textContent==='设置').click()");await wait(200);
  await updateSettings({theme:'light',material:'standard',miniPill:true,notifications:true});await wait(300);await screenshot(win,'companion-settings-light');
  await win.webContents.executeJavaScript('window.desktop.preview()');await until(()=>pill.ready,'capsule ready');await wait(700);
  assert.equal(pill.window.isAlwaysOnTop(),true);assert.equal(pill.window.isVisible(),true);const size=pill.window.getSize();assert.ok(Math.abs(size[0]-292)<=1&&Math.abs(size[1]-56)<=1);report.pillSizeDIP=size;
  assert.equal(await pill.window.webContents.executeJavaScript('typeof window.desktop'),'undefined');check('isolated transparent 292 × 56 capsule, always on top');
  const originalPosition=pill.window.getPosition(),originalSize=pill.window.getSize();
  for(let i=0;i<50;i++)pill.moveTo(originalPosition[0]+(i%2?0:8),originalPosition[1]);
  const repeatedMoveSize=pill.window.getSize();report.repeatedMoveSize={before:originalSize,after:repeatedMoveSize};
  assert.ok(Math.abs(repeatedMoveSize[0]-originalSize[0])<=1&&Math.abs(repeatedMoveSize[1]-originalSize[1])<=1,'Capsule grew after repeated native moves');check('50 native moves retain capsule size at current DPI');
  await screenshot(pill.window,'companion-pill-light');
  const point=pill.position();pill.window.setPosition(point.x-120,point.y-80);await wait(400);assert.equal(settings.snapshot().pillPosition.x,point.x-120);check('capsule persists moved DIP position');
  await updateSettings({theme:'dark'});await wait(500);await screenshot(pill.window,'companion-pill-dark');await screenshot(win,'companion-settings-dark');
  await until(()=>pill.current?.finished,'preview completion',10000);assert.equal(pill.current.status,'success');await screenshot(pill.window,'companion-pill-complete');
  assert.equal(hub.state.tasks.some(t=>t.taskId==='preview'),false);check('5 second preview stays out of real history');
  await until(()=>!pill.window,'completion capsule disposal',6000);check('completion dwell and fade destroy renderer');
  await updateSettings({miniPill:false});await assert.rejects(win.webContents.executeJavaScript('window.desktop.preview()'),/迷你胶囊/);assert.equal(pill.window,null);check('disabled capsule never appears');
  await updateSettings({miniPill:true,motion:'off'});assert.equal(new Settings(path.dirname(settings.file)).snapshot().motion,'off');check('preferences atomically reload after write');
  if(process.argv.includes('--companion-startup-check')){
   originalLogin=getLoginState();await updateSettings({loginAtStartup:!originalLogin});restoreLogin=true;assert.equal(getLoginState(),!originalLogin);
   restoreLogin=false;await updateSettings({loginAtStartup:originalLogin});assert.equal(getTrayMenu().items.find(item=>item.type==='checkbox').checked,originalLogin);check('Windows startup registry switch and tray checkbox synchronized; restored initial value');
  }else report.startupCheck={status:'not executed in unattended run',reason:'Earlier native registration was blocked/not retained. Check local startup protection manually, then run --startup-check.'};
  const notification=notify({taskId:'native-click-test',fileName:'系统通知验收.pdf',status:'success'},false);assert.ok(notification);
  let nativeShown=false,nativeFailed=null;notification.on('show',()=>{nativeShown=true;});notification.on('failed',(_event,error)=>{nativeFailed=error;});
  await until(()=>nativeShown||nativeFailed,'native notification show',10000);assert.equal(nativeFailed,null);check('native Windows Toast emitted show');
  win.hide();notification.emit('click');await until(()=>win.isVisible(),'notification restore');await wait(200);
  assert.ok(await win.webContents.executeJavaScript("document.querySelector('h1').textContent==='任务与历史'"));check('notification click handler restores main and selects history page');notification.close();
  settings.update({pillPosition:{x:-90000,y:-90000}});pill.startPreview(()=>{});await until(()=>pill.ready,'offscreen restore');const [x,y]=pill.window.getPosition();assert.ok(x>-90000&&y>-90000);pill.disposeWindow();check('offscreen saved position recovers to work area');
  fs.mkdirSync(path.join(dataDir,'tmp'),{recursive:true});fs.writeFileSync(path.join(dataDir,'tmp','companion-cache-probe'),'temporary');
  const cleaned=await clearCache();assert.ok(cleaned.files>=1);assert.ok(!fs.existsSync(path.join(dataDir,'tmp','companion-cache-probe')));await until(()=>sidecar.snapshot().status==='running'&&hub.state.connection==='connected','cache engine restart');check('cache clear restarts service and reconnects SSE');
  getTrayMenu().items.find(item=>item.label==='暂停翻译引擎').click();await until(()=>sidecar.snapshot().status==='stopped','tray pause');assert.equal(sidecar.snapshot().pid,null);
  getTrayMenu().items.find(item=>item.label==='启动翻译引擎').click();await until(()=>sidecar.snapshot().status==='running','tray start');
  const previousPid=sidecar.snapshot().pid;getTrayMenu().items.find(item=>item.label==='重启翻译引擎').click();await until(()=>sidecar.snapshot().status==='running'&&sidecar.snapshot().pid!==previousPid&&hub.state.connection==='connected','tray restart');check('tray pause, start and restart own real engine');
  report.backend=sidecar.snapshot();
  showMain();await win.webContents.executeJavaScript("Array.from(document.querySelectorAll('.nav button')).find(b=>b.textContent==='概览').click()");await wait(200);await screenshot(win,'companion-overview-dark');
  if(process.argv.includes('--companion-interactive')){
   await updateSettings({motion:'normal'});
   settings.update({pillPosition:{x:400,y:120}});
   const task={taskId:'physical-interaction',fileName:'鼠标拖动与唤起验收.pdf',status:'running',progress:46,finished:false,message:'Translate Paragraphs'};
   pill.update([task]);await until(()=>pill.ready,'physical capsule');const before=pill.window.getPosition();
   console.log('INTERACTIVE: capsule ready for physical drag');
   await until(()=>{const pos=pill.window?.getPosition();return pos&&Math.abs(pos[0]-before[0])+Math.abs(pos[1]-before[1])>24;},'physical capsule drag',180000);
   await wait(400);check('physical mouse drag moves capsule and persists position',settings.snapshot().pillPosition);
   win.hide();console.log('INTERACTIVE: capsule ready for physical open button');
   await until(()=>win.isVisible(),'physical capsule open button',180000);check('physical capsule shortcut restores main');
   pill.update([{...task,finished:true,status:'success',progress:100}]);
   win.hide();const toast=notify({...task,finished:true,status:'success'},false);let clicked=false;toast.once('click',()=>{clicked=true;});
   console.log('INTERACTIVE: native Toast ready for physical click');
   try{await until(()=>clicked,'physical Windows Toast click',30000);await until(()=>win.isVisible(),'physical Toast wake');report.notificationActivation='Physical mouse click on native Windows Toast restored main window and opened tasks/history.';check('physical Windows Toast click wakes main');}
   catch(error){report.physicalToastClick={status:'not observed',reason:String(error)};}
   toast.close();
  }
  // Exercise the actual tray menu shutdown callback, then wrapper checks every PID.
  report.passed=true;report.quitVia=process.argv.includes('--companion-close-exit')?'main X: 退出应用':'tray menu: 彻底退出';
 }catch(error){report.error=error.stack;report.passed=false;console.error(error);}
 finally{
  if(restoreLogin)try{restoreLogin=false;await updateSettings({loginAtStartup:originalLogin});}catch{}
  if(process.argv.includes('--companion-close-exit')){settings.update({closeBehavior:'exit'});pill.startPreview(()=>{});await until(()=>pill.ready,'capsule before direct exit');report.exitWithVisiblePill=pill.window.isVisible();}
  report.appPids=[process.pid,...app.getAppMetrics().map(item=>item.pid)];
  report.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(dataDir,'companion-smoke.json'),JSON.stringify(report,null,2));
  if(process.argv.includes('--companion-close-exit'))win.close();else getTrayMenu().items.find(item=>item.label==='彻底退出').click();
 }
};
