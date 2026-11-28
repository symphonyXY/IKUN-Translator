// 系统通知及按需创建的开始菜单入口；初始化不写快捷方式。
const defaultFs = require('node:fs');
const path = require('node:path');
const { APP_ID, TOAST_CLSID } = require('../windows-branding.cjs');
function createNotifications({
  app,
  shell,
  Notification,
  settings,
  branding,
  qa,
  portable,
  showMain,
  errorNotice,
  isQuitting,
  runtime = process,
  fs = defaultFs,
}) {
  const notifications = new Set();
  function ensureNotificationShortcut() {
    if (qa || !app.isPackaged || portable) return;
    const relative = path.join(
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'IKUN Translator.lnk',
    );
    const shortcut = path.join(app.getPath('appData'), relative);
    const common = runtime.env.ProgramData && path.join(runtime.env.ProgramData, relative);
    if (fs.existsSync(shortcut) || (common && fs.existsSync(common))) return;
    try {
      fs.mkdirSync(path.dirname(shortcut), { recursive: true });
      if (
        !shell.writeShortcutLink(shortcut, 'create', {
          target: runtime.execPath,
          cwd: path.dirname(runtime.execPath),
          args: '',
          description: 'IKUN Translator',
          icon: branding.appIconPath,
          iconIndex: 0,
          appUserModelId: APP_ID,
          toastActivatorClsid: TOAST_CLSID,
        })
      )
        errorNotice('无法创建通知快捷方式，Toast 可能不可用');
    } catch (error) {
      errorNotice('无法创建通知快捷方式：' + String(error));
    }
  }
  function notify(task, preview = false) {
    if (!settings.snapshot().notifications || !Notification.isSupported() || isQuitting())
      return null;
    if (!preview && !['success', 'failed', 'interrupted'].includes(task.status)) return null;
    ensureNotificationShortcut();
    const success = task.status === 'success';
    const notification = new Notification({
      title: preview ? 'IKUN Translator · 预览完成' : success ? '文献翻译完成' : '文献翻译未完成',
      body: `${task.fileName}\n${success ? '点击查看译文记录' : task.message || '打开任务记录查看详情'}`,
      icon: path.join(app.getAppPath(), 'assets/icons/app-512.png'),
      timeoutType: 'default',
    });
    notifications.add(notification);
    notification.on('click', () => showMain(preview ? 'preview' : task.taskId));
    notification.on('failed', (_event, error) => {
      errorNotice('系统通知未能显示：' + error);
      notifications.delete(notification);
    });
    notification.on('close', () => notifications.delete(notification));
    notification.show();
    return notification;
  }

  function closeNotifications() {
    for (const notification of notifications) notification.close();
    notifications.clear();
  }
  return { notify, ensureShortcut: ensureNotificationShortcut, closeNotifications };
}
module.exports = { createNotifications };
