const fs=require('node:fs/promises');
const path=require('node:path');
// Only disposable scratch files. Models, fonts, translation database and PDFs are retained.
async function clearScratch(dataDir){
  const root=await fs.realpath(dataDir);let bytes=0,files=0;
  const target=path.resolve(root,'tmp');
  if(path.dirname(target)!==root)throw Error('缓存目录超出用户数据范围');
  async function remove(directory){
    const stat=await fs.lstat(directory);if(stat.isSymbolicLink())throw Error('缓存目录含链接，停止清理');
    const resolved=await fs.realpath(directory);
    if(resolved!==target&&!resolved.startsWith(target+path.sep))throw Error('缓存路径越界');
    for(const item of await fs.readdir(directory,{withFileTypes:true})){
      const file=path.join(directory,item.name);const info=await fs.lstat(file);
      if(info.isSymbolicLink())throw Error('缓存目录含链接，停止清理');
      if(info.isDirectory()){await remove(file);await fs.rmdir(file);}else if(info.isFile()){await fs.unlink(file);bytes+=info.size;files++;}
    }
  }
  try{await remove(target);}catch(error){if(error.code!=='ENOENT')throw error;}
  return {bytes,files};
}
module.exports={clearScratch};
