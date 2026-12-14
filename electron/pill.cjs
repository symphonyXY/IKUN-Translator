const {BrowserWindow,screen}=require('electron');
const path=require('node:path');
const SIZE={width:292,height:56};
function visiblePosition(saved,displays,primary=displays[0]) {
  const margin=16;
  const area=displays.find(d=>saved&&saved.x>=d.workArea.x&&saved.y>=d.workArea.y&&saved.x+SIZE.width<=d.workArea.x+d.workArea.width&&saved.y+SIZE.height<=d.workArea.y+d.workArea.height)?.workArea;
  const work=area||primary.workArea;
  return {x:Math.round(area?saved.x:work.x+work.width-SIZE.width-margin),y:Math.round(area?saved.y:work.y+work.height-SIZE.height-margin)};
}
class Pill {
  constructor({settings,system,load,showMain,onError}) {
    Object.assign(this,{settings,system,load,showMain,onError});this.window=null;this.tasks=[];this.previousActive=[];this.lastTerminal=null;
    this.displayListener=()=>this.clamp();
    for(const event of ['display-removed','display-metrics-changed','display-added'])screen.on(event,this.displayListener);
  }
  position(){return visiblePosition(this.settings.snapshot().pillPosition,screen.getAllDisplays(),screen.getPrimaryDisplay());}
  payload(){return {task:this.current,count:this.count||1,settings:this.settings.snapshot(),system:this.system(),exiting:!!this.exiting,preview:!!this.preview};}
  send(){if(this.ready&&this.window&&!this.window.isDestroyed())this.window.webContents.send('pill:changed',this.payload());}
  update(tasks){
    this.tasks=tasks;const active=tasks.filter(t=>!t.finished);
    if(active.length&&!this.previousActive.length)this.lastTerminal=null;
    const justFinished=tasks.filter(t=>t.finished&&this.previousActive.includes(t.taskId));
    if(justFinished.length)this.lastTerminal=justFinished.find(t=>['failed','interrupted'].includes(t.status))||this.lastTerminal||justFinished[0];
    this.previousActive=active.map(t=>t.taskId);
    if(!this.settings.snapshot().miniPill){this.disposeWindow();return;}
    if(active.length){
      this.stopPreview();clearTimeout(this.finishTimer);clearTimeout(this.hideTimer);this.exiting=false;
      this.current=active[0];this.count=active.length;this.ensure();this.send();
    }else if(justFinished.length){
      this.current=this.lastTerminal;this.count=1;this.ensure();this.send();
      clearTimeout(this.finishTimer);this.finishTimer=setTimeout(()=>this.hide(),2500);
    }
  }
  ensure(){
    if(this.window&&!this.window.isDestroyed())return;
    this.ready=false;this.exiting=false;
    const win=new BrowserWindow({...SIZE,...this.position(),title:'IKUN 翻译进度',frame:false,thickFrame:false,transparent:true,backgroundColor:'#00000000',alwaysOnTop:true,skipTaskbar:true,resizable:false,maximizable:false,minimizable:false,fullscreenable:false,hasShadow:false,show:false,focusable:true,webPreferences:{preload:path.join(__dirname,'pill-preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:true}});
    this.window=win;
    // Keep per-pixel alpha: DWM Acrylic paints a rectangular backing and native
    // integer regions cannot antialias the capsule edge at fractional DPI.
    this.material();win.setBounds({...this.position(),...SIZE});
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());
    win.webContents.once('did-finish-load',()=>{if(this.window!==win)return;win.setTitle('IKUN 翻译进度');this.ready=true;this.send();win.showInactive();win.setSkipTaskbar(true);win.setAlwaysOnTop(true,'screen-saver');});
    win.on('move',()=>{clearTimeout(this.moveTimer);this.moveTimer=setTimeout(()=>{if(!win.isDestroyed()){const [x,y]=win.getPosition();try{this.settings.update({pillPosition:{x,y}})}catch(error){this.onError(error)}}},250);});
    win.on('closed',()=>{if(this.window===win){this.window=null;this.ready=false;}});
    this.load(win,'pill');
  }
  material(){
    const win=this.window;if(!win||win.isDestroyed())return;
    // Theme/tint/solid fallback belong to the rounded web surface, never HWND.
    this.send();
  }
  moveTo(x,y){
    const win=this.window;if(!win||win.isDestroyed())return;
    x=Math.round(x);y=Math.round(y);const bounds=win.getBounds();
    if(bounds.x===x&&bounds.y===y&&Math.abs(bounds.width-SIZE.width)<=1&&Math.abs(bounds.height-SIZE.height)<=1)return;
    // setPosition round-trips the current size through Windows DIP conversion;
    // repeated moves can accumulate rounding/frame offsets at fractional DPI.
    win.setBounds({x,y,...SIZE});
  }
  clamp(){if(!this.window||this.window.isDestroyed())return;const [x,y]=this.window.getPosition();const point=visiblePosition({x,y},screen.getAllDisplays(),screen.getPrimaryDisplay());this.moveTo(point.x,point.y);}
  drag({phase,point}={}){
    if(!['start','move','end'].includes(phase))throw Error('无效拖动操作');
    const win=this.window;if(!win||win.isDestroyed())return;
    if(phase==='start'){
      const bounds=win.getBounds();
      if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y)||point.x<bounds.x-8||point.x>bounds.x+bounds.width+8||point.y<bounds.y-8||point.y>bounds.y+bounds.height+8)throw Error('拖动起点超出胶囊范围');
      this.dragOrigin={cursor:point,position:win.getPosition(),moved:false};return;
    }
    if(phase==='move'&&this.dragOrigin){const cursor=screen.getCursorScreenPoint(),origin=this.dragOrigin;const dx=cursor.x-origin.cursor.x,dy=cursor.y-origin.cursor.y;if(!origin.moved&&dx*dx+dy*dy<36)return;origin.moved=true;this.moveTo(origin.position[0]+dx,origin.position[1]+dy);}
    if(phase==='end'&&this.dragOrigin){const moved=this.dragOrigin.moved;this.dragOrigin=null;if(!moved)return;this.clamp();const [x,y]=win.getPosition();try{this.settings.update({pillPosition:{x,y}});}catch(error){this.onError(error);}}
  }
  hide(){this.exiting=true;this.send();clearTimeout(this.hideTimer);this.hideTimer=setTimeout(()=>this.disposeWindow(),180);}
  disposeWindow(){clearTimeout(this.finishTimer);clearTimeout(this.hideTimer);clearTimeout(this.moveTimer);this.dragOrigin=null;this.stopPreview();if(this.window&&!this.window.isDestroyed())this.window.destroy();this.window=null;this.ready=false;this.exiting=false;}
  stopPreview(){clearInterval(this.previewTimer);this.previewTimer=null;this.preview=false;}
  startPreview(onComplete){
    if(!this.settings.snapshot().miniPill)throw Error('请先打开“悬浮迷你胶囊”开关');
    if(this.tasks.some(t=>!t.finished))throw Error('当前有真实翻译任务，结束后可预览');
    this.disposeWindow();this.preview=true;this.count=1;const started=Date.now();
    const tick=()=>{
      const elapsed=Date.now()-started;const done=elapsed>=5000;
      this.current={taskId:'preview',fileName:'迷你胶囊预览 · 文献翻译.pdf',message:elapsed<1400?'正在解析文档':elapsed<3400?'正在翻译段落':'正在排版生成译文',progress:Math.min(100,Math.round(elapsed/50)),finished:done,status:done?'success':'running'};
      this.ensure();this.send();
      if(done){clearInterval(this.previewTimer);this.previewTimer=null;onComplete(this.current);this.finishTimer=setTimeout(()=>this.hide(),2500);}
    };tick();this.previewTimer=setInterval(tick,100);return {duration:5000};
  }
  close(){this.disposeWindow();for(const event of ['display-removed','display-metrics-changed','display-added'])screen.removeListener(event,this.displayListener);}
}
module.exports={Pill,visiblePosition,SIZE};
