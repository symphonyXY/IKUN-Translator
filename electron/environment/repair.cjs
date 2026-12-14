// 仅从用户选择的完整本地离线包修复损坏资源；先校验来源、保护活跃任务，再逐文件原子替换。
const fs=require('node:fs/promises');const path=require('node:path');const crypto=require('node:crypto');
const {verifyManifest,safePath,sha256}=require('./integrity.cjs');
async function atomicCopy(source,target){
 await fs.mkdir(path.dirname(target),{recursive:true});const temporary=target+'.'+crypto.randomUUID()+'.repair';
 try{await fs.copyFile(source,temporary);const handle=await fs.open(temporary,'r+');try{await handle.sync();}finally{await handle.close();}await fs.rename(temporary,target);}finally{await fs.rm(temporary,{force:true});}
}
async function repairResources({kind,source,resources,sidecar,hub}){
 if(!['python','assets','plugin'].includes(kind))throw Error('修复项目无效');
 const sourceResources=path.basename(source).toLowerCase()==='resources'?source:path.join(source,'resources');
 if(path.resolve(sourceResources).toLowerCase()===path.resolve(resources).toLowerCase())throw Error('请选择另一份完整的离线包，不能使用当前损坏的资源目录');
 const manifestPath=kind==='python'?'runtime-integrity.json':kind==='assets'?path.join('offline-assets','manifest.json'):'backend-manifest.json';
 const manifest=JSON.parse(await fs.readFile(path.join(sourceResources,manifestPath),'utf8'));
 const relative=kind==='python'?'python-runtime':kind==='assets'?path.join('offline-assets','home'):'zotero-plugin';
 const sourceRoot=path.join(sourceResources,relative),targetRoot=path.join(resources,relative);
 const plan=kind==='plugin'?{files:[{path:'zotero-pdf-2-zh.xpi',sha256:manifest.plugin?.sha256,size:(await fs.stat(path.join(sourceRoot,'zotero-pdf-2-zh.xpi'))).size}]}:manifest;
 if(kind==='python'&&!plan.files?.some(x=>x.path==='python.exe')||kind==='assets'&&!plan.files?.some(x=>/SourceHanSerifCN-Regular\.ttf$/.test(x.path)))throw Error('所选目录不是完整离线包');
 // 来源版本必须与当前发布一致，避免把不同 Python/引擎组件拼在一起。
 const currentBackend=JSON.parse(await fs.readFile(path.join(resources,'backend-manifest.json'),'utf8')),sourceBackend=JSON.parse(await fs.readFile(path.join(sourceResources,'backend-manifest.json'),'utf8'));
 if(currentBackend.upstreamCommit!==sourceBackend.upstreamCommit||currentBackend.python.sha256!==sourceBackend.python.sha256||currentBackend.plugin.sha256!==sourceBackend.plugin.sha256)throw Error('所选离线包的后端版本不同，请使用同版本完整包');
 const verified=await verifyManifest(sourceRoot,plan);if(verified.failures.length)throw Error('所选离线包也有缺失或损坏，请更换完整副本');
 return sidecar.action(async()=>{
  const activity=await hub.refresh();if(sidecar.child&&activity.unavailable)throw Error('无法确认任务状态，请恢复连接后修复');if(hub.state.tasks.some(x=>!x.finished))throw Error('请等待当前翻译结束后再修复资源');
  const restart=!!sidecar.child;await sidecar._stop();let repaired=0;
  try{
   for(const item of plan.files){const target=safePath(targetRoot,item.path),sourceFile=safePath(sourceRoot,item.path);let valid=false;try{valid=(await fs.stat(target)).size===item.size&&await sha256(target)===item.sha256;}catch{}
    if(!valid){if(await sha256(sourceFile)!==item.sha256)throw Error('来源文件在修复期间发生变化，请重试');await atomicCopy(sourceFile,target);repaired++;}
   }
   if(kind!=='plugin')await atomicCopy(path.join(sourceResources,manifestPath),path.join(resources,manifestPath));
   return {repaired,message:`已从本地离线包修复 ${repaired} 个文件，请重新体检。`};
  }catch(error){throw Error('离线修复未完成，请检查目录写入权限或重新解压完整包：'+error.message);}
  finally{if(restart)await sidecar._start();}
 });
}
module.exports={repairResources};
