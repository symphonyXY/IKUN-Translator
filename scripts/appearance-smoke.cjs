// 实窗验收石墨配色、状态边框、菜单键盘/动作及 Windows 图标属性。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { DEV_APP_ID } = require('../electron/windows-branding.cjs');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, label) {
  for (let i = 0; i < 300; i++) {
    if (await check()) return;
    await wait(100);
  }
  throw Error('Timed out: ' + label);
}
module.exports = async ({ app, win, tray, trayPopup, updateSettings, sidecar, dataDir }) => {
  const report = { startedAt: new Date().toISOString(), checks: [], screenshots: [] };
  const js = (code) => win.webContents.executeJavaScript(code);
  const check = (name, detail) => {
    report.checks.push({ name, detail, passed: true });
    console.log('PASS', name);
  };
  async function screenshot(window, name) {
    const file = path.join(dataDir, name + '.png');
    fs.writeFileSync(file, (await window.webContents.capturePage()).toPNG());
    report.screenshots.push(file);
  }
  try {
    await until(() => sidecar.snapshot().status === 'running', 'engine');
    report.backend = sidecar.snapshot();
    await until(
      () =>
        js(
          "[...document.querySelectorAll('.status')].some(el => el.textContent.includes('Zotero') && !el.textContent.includes('检测中'))",
        ),
      'Zotero badge',
    );
    const identity = JSON.parse(
      (
        await promisify(execFile)(
          path.join(__dirname, '../resources/python-runtime/python.exe'),
          [
            '-I',
            '-B',
            path.join(__dirname, 'windows-icon-probe.py'),
            win.getNativeWindowHandle().readBigUInt64LE().toString(),
            path.join(__dirname, '../build/icon.ico'),
          ],
          { windowsHide: true, encoding: 'utf8' },
        )
      ).stdout,
    );
    assert.equal(identity.appId, DEV_APP_ID);
    assert.ok(identity.smallIcon && identity.largeIcon);
    assert.equal(identity.smallIconPixels.matchesBrandIcon, true);
    assert.equal(identity.largeIconPixels.matchesBrandIcon, true);
    assert.equal(identity.iconResource, path.join(__dirname, '../build/icon.ico') + ',0');
    check('开发版独立任务栏标识、真实 ICO 路径与大小图标句柄', identity);
    for (const theme of ['light', 'dark', 'eyecare']) {
      await updateSettings({ theme, palette: 'graphite', motion: 'off', glassOpacity: 50 });
      win.show();
      win.focus();
      await until(() => js(`document.documentElement.dataset.theme === '${theme}'`), 'theme');
      const colors = await js(`(() => {
        const root = getComputedStyle(document.documentElement);
        const badge = [...document.querySelectorAll('.status')].find(el => el.textContent.includes('Zotero'));
        const style = getComputedStyle(badge);
        return { accent: root.getPropertyValue('--accent').trim().toUpperCase(), panel: root.getPropertyValue('--surface-solid').trim().toUpperCase(),
          palette: document.documentElement.dataset.palette, border: style.borderTopWidth, borderStyle: style.borderTopStyle,
          badgeHeight: badge.getBoundingClientRect().height };
      })()`);
      assert.equal(colors.palette, 'graphite');
      assert.equal(
        colors.accent,
        theme === 'light' ? '#1D1D1F' : theme === 'dark' ? '#E5E5EA' : '#D4D2CD',
      );
      assert.equal(
        colors.panel === '#FFF' ? '#FFFFFF' : colors.panel,
        theme === 'light' ? '#FFFFFF' : theme === 'dark' ? '#1D1D20' : '#212124',
      );
      assert.ok(parseFloat(colors.border) > 0 && parseFloat(colors.border) <= 1.5);
      assert.equal(colors.borderStyle, 'solid');
      check(theme + ' Apple Liquid Glass 钛金石墨变量和 Zotero 状态边框', colors);
      await screenshot(win, 'overview-' + theme);
      // 模拟真正的托盘右击事件，展示生产使用的同一个浮层。
      tray.emit('right-click');
      await until(() => trayPopup.window?.isVisible(), 'tray popup');
      const menu = trayPopup.window;
      await until(
        () =>
          menu.webContents.executeJavaScript(
            'document.querySelectorAll("[role^=menuitem]").length === 6',
          ),
        'menu rows',
      );
      const layout = await menu.webContents.executeJavaScript(`(() => {
        const rows = [...document.querySelectorAll('.tray-menu-item')];
        return { theme: document.documentElement.dataset.theme, width: innerWidth,
          labels: rows.map(row => row.textContent.trim()),
          left: rows.map(row => row.querySelector('span').getBoundingClientRect().left),
          heights: rows.map(row => row.getBoundingClientRect().height),
          fits: document.querySelector('.tray-menu').getBoundingClientRect().bottom <= innerHeight,
          desktop: typeof window.desktop };
      })()`);
      assert.equal(layout.theme, theme);
      assert.equal(layout.desktop, 'undefined');
      assert.equal(new Set(layout.left).size, 1);
      assert.ok(layout.heights.every((height) => height === 36));
      assert.ok(layout.fits);
      await screenshot(menu, 'tray-' + theme);
      check(theme + ' 托盘菜单六项文字对齐、36px 行距和独立权限', layout);
      await menu.webContents.executeJavaScript(
        "document.querySelector('[data-action=open]').focus()",
      );
      menu.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Up' });
      menu.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Up' });
      await until(
        () =>
          menu.webContents.executeJavaScript("document.activeElement.dataset.action === 'quit'"),
        'keyboard wrap',
      );
      menu.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      menu.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
      await until(() => !menu.isVisible(), 'Escape');
      tray.emit('right-click');
      await until(() => menu.isVisible(), 'reopen');
      await menu.webContents.executeJavaScript(
        "document.querySelector('[data-action=open]').click()",
      );
      await until(() => win.isVisible() && !menu.isVisible(), 'open action');
      check(theme + ' 键盘循环、Escape 收起及打开主窗口动作');
    }
    // 验证强调色实时切换与自定义液态玻璃右键菜单
    await updateSettings({ theme: 'light', palette: 'blue', glassOpacity: 20 });
    await until(() => js("document.documentElement.dataset.palette === 'blue'"), 'blue palette');
    const blueAccent = await js("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase()");
    assert.equal(blueAccent, '#006CE0');
    await js("document.querySelector('main').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 220 }))");
    await until(() => js("document.querySelector('.context-menu') !== null"), 'custom context menu');
    await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    await until(() => js("document.querySelector('.context-menu') === null"), 'close context menu');
    check('系统强调色切换（苹果蓝）与液态玻璃自定义右键菜单', { blueAccent });
    await updateSettings({ theme: 'system', palette: 'graphite', glassOpacity: 50 });
    if (process.argv.includes('--interactive')) {
      await updateSettings({ theme: 'light' });
      win.show();
      win.focus();
      check('交互预览窗口保留 45 秒');
      await wait(45000);
    }
    report.passed = true;
  } catch (error) {
    report.passed = false;
    report.error = error.stack;
    console.error(error);
  }
  fs.writeFileSync(path.join(dataDir, 'appearance-smoke.json'), JSON.stringify(report, null, 2));
  app.quit();
};
