// 为已离线准备好的 Python 运行库建立发布校验清单；不下载或安装任何资源。
import fs from 'node:fs/promises';import path from 'node:path';import {createRequire}from'node:module';
const require=createRequire(import.meta.url),{sha256}=require('../electron/environment/integrity.cjs');
const resources=path.resolve(import.meta.dirname,'../resources'),root=path.join(resources,'python-runtime'),files=[];
async function walk(directory){for(const entry of await fs.readdir(directory,{withFileTypes:true})){if(entry.name==='__pycache__'||entry.name.endsWith('.pyc'))continue;const file=path.join(directory,entry.name);if(entry.isDirectory())await walk(file);else if(entry.isFile()){const stat=await fs.stat(file);files.push({path:path.relative(root,file).replaceAll('\\','/'),size:stat.size,sha256:await sha256(file)});}}}
await walk(root);files.sort((a,b)=>a.path.localeCompare(b.path));await fs.writeFile(path.join(resources,'runtime-integrity.json'),JSON.stringify({python:'3.12',files},null,2)+'\n');console.log('Python 发布校验清单：'+files.length+' 个文件');
