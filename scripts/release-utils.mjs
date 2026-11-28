// 发布脚本共用的进程、哈希与目录边界工具。
import fs from'node:fs/promises';import path from'node:path';import{spawn}from'node:child_process';import{createHash}from'node:crypto';import{createReadStream}from'node:fs';
export const root=path.resolve(import.meta.dirname,'..');
export async function run(command,args,options={}){return new Promise((resolve,reject)=>{const child=spawn(command,args,{cwd:root,windowsHide:true,stdio:'inherit',...options});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error(`${path.basename(command)} exited ${code}`)));});}
export async function hash(file){const h=createHash('sha256');for await(const bytes of createReadStream(file))h.update(bytes);return h.digest('hex');}
export async function walk(dir){const result=[];for(const item of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isSymbolicLink())throw Error('发布不接受符号链接：'+file);if(item.isDirectory())result.push(...await walk(file));else result.push(file);}return result;}
export async function removeOwned(dir,parent,prefix){const resolved=path.resolve(dir);if(path.dirname(resolved)!==path.resolve(parent)||!path.basename(resolved).startsWith(prefix))throw Error('清理目录边界不符：'+dir);await fs.rm(resolved,{recursive:true,force:true});}
export {reusableScripts} from './release/manifest.mjs';
