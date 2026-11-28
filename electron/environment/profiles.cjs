// 解析 Zotero 多配置目录及扩展登记信息；始终优先默认配置，不创建或猜测新配置。
const fs=require('node:fs/promises');const path=require('node:path');const {readXpi}=require('./archive.cjs');
const PLUGIN_ID='pdf2zh@guaguastandup.com';
function parseIni(text){const sections=[];let current;for(const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)){const line=raw.trim();if(!line||/^[;#]/.test(line))continue;const header=line.match(/^\[(.+)\]$/);if(header){current={section:header[1]};sections.push(current);}else if(current){const pos=line.indexOf('=');if(pos>0)current[line.slice(0,pos).trim()]=line.slice(pos+1).trim();}}return sections;}
function compareVersions(a,b){const parse=value=>String(value).replace(/^v/,'').split('+')[0].match(/^(\d+(?:\.\d+)*)(.*)$/)||['','0',''];const aa=parse(a),bb=parse(b),an=aa[1].split('.').map(Number),bn=bb[1].split('.').map(Number);for(let i=0;i<Math.max(an.length,bn.length);i++){const difference=(an[i]||0)-(bn[i]||0);if(difference)return Math.sign(difference);}const as=aa[2].replace(/^[-._]/,''),bs=bb[2].replace(/^[-._]/,'');return as===bs?0:!as?1:!bs?-1:Math.sign(as.localeCompare(bs,undefined,{numeric:true}));}
async function profilesAt(root){
 const warnings=[];let sections=[];
 try{sections=parseIni(await fs.readFile(path.join(root,'profiles.ini'),'utf8'));}catch(error){if(error.code!=='ENOENT')warnings.push('profiles.ini 无法读取');}
 const installDefaults=sections.filter(x=>/^Install/.test(x.section)&&x.Default).map(x=>path.resolve(root,x.Default));
 const profiles=[];
 for(const entry of sections.filter(x=>/^Profile/.test(x.section)&&x.Path)){
  const directory=entry.IsRelative==='1'?path.resolve(root,entry.Path):path.resolve(entry.Path);
  if(!profiles.some(x=>x.path.toLowerCase()===directory.toLowerCase()))profiles.push({id:directory,name:entry.Name||entry.section,path:directory,default:installDefaults.length?installDefaults.includes(directory):entry.Default==='1'});
 }
 try{for(const entry of await fs.readdir(path.join(root,'Profiles'),{withFileTypes:true}))if(entry.isDirectory()){const directory=path.join(root,'Profiles',entry.name);if(!profiles.some(x=>x.path.toLowerCase()===directory.toLowerCase()))profiles.push({id:directory,name:entry.name,path:directory,default:installDefaults.includes(directory)});}}catch(error){if(error.code!=='ENOENT')warnings.push('Profiles 目录无法读取');}
 const found=[];
 for(const profile of profiles){
  try{if(!(await fs.stat(profile.path)).isDirectory())continue;}catch{warnings.push('有配置目录不存在或无权读取');continue;}
  let registered=null,registryError=false,xpi=null,xpiError=false;
  try{const data=JSON.parse(await fs.readFile(path.join(profile.path,'extensions.json'),'utf8'));registered=data.addons?.find(x=>x.id===PLUGIN_ID)||null;}catch(error){registryError=error.code!=='ENOENT';}
  const xpiPath=path.join(profile.path,'extensions',PLUGIN_ID+'.xpi');
  try{xpi=await readXpi(xpiPath);if(xpi.id!==PLUGIN_ID){xpi=null;xpiError=true;}}catch(error){xpiError=error.code!=='ENOENT';}
  found.push({...profile,xpiPath,filePresent:!!xpi,fileVersion:xpi?.version||null,registeredVersion:typeof registered?.version==='string'?registered.version:null,active:registered?registered.active===true&&!registered.userDisabled&&!registered.appDisabled:false,disabled:!!(registered?.userDisabled||registered?.appDisabled),registryError,xpiError});
 }
 found.sort((a,b)=>Number(b.default)-Number(a.default)||a.name.localeCompare(b.name));return {profiles:found,warnings};
}
function pluginState(profile,bundled){
 if(!profile)return 'missing-profile';if(profile.xpiError||profile.registryError)return 'unreadable';
 if(!profile.filePresent)return 'missing';if(profile.disabled)return 'disabled';
 if(!profile.registeredVersion||compareVersions(profile.fileVersion,profile.registeredVersion)!==0)return 'pending';
 if(!profile.active)return 'inactive';
 const difference=bundled?.version?compareVersions(profile.fileVersion,bundled.version):0;
 return difference<0?'outdated':difference>0?'newer':'current';
}
module.exports={profilesAt,parseIni,compareVersions,pluginState,PLUGIN_ID};
