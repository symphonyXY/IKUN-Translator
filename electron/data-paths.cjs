// 统一使用安装版用户数据目录；QA 模式通过 IKUN_QA_DATA_DIR 隔离运行数据。
const path=require('node:path');
function dataPaths(app,env=process.env,_executable=process.execPath,qa=false){
 if(qa&&env.IKUN_QA_DATA_DIR){const dataDir=path.join(env.IKUN_QA_DATA_DIR,'IKUN Translator');return {dataDir,preferencesDir:path.join(dataDir,'preferences')};}
 return {dataDir:path.join(env.LOCALAPPDATA||app.getPath('appData'),'IKUN Translator'),preferencesDir:path.join(env.APPDATA||app.getPath('appData'),'IKUN Translator')};
}
module.exports={dataPaths};
