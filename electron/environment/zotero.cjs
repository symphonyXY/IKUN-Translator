// 管理 Zotero 只读检测与离线安装；正常退出后原子写入，保留旧插件备份且不修改扩展数据库。
const fs=require('node:fs/promises');const path=require('node:path');const crypto=require('node:crypto');
const windows=require('./windows.cjs');const {readXpi}=require('./archive.cjs');const {profilesAt,pluginState,compareVersions,PLUGIN_ID}=require('./profiles.cjs');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const hash=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
class ZoteroManager{
 constructor({resources,dataDir,profileRoot=path.join(process.env.APPDATA||'','Zotero','Zotero'),platform=windows,closeTimeout=15000}){Object.assign(this,{resources,dataDir,profileRoot,platform,closeTimeout});this.busy=false;this.file=path.join(resources,'zotero-plugin','zotero-pdf-2-zh.xpi');}
 async bundled(){
  try{const manifest=JSON.parse(await fs.readFile(path.join(this.resources,'backend-manifest.json'),'utf8')),metadata=await readXpi(this.file),digest=hash(await fs.readFile(this.file));
   if(metadata.id!==PLUGIN_ID||!metadata.version||compareVersions(metadata.version,manifest.plugin.version)!==0||digest!==manifest.plugin.sha256)throw Error('随包插件完整性校验失败');return {...metadata,sha256:digest,valid:true};
  }catch{return {valid:false,version:null,error:'内置 .xpi 缺失或校验失败，请使用完整离线安装包修复'};}
 }
 async detect({force=false}={}){
  const [local,bundled,probe]=await Promise.all([profilesAt(this.profileRoot),this.bundled(),this.platform.probeZotero(null,{force}).catch(()=>({running:[],installs:[],error:'无法读取 Zotero 进程与安装信息，请重试；本次禁止写入插件'}))]);
  return {...probe,bundled,profiles:local.profiles.map(profile=>({...profile,state:pluginState(profile,bundled)})),warnings:local.warnings,checkedAt:new Date().toISOString()};
 }
 async install({profileId,mode}={}){
  if(this.busy)throw Error('插件操作正在进行，请稍候');
  if(!['offline','close-restart'].includes(mode))throw Error('请选择离线安装方式');
  this.busy=true;let restart=null,profile=null;
  try{
   const state=await this.detect({force:true});if(state.error)throw Error(state.error);if(!state.bundled.valid)throw Error(state.bundled.error);
   profile=state.profiles.find(x=>x.id===profileId);if(!profile)throw Error('目标配置已变化，请重新检测并选择');
   if(profile.fileVersion&&compareVersions(profile.fileVersion,state.bundled.version)>0)throw Error('当前插件比内置版本更新，已保留现有版本；可使用拖入方式自行决定');
   if(state.running.length){
    if(mode!=='close-restart')return {requiresChoice:true,message:'Zotero 正在运行，请选择拖入安装，或保存工作后安全关闭并安装。'};
    restart=state.installs[0]?.path;if(!restart)throw Error('未能确定 Zotero 程序路径，请使用拖入安装');
    await this.platform.closeZotero();const deadline=Date.now()+this.closeTimeout;let stopped=false;
    while(Date.now()<deadline){if(!(await this.platform.probeZotero(null,{force:true})).running.length){stopped=true;break;}await wait(500);}
    if(!stopped){restart=null;throw Error('Zotero 尚未退出（可能有保存提示），未写入任何插件。请处理窗口后重试。');}
   }
   await this.assertStopped();
   // parent.lock 可能是上次退出留下的文件；若仍被进程锁定，禁止写入。
   try{const lock=await fs.open(path.join(profile.path,'parent.lock'),'r+');await lock.close();}catch(error){if(error.code!=='ENOENT')throw Error('配置仍被锁定，请完全退出 Zotero 后重试');}
   const extensions=path.join(profile.path,'extensions');await fs.mkdir(extensions,{recursive:true});
   if((await fs.lstat(extensions)).isSymbolicLink())throw Error('扩展目录为链接，请使用拖入安装');
   try{if((await fs.lstat(profile.xpiPath)).isSymbolicLink())throw Error('扩展文件为链接，请使用拖入安装');}catch(error){if(error.code!=='ENOENT')throw error;}
   const source=await fs.readFile(this.file);if(hash(source)!==state.bundled.sha256)throw Error('内置插件在检测后发生变化，请重试');
   let previous;try{previous=await fs.readFile(profile.xpiPath);}catch(error){if(error.code!=='ENOENT')throw error;}
   if(previous){const directory=path.join(this.dataDir,'plugin-backups',hash(Buffer.from(profile.id)).slice(0,12));await fs.mkdir(directory,{recursive:true});await fs.writeFile(path.join(directory,Date.now()+'.xpi'),previous,{flag:'wx'});}
   const temporary=path.join(extensions,'.ikun-'+crypto.randomUUID()+'.tmp');let handle;
   try{handle=await fs.open(temporary,'wx');await handle.writeFile(source);await handle.sync();await handle.close();handle=null;await this.assertStopped();await fs.rename(temporary,profile.xpiPath);}
   finally{if(handle)await handle.close();await fs.rm(temporary,{force:true});}
   let launched=false;
   if(restart){const executable=restart;restart=null;await this.platform.launchZotero(executable,profile.path);launched=true;}
   return {requiresChoice:false,installed:true,launched,version:state.bundled.version,message:launched?'离线插件已写入并启动 Zotero。请在插件管理器确认启用，并将插件端口与此处保持一致。':'离线插件已原子写入。请启动 Zotero，在插件管理器确认启用，并确认端口一致。'};
  }finally{
   if(restart&&profile){try{if(!(await this.platform.probeZotero()).running.length)await this.platform.launchZotero(restart,profile.path);}catch{}}
   this.busy=false;
  }
 }
 async assertStopped(){if((await this.platform.probeZotero(null,{force:true})).running.length)throw Error('Zotero 已重新运行，已停止写入。请使用拖入安装或重试。');}
 async launch(profileId){if(this.busy)throw Error('插件操作正在进行，请稍候');const state=await this.detect({force:true});if(state.error)throw Error(state.error);if(state.running.length)throw Error('Zotero 已在运行');const profile=state.profiles.find(x=>x.id===profileId);if(!profile||!state.installs[0])throw Error('未找到 Zotero 或目标配置，请手动启动');await this.platform.launchZotero(state.installs[0].path,profile.path);return '已请求启动 Zotero，请确认插件端口一致';}
}
module.exports={ZoteroManager};
