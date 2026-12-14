const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const{dataPaths}=require('../electron/data-paths.cjs');
test('portable marker isolates all preferences and data, installed mode preserves existing paths',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ikun-paths-')),exe=path.join(dir,'IKUN Translator.exe'),app={isPackaged:true,getPath:()=>path.join(dir,'Roaming')},env={LOCALAPPDATA:path.join(dir,'Local')};
 try{
  const normal=dataPaths(app,env,exe);assert.equal(normal.dataDir,path.join(dir,'Local','IKUN Translator'));assert.equal(normal.preferencesDir,path.join(dir,'Roaming','IKUN Translator'));
  fs.writeFileSync(path.join(dir,'portable.flag'),'');const portable=dataPaths(app,env,exe);assert.equal(portable.dataDir,path.join(dir,'data'));assert.equal(portable.preferencesDir,path.join(dir,'data','preferences'));
  assert.equal(dataPaths({...app,isPackaged:false},env,exe).portable,false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
