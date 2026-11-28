// 复用已内置、已校验的思源黑体作为界面离线后备字体；不请求网络。
import fs from'node:fs/promises';import path from'node:path';import{root,hash}from'./release-utils.mjs';
const name='SourceHanSansCN-Regular.ttf',relative='.cache/babeldoc/fonts/'+name;
const directory=path.join(root,'resources/offline-assets'),manifest=JSON.parse(await fs.readFile(path.join(directory,'manifest.json'),'utf8'));
const entry=manifest.files.find(x=>x.path.replaceAll('\\','/')===relative),source=path.join(directory,'home',relative);
if(!entry||await hash(source)!==entry.sha256)throw Error('离线界面字体缺失或校验失败');
const output=path.join(root,'public/assets/fonts');await fs.mkdir(output,{recursive:true});await fs.copyFile(source,path.join(output,name));
