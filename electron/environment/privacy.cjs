// 日志写入、预览、导出共用脱敏规则；额外从本机配置提取密钥值，只用于替换且绝不导出配置。
const fs=require('node:fs/promises');const path=require('node:path');
const sensitive=/(?:^key$|api[_ -]?key|token|secret|password|authorization|credential|access[_ -]?key)/i;
function redact(input,secrets=[]){
 let text=String(input).replace(/\x1b\[[0-9;]*[a-zA-Z]/g,'');
 const variants=[...secrets].filter(x=>typeof x==='string'&&x.length>=4).flatMap(value=>[value,JSON.stringify(value).slice(1,-1),encodeURIComponent(value)]);
 for(const secret of [...new Set(variants)].sort((a,b)=>b.length-a.length))text=text.split(secret).join('[REDACTED]');
 return text
  .replace(/((?:file[_-]?content|pdf[_-]?base64|file[_-]?base64)["']?\s*[:=]\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/gi,'$1"[DOCUMENT OMITTED]"')
  .replace(/((?:[\w-]*(?:api[_ -]?key|token|secret|password|credential|access[_ -]?key)[\w-]*|authorization)["']?\s*[:=]\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/gi,'$1"[REDACTED]"')
  .replace(/\bBearer\s+[^\s,"'}]+/gi,'Bearer [REDACTED]')
  .replace(/((?:[\w-]*(?:api[_ -]?key|token|secret|password|credential|access[_ -]?key)[\w-]*|authorization)["']?\s*[:=]\s*)(?!["'])([^\r\n,;}]+)/gi,'$1[REDACTED]')
  .replace(/\b(?:sk-|AIza)[a-zA-Z0-9_-]+/g,'[REDACTED]')
  .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi,'$1[REDACTED]@')
  .replace(/([?&](?:key|api_key|token|access_token)=)[^\s&#"']+/gi,'$1[REDACTED]')
  .replace(/[A-Z]:[\\/]+Users[\\/]+[^\\/\s"']+/gi,'%USERPROFILE%')
  .replace(/(?:[A-Z]:[\\/]|\\\\)[^\r\n"<>|]*?\.pdf\b/gi,'[PDF PATH]');
}
async function configurationSecrets(dataDir){
 const secrets=new Set();
 function walkValues(value){if(!value||typeof value!=='object')return;for(const [key,item]of Object.entries(value)){if(sensitive.test(key)&&typeof item==='string'&&item.length>=4)secrets.add(item);else if(typeof item==='object')walkValues(item);}}
 async function walk(directory,depth=0){if(depth>4)return;let entries;try{entries=await fs.readdir(directory,{withFileTypes:true});}catch{return;}
  for(const entry of entries){const file=path.join(directory,entry.name);if(entry.isDirectory())await walk(file,depth+1);else if(entry.isFile()&&/\.(json|toml|ya?ml|ini|env)$/i.test(entry.name)){try{if((await fs.stat(file)).size>2*1024*1024)continue;const raw=await fs.readFile(file,'utf8');try{walkValues(JSON.parse(raw));}catch{}for(const match of raw.matchAll(/([\w-]+)\s*[:=]\s*(["'])([^\r\n]*?)\2/g))if(sensitive.test(match[1])&&match[3].length>=4)secrets.add(match[3]);for(const match of raw.matchAll(/^\s*([\w-]+)\s*=\s*([^\r\n#"']+)/gm))if(sensitive.test(match[1])&&match[2].trim().length>=4)secrets.add(match[2].trim());}catch{}}
  }
 }
 await walk(path.join(dataDir,'config'));return [...secrets];
}
async function recentLogs(dataDir,maxBytes=128*1024){
 const secrets=await configurationSecrets(dataDir),directory=path.join(dataDir,'logs'),parts=[];
 for(const name of ['backend.log.2','backend.log.1','backend.log']){
  let file;try{file=await fs.open(path.join(directory,name),'r');const stat=await file.stat(),start=Math.max(0,stat.size-maxBytes),buffer=Buffer.alloc(Math.min(stat.size,maxBytes));await file.read(buffer,0,buffer.length,start);let raw=buffer.toString('utf8');if(start>0)raw=raw.includes('\n')?raw.slice(raw.indexOf('\n')+1):'';parts.push('--- '+name+' ---\n'+redact(raw,secrets));}catch(error){if(error.code!=='ENOENT')parts.push(name+'：无法读取');}finally{await file?.close();}
 }
 return parts.join('\n').slice(-maxBytes)||'暂无日志。';
}
module.exports={redact,recentLogs,configurationSecrets};
