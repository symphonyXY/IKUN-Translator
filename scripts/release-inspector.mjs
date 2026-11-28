import{execFileSync}from'node:child_process';
// 从进程外连接 Node inspector；测试代码不会进入发布应用。
import{setTimeout as delay}from'node:timers/promises';
export async function until(check,label,timeout=120000){const end=Date.now()+timeout;let last;while(Date.now()<end){try{const value=await check();if(value)return value;}catch(error){last=error;}await delay(250);}throw Error(`${label} 超时${last?': '+last.message:''}`);}
export async function inspect(port){
 const endpoint=await until(async()=>{const response=await fetch(`http://127.0.0.1:${port}/json/list`);return (await response.json())[0]?.webSocketDebuggerUrl;},'连接验收调试端口');
 const ws=new WebSocket(endpoint);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});let id=0;const pending=new Map();
 ws.addEventListener('message',e=>{const msg=JSON.parse(e.data);if(pending.has(msg.id)){const {resolve,reject,timer}=pending.get(msg.id);clearTimeout(timer);pending.delete(msg.id);msg.error?reject(Error(JSON.stringify(msg.error))):resolve(msg.result);}});
 function send(method,params={}){return new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>{pending.delete(key);reject(Error('Inspector command timed out: '+method));},180000);pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params}));});}
 async function evaluate(expression){const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||JSON.stringify(result.exceptionDetails));return result.result.value;}
 await evaluate("globalThis.qaElectron=process.mainModule.require('electron'); globalThis.qaFs=process.mainModule.require('node:fs'); globalThis.qaPath=process.mainModule.require('node:path'); true");
 const main="qaElectron.BrowserWindow.getAllWindows().find(w=>!w.isDestroyed()&&!/[?&]window=(pill|tray)/.test(w.webContents.getURL()))";
 return {evaluate,renderer:code=>evaluate(`${main}.webContents.executeJavaScript(${JSON.stringify(code)})`),main,close:()=>ws.close()};
}

export function consoleWindows(python,pids){
 const code=`import ctypes,json,sys
from ctypes import wintypes as w
u=ctypes.WinDLL('user32',use_last_error=True)
u.GetWindowThreadProcessId.argtypes=[w.HWND,ctypes.POINTER(w.DWORD)]
u.IsWindowVisible.argtypes=[w.HWND]
targets=set(json.loads(sys.argv[1])); rows=[]
@ctypes.WINFUNCTYPE(w.BOOL,w.HWND,w.LPARAM)
def visit(hwnd,param):
 pid=w.DWORD(); u.GetWindowThreadProcessId(hwnd,ctypes.byref(pid))
 if pid.value in targets: rows.append({'pid':pid.value,'visible':bool(u.IsWindowVisible(hwnd))})
 return True
u.EnumWindows(visit,0)
print(json.dumps(rows))`;
 return JSON.parse(execFileSync(python,['-I','-B','-c',code,JSON.stringify(pids)],{windowsHide:true,encoding:'utf8'}));
}
