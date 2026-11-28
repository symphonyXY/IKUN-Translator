const fs = require('node:fs');
const path = require('node:path');
const {EventEmitter} = require('node:events');
const defaults = Object.freeze({theme:'system', material:'standard', motion:'normal', closeBehavior:'tray', loginAtStartup:false, miniPill:true, notifications:true, pillPosition:null,port:8890});
function validate(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('设置格式无效');
  const result = {};
  const enums = {theme:['system','light','dark'], material:['clear','standard','solid'], motion:['normal','off'], closeBehavior:['tray','exit']};
  for (const [key,value] of Object.entries(patch)) {
    if (!Object.hasOwn(defaults,key)) throw Error('未知设置');
    if (enums[key] ? !enums[key].includes(value) : key==='port' ? !Number.isInteger(value)||value<1024||value>65535 : key === 'pillPosition' ? value !== null && !(value && Number.isInteger(value.x) && Number.isInteger(value.y) && Math.abs(value.x)<100000 && Math.abs(value.y)<100000) : typeof value !== 'boolean') throw Error('设置值无效：'+key);
    result[key] = key === 'pillPosition' && value ? {x:value.x,y:value.y} : value;
  }
  return result;
}
class Settings extends EventEmitter {
  constructor(directory) {
    super(); this.file=path.join(directory,'settings.json'); this.value={...defaults};
    try { const saved=JSON.parse(fs.readFileSync(this.file,'utf8')); for(const key of Object.keys(defaults)) if(key in saved) {try {Object.assign(this.value,validate({[key]:saved[key]}))}catch{}} }
    catch(error) { if(error.code!=='ENOENT') this.loadError='偏好文件无法读取，已使用默认设置；原文件保留。'; }
  }
  snapshot() {return {...this.value};}
  update(patch) {
    const next={...this.value,...validate(patch)};
    fs.mkdirSync(path.dirname(this.file),{recursive:true});
    const temp=this.file+'.tmp'; let fd;
    try {fd=fs.openSync(temp,'w',0o600);fs.writeFileSync(fd,JSON.stringify(next,null,2));fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(temp,this.file);}
    finally {if(fd!==undefined)fs.closeSync(fd);if(fs.existsSync(temp))fs.unlinkSync(temp);}
    this.value=next;this.emit('changed',this.snapshot());return this.snapshot();
  }
}
module.exports={Settings,defaults,validate};
