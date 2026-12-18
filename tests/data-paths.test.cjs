const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const{dataPaths}=require('../electron/data-paths.cjs');
test('installed mode uses standard user data paths and qa mode isolates data directory',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ikun-paths-')),exe=path.join(dir,'IKUN Translator.exe'),app={isPackaged:true,getPath:()=>path.join(dir,'Roaming')},env={LOCALAPPDATA:path.join(dir,'Local'),IKUN_QA_DATA_DIR:path.join(dir,'QA')};
 try{
  const normal=dataPaths(app,env,exe,false);assert.equal(normal.dataDir,path.join(dir,'Local','IKUN Translator'));assert.equal(normal.preferencesDir,path.join(dir,'Roaming','IKUN Translator'));
  const isolated=dataPaths(app,env,exe,true);assert.equal(isolated.dataDir,path.join(dir,'QA','IKUN Translator'));assert.equal(isolated.preferencesDir,path.join(dir,'QA','IKUN Translator','preferences'));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
