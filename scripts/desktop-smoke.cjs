// 桌面启动验收：真实界面、白名单 IPC、引擎健康与截图，仅供命令行测试。
const fs = require('node:fs');
const path = require('node:path');
module.exports = async ({ app, win, sidecar, dataDir }) => {
  const report = { version: app.getVersion(), startedAt: new Date().toISOString() };
  try {
    for(let i=0;i<120&&sidecar.snapshot().status!=='running';i++) await new Promise(r=>setTimeout(r,500));
    await new Promise(r=>setTimeout(r,1000));
    report.state = sidecar.snapshot();
    report.text = await win.webContents.executeJavaScript('document.body.innerText');
    report.ipc = await win.webContents.executeJavaScript('window.desktop.getEngine()');
    report.activity = await win.webContents.executeJavaScript('window.desktop.getActivity()');
    report.visible = win.isVisible();
    report.passed = report.state.status==='running' && report.ipc.status==='running' && report.text.includes('引擎运行中') && report.text.includes(report.version) && report.visible && Array.isArray(report.activity.tasks) && !report.text.includes('等待连接');
    fs.writeFileSync(path.join(dataDir,'desktop-smoke.png'),(await win.webContents.capturePage()).toPNG());
  } catch(error) { report.error=String(error);report.passed=false; }
  fs.writeFileSync(path.join(dataDir,'desktop-smoke.json'),JSON.stringify(report,null,2));
  app.quit();
};
