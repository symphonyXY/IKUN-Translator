// 安装版沿用已有用户配置；portable.flag 让所有运行数据随绿色包移动。
const fs=require('node:fs');const path=require('node:path');
function dataPaths(app,env=process.env,executable=process.execPath,qa=false){
 const portable=app.isPackaged&&fs.existsSync(path.join(path.dirname(executable),'portable.flag'));
 if(portable){const dataDir=path.join(path.dirname(executable),'data');return {portable,dataDir,preferencesDir:path.join(dataDir,'preferences')};}
 if(qa&&env.IKUN_QA_DATA_DIR){const dataDir=path.join(env.IKUN_QA_DATA_DIR,'IKUN Translator');return {portable:false,dataDir,preferencesDir:path.join(dataDir,'preferences')};}
 return {portable:false,dataDir:path.join(env.LOCALAPPDATA||app.getPath('appData'),'IKUN Translator'),preferencesDir:path.join(app.getPath('appData'),'IKUN Translator')};
}
module.exports={dataPaths};
