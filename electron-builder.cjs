// 发布内容仅来自脚本生成的白名单副本；不扫描整个开发目录。
const path=require('node:path');
module.exports={
 appId:'IKUN.Translator',productName:'IKUN Translator',asar:true,compression:'normal',
 directories:{output:'release',buildResources:'build'},
 electronDist:path.dirname(require('electron')),npmRebuild:false,
 files:['electron/**/*.cjs','dist/**/*','build/icon.ico','assets/icons/*','package.json','!**/*.map','!node_modules/**/*'],
 extraResources:[{from:'resources',to:'.',filter:['backend/**/*','python-runtime/**/*','offline-assets/**/*','zotero-plugin/*.xpi','licenses/**/*','backend-manifest.json','runtime-integrity.json','python-packages.json','requirements-lock.txt','!**/__pycache__/**','!**/*.pyc','!**/pip-cache/**']},{from:'build/icon.ico',to:'icons/app.ico'}],
 extraFiles:[...['README.md','LICENSE','AGENTS.md'].map(file=>({from:file,to:file})),{from:'docs',to:'docs',filter:['**/*.md','images/*.png']},{from:'assets/icons/app-512.png',to:'assets/icons/app-512.png'}],
 win:{target:[{target:'nsis',arch:['x64']}],icon:'build/icon.ico',requestedExecutionLevel:'asInvoker'},
 // 发布脚本以单遍 zstd 归档直释并关闭冗余 CRC/updater 拷贝，此处保留回退配置与基础向导参数。
 nsis:{artifactName:'IKUN-Translator-Setup-${version}-${arch}.exe',oneClick:false,allowToChangeInstallationDirectory:true,perMachine:false,allowElevation:false,packElevateHelper:false,createDesktopShortcut:true,createStartMenuShortcut:true,shortcutName:'IKUN Translator',uninstallDisplayName:'IKUN Translator',runAfterFinish:false,deleteAppDataOnUninstall:false,include:'build/installer.nsh',installerIcon:'build/icon.ico',uninstallerIcon:'build/icon.ico',installerHeader:'build/installer-header.bmp',installerSidebar:'build/installer-sidebar.bmp',uninstallerSidebar:'build/installer-sidebar.bmp',installerLanguages:['zh_CN'],language:'2052',displayLanguageSelector:false,differentialPackage:false,useZip:true,warningsAsErrors:false},
 publish:null
};
