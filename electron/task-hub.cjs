const {EventEmitter}=require('node:events');
const {redact}=require('./sidecar.cjs');
const terminal={完成:'success',失败:'failed',已取消:'cancelled',已中断:'interrupted',success:'success',failed:'failed',cancelled:'cancelled',interrupted:'interrupted'};
function safeTask(raw) {
  if(!raw || typeof raw.taskId!=='string' || raw.taskId.length>200)return null;
  const text=value=>typeof value==='string'?redact(value).replace(/https?:\/\/\S+/g,'[服务地址已隐藏]').slice(0,4000):'';
  const status=terminal[raw.status]||text(raw.status)||'running';
  const finished=!!raw.finished||!!terminal[raw.status];
  return {taskId:raw.taskId,fileName:text(raw.fileName)||'未命名文献',status,finished,active:!finished,
    progress:status==='success'?100:Math.max(0,Math.min(100,Number(raw.progress)||0)),message:text(raw.message||raw.error),service:text(raw.service),startTime:text(raw.startTime),endTime:text(raw.endTime),
    hasOutput:status==='success'&&Array.isArray(raw.fileList)&&raw.fileList.length>0};
}
// SSE supports split UTF-8 chunks, CRLF and multiline data; comments are heartbeats.
class SSEParser {
  constructor(onEvent){this.buffer='';this.onEvent=onEvent;}
  push(chunk){
    this.buffer+=chunk;
    if(this.buffer.length>4*1024*1024)throw Error('任务事件过大');
    let match;
    while((match=/\r?\n\r?\n/.exec(this.buffer))){
      const frame=this.buffer.slice(0,match.index);this.buffer=this.buffer.slice(match.index+match[0].length);
      const data=frame.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).replace(/^ /,'')).join('\n');
      if(data){try{this.onEvent(JSON.parse(data));}catch(error){if(!(error instanceof SyntaxError))throw error;}}
    }
  }
}
class TaskHub extends EventEmitter {
  constructor(sidecar,{retryBase=600,retryMax=30000}={}) {
    super();this.sidecar=sidecar;this.retryBase=retryBase;this.retryMax=retryMax;
    this.state={contact:null,tasks:[],connection:'offline',unavailable:'引擎未运行'};
    this.generation=0;this.identity=null;this.closed=false;this.notified=new Set();
    this.statusListener=state=>this.bind(state);sidecar.on('status',this.statusListener);this.bind(sidecar.snapshot());
  }
  snapshot(){return structuredClone(this.state);}
  publish(patch){Object.assign(this.state,patch);this.emit('changed',this.snapshot());}
  bind(state){
    const identity=(state.status==='running'||state.status==='error'&&state.pid)?`${state.pid}:${state.port}`:null;
    if(identity===this.identity){if(!identity)this.publish({connection:'offline',unavailable:state.message,contact:null});return;}
    this.disconnect();this.identity=identity;
    if(!identity){this.applyTasks(this.state.tasks.map(t=>t.finished?t:{...t,finished:true,active:false,status:'interrupted',message:'引擎已停止或重启，任务已中断'}));this.publish({connection:'offline',unavailable:state.message,contact:null});return;}
    const generation=this.generation;this.base=`http://127.0.0.1:${state.port}`;this.attempt=0;this.initialized=false;
    this.publish({connection:'connecting',unavailable:''});
    void this.refresh(generation);void this.connect(generation);
    this.poll=setInterval(()=>void this.refresh(generation),10000);this.poll.unref?.();
  }
  disconnect(){this.generation++;this.abort?.abort();this.requestAbort?.abort();this.requestAbort=null;clearTimeout(this.retry);clearInterval(this.poll);this.refreshing=null;this.identity=null;}
  async json(route,options={},generation=this.generation){
    const signal=AbortSignal.any([this.requestAbort?.signal||new AbortController().signal,AbortSignal.timeout(10000)]);
    const response=await fetch(this.base+route,{...options,signal});
    if(generation!==this.generation)throw Error('服务正在切换');
    if(!response.ok)throw Error(`任务接口 HTTP ${response.status}`);
    return response.json();
  }
  async refresh(generation=this.generation){
    if(!this.identity||this.closed)return this.snapshot();
    if(this.refreshing){await this.refreshing;return this.snapshot();}
    this.requestAbort??=new AbortController();
    const promise=(async()=>{
      try{
        const [active,history,desktop]=await Promise.all([this.json('/api/tasks',{},generation),this.json('/api/history',{},generation),this.json('/api/desktop/activity',{},generation)]);
        if(generation!==this.generation)return;
        const tasks=new Map();
        // Desktop records retain stage/error text; history adds records restored after restart.
        for(const raw of [...(history.history||[]),...(desktop.tasks||[]),...(active.tasks||[])]){const task=safeTask(raw);if(task)tasks.set(task.taskId,task);}
        this.applyTasks([...tasks.values()],!this.initialized);
        this.initialized=true;
        this.publish({contact:desktop.contact?{at:desktop.contact.at,route:desktop.contact.route}:null,unavailable:''});
      }catch(error){if(generation===this.generation)this.publish({unavailable:'任务数据暂不可用，正在自动重试'});}
    })();
    this.refreshing=promise;
    try{await promise;}finally{if(this.refreshing===promise)this.refreshing=null;}
    return this.snapshot();
  }
  applyTasks(tasks,baseline=false){
    const previous=new Map(this.state.tasks.map(t=>[t.taskId,t]));
    tasks.sort((a,b)=>String(b.startTime).localeCompare(String(a.startTime)));
    this.publish({tasks:tasks.slice(0,200)});
    for(const task of tasks){
      if(!task.finished)continue;
      const before=previous.get(task.taskId);
      if(!baseline&&!this.notified.has(task.taskId)&&(!before||!before.finished))this.emit('terminal',task);
      this.notified.add(task.taskId);
    }
    if(this.notified.size>2000)this.notified=new Set([...this.notified].slice(-1000));
  }
  async connect(generation){
    if(generation!==this.generation||this.closed)return;
    this.abort=new AbortController();
    let watchdog;const heartbeat=()=>{clearTimeout(watchdog);watchdog=setTimeout(()=>this.abort?.abort(),15000);watchdog.unref?.();};
    try{
      heartbeat(); // Include the initial HTTP handshake in the stale-stream deadline.
      await this.sidecar.health();
      if(generation!==this.generation)return;
      const response=await fetch(this.base+'/events',{signal:this.abort.signal,headers:{Accept:'text/event-stream'}});
      if(!response.ok||!response.headers.get('content-type')?.includes('text/event-stream'))throw Error('SSE unavailable');
      this.publish({connection:'connected',unavailable:''});heartbeat();
      const parser=new SSEParser(event=>{
        this.attempt=0;
        if(event.type!=='tasks'||!Array.isArray(event.data))return;
        const incoming=event.data.map(safeTask).filter(Boolean);
        const priorActive=this.state.tasks.filter(t=>!t.finished).map(t=>t.taskId).sort().join('|');
        const merged=new Map(this.state.tasks.map(t=>[t.taskId,t]));for(const t of incoming)merged.set(t.taskId,t);
        this.applyTasks([...merged.values()],!this.initialized);
        const currentActive=incoming.filter(t=>!t.finished).map(t=>t.taskId).sort().join('|');
        if(currentActive!==priorActive)void this.refresh(generation);
      });
      const reader=response.body.getReader();const decoder=new TextDecoder();
      try{while(true){const {done,value}=await reader.read();if(done)break;if(generation!==this.generation)return;heartbeat();parser.push(decoder.decode(value,{stream:true}));}}
      finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
      throw Error('SSE closed');
    }catch(error){
      if(generation!==this.generation||this.closed)return;
      const delay=Math.min(this.retryMax,this.retryBase*2**Math.min(this.attempt++,8));
      this.publish({connection:'reconnecting',unavailable:'实时连接中断，正在重连'});
      this.retry=setTimeout(()=>void this.connect(generation),delay);this.retry.unref?.();
    }finally{clearTimeout(watchdog);}
  }
  async cancel(taskId){
    if(typeof taskId!=='string'||!this.state.tasks.some(t=>t.taskId===taskId&&!t.finished))throw Error('任务已结束或编号无效');
    await this.sidecar.health();
    await this.json('/api/task/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({taskId})});
    if(this.refreshing)await this.refreshing;
    return this.refresh();
  }
  close(){this.closed=true;this.disconnect();this.sidecar.removeListener('status',this.statusListener);}
}
module.exports={TaskHub,SSEParser,safeTask};
