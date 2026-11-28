// 汇总真实自检、端口修复与诊断包；导出仅包含白名单系统字段、报告和再次脱敏的日志。
const fs=require('node:fs/promises');const path=require('node:path');const os=require('node:os');const crypto=require('node:crypto');
const {pythonIntegrity,assetsIntegrity}=require('./integrity.cjs');const {portInfo,findFreePort}=require('./windows.cjs');const {redact,recentLogs,configurationSecrets}=require('./privacy.cjs');const {textZip}=require('./archive.cjs');
function row(id,title,status,detail,action){return {id,title,status,detail,action};}
async function dataIntegrity(directory){
 const probe=path.join(directory,'.write-check-'+crypto.randomUUID());let writable=false;
 try{const handle=await fs.open(probe,'wx');try{await handle.writeFile('IKUN self-check');await handle.sync();writable=true;}finally{await handle.close();}}finally{await fs.rm(probe,{force:true});}
 const disk=await fs.statfs(directory);return {writable,freeBytes:disk.bavail*disk.bsize};
}
class Diagnostics{
 constructor({resources,dataDir,sidecar,zotero,settings,hub}){Object.assign(this,{resources,dataDir,sidecar,zotero,settings,hub});this.last=null;this.inFlight=null;}
 async summary(){const zotero=await this.zotero.detect();return {zotero,service:this.sidecar.snapshot()};}
 run(){if(this.inFlight)return this.inFlight;this.inFlight=this.inspect().finally(()=>{this.inFlight=null;});return this.inFlight;}
 async inspect(){
  const service=this.sidecar.snapshot(),start=performance.now();
  const [python,assets,health,port,zotero,data]=await Promise.allSettled([
   pythonIntegrity(this.resources),assetsIntegrity(this.resources),
   (async()=>{const started=performance.now();const value=await this.sidecar.health();return {ok:true,ms:Math.round(performance.now()-started),version:value.version};})(),
   portInfo(service.port,this.sidecar.child?.pid),this.zotero.detect(),dataIntegrity(this.dataDir)
  ]);
  const checks=[];
  for(const [id,title,result]of [['python','Python 3.12 运行库',python],['assets','离线 AI 模型与中文字体',assets]]){
   const good=result.status==='fulfilled'&&result.value.ok;
   checks.push(row(id,title,good?'green':'red',good?`${result.value.total} 个文件 SHA-256 校验通过${result.value.version?' · '+result.value.version:''}`:result.status==='rejected'?String(result.reason.message):`${result.value.failures?.length||0} 个文件缺失或损坏；请用完整离线安装包修复`,'resources'));
  }
  checks.push(row('health','翻译引擎 /health',health.status==='fulfilled'?'green':service.status==='stopped'?'yellow':'red',health.status==='fulfilled'?`身份与 PID 校验通过 · ${health.value.ms} ms`:'未通过健康检查 · '+(service.status==='stopped'?'引擎已停止':service.message),'engine'));
  const portValue=port.status==='fulfilled'?port.value:null;
  checks.push(row('port','本地服务端口',!portValue?'red':portValue.external?'red':portValue.owners.length?'green':portValue.free?'yellow':'red',portValue?`${portValue.address} · ${portValue.owners.map(x=>`${x.name} / PID ${x.pid}${x.owned?'（本应用引擎）':''}`).join('；')||(portValue.free?'空闲，等待引擎启动':'无法绑定，可能被系统保留')}`:'无法读取端口信息，请重新检测',portValue?.external||!portValue?.free&&!portValue?.owners.length?'port':'copy'));
  const zoteroValue=zotero.status==='fulfilled'?zotero.value:null,profile=zoteroValue?.profiles[0];
  checks.push(row('zotero','Zotero 安装与运行状态',zoteroValue?.error?'red':zoteroValue?.installs.length?'green':'yellow',zoteroValue?.error|| (zoteroValue?.installs.length?`Zotero ${zoteroValue.installs[0].version||'版本未知'} · ${zoteroValue.running.length?'运行中':'未运行'} · ${zoteroValue.profiles.length} 个配置`:'未发现安装路径，请安装 Zotero 或启动后重试'),'zotero'));
  checks.push(row('plugin','离线 .xpi 插件',!zoteroValue?.bundled.valid?'red':['current','newer'].includes(profile?.state)?'green':'yellow',zoteroValue?.bundled.valid?`内置 ${zoteroValue.bundled.version} · ${profile?profile.name+'：'+pluginLabel(profile):'未发现配置，请先启动 Zotero 一次'}`:'内置插件缺失或校验失败',zoteroValue?.bundled.valid?'plugin':'resources'));
  checks.push(row('data','用户数据目录',data.status==='fulfilled'&&data.value.writable?(data.value.freeBytes<1024**3?'yellow':'green'):'red',data.status==='fulfilled'?`可写 · 剩余 ${(data.value.freeBytes/1024**3).toFixed(1)} GB · ${path.basename(this.dataDir)==='data'?'便携包 data/':'%LOCALAPPDATA%/IKUN Translator'}`:'数据目录无法写入或读取磁盘空间，请检查权限与磁盘空间','data'));
  const report={checkedAt:new Date().toISOString(),durationMs:Math.round(performance.now()-start),service,checks,port:portValue,zotero:zoteroValue,health:health.status==='fulfilled'?health.value:{ok:false},data:data.status==='fulfilled'?data.value:null};
  this.last=report;return report;
 }
 async switchPort(){
  const activity=await this.hub.refresh();if(this.sidecar.child&&activity.unavailable)throw Error('无法确认任务状态，请恢复连接后重试');if(this.hub.state.tasks.some(x=>!x.finished))throw Error('请等待当前翻译结束后再切换端口');
  const port=await findFreePort(this.sidecar.snapshot().port),service=await this.sidecar.setPort(port);this.settings.update({port});
  return {service,message:`已切换到 ${port}，请同步修改 Zotero 插件中的服务端口。`};
 }
 async logs(){return recentLogs(this.dataDir);}
 async exportTo(file,versions){
  // 不遍历打包数据目录，不读取 PDF、任务正文、settings.json 或用户配置。
  const report=await this.run(),secrets=await configurationSecrets(this.dataDir);
  // 先逐值脱敏再序列化，避免错误信息中的引号或 api_key 字样破坏报告 JSON。
  const scrub=value=>typeof value==='string'?redact(value,secrets):Array.isArray(value)?value.map(scrub):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,scrub(item)])):value;
  const sanitize=value=>JSON.stringify(scrub(value),null,2);
  const safeReport={...report,zotero:report.zotero?{...report.zotero,profiles:report.zotero.profiles.map((p,i)=>({name:`Profile ${i+1}`,default:p.default,state:p.state,fileVersion:p.fileVersion,registeredVersion:p.registeredVersion,active:p.active})),installs:report.zotero.installs.map(x=>({version:x.version})),running:report.zotero.running.map(x=>({pid:x.pid}))}:null};
  const archive=textZip({'system.json':sanitize({app:versions,platform:os.platform(),release:os.release(),arch:os.arch(),totalMemoryGB:Math.round(os.totalmem()/1024**3)}),'self-check.json':sanitize(safeReport),'recent-logs.txt':redact(await this.logs(),secrets),'readme.txt':'本诊断包仅含系统信息、自检报告与脱敏日志。未包含论文 PDF、用户配置或密钥。\n'});
  const temporary=file+'.'+crypto.randomUUID()+'.tmp';try{const handle=await fs.open(temporary,'wx');try{await handle.writeFile(archive);await handle.sync();}finally{await handle.close();}await fs.rename(temporary,file);}finally{await fs.rm(temporary,{force:true});}
  return {file,bytes:archive.length};
 }
}
function pluginLabel(profile){const names={current:'已安装并启用',newer:'已安装较新版本',outdated:'可离线更新',pending:'已写入，待 Zotero 确认',missing:'未安装',disabled:'已禁用，请在 Zotero 中启用',inactive:'尚未启用',unreadable:'扩展信息无法读取'};return `${profile.fileVersion||profile.registeredVersion||'无版本'} · ${names[profile.state]||'待检查'}`;}
module.exports={Diagnostics,dataIntegrity,pluginLabel};
