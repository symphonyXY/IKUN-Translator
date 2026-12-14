const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { windowsBranding, APP_ID, DEV_APP_ID } = require('../electron/windows-branding.cjs');

test('Windows taskbar uses a physical icon and a quoted relaunch command', () => {
 const result = windowsBranding({ packaged: true, resourcesPath: 'C:/中文 路径/resources', appPath: 'C:/中文 路径/resources/app.asar', execPath: 'C:/中文 路径/IKUN Translator.exe' });
 assert.equal(result.appId, APP_ID);
 assert.equal(result.appIconPath, path.join('C:/中文 路径/resources', 'icons', 'app.ico'));
 assert.ok(!result.appIconPath.includes('.asar'));
 assert.equal(result.relaunchCommand, '"C:/中文 路径/IKUN Translator.exe"');
 const dev = windowsBranding({ packaged: false, appPath: 'C:/源码 目录', execPath: 'C:/Electron/electron.exe' });
 assert.equal(dev.appId, DEV_APP_ID);
 assert.notEqual(dev.appId, result.appId, 'Development Electron must not share the installed taskbar identity');
 assert.equal(dev.relaunchCommand, '"C:/Electron/electron.exe" "C:/源码 目录"');
});

test('main window loads the physical multi-resolution Windows ICO', () => {
 const { createMainWindow } = require('../electron/desktop/window.cjs');
 let options, details;
 class Window { constructor(value) { options = value; } setAppDetails(value) { details = value; } }
 const branding = windowsBranding({ packaged: true, resourcesPath: 'C:/软件/resources', execPath: 'C:/软件/IKUN Translator.exe' });
 createMainWindow({ BrowserWindow: Window, nativeMaterial: true, branding, appDirectory: 'C:/软件/resources/app.asar', runtime: { platform: 'win32' } });
 assert.equal(options.icon, branding.appIconPath);
 assert.ok(!options.icon.includes('.asar'));
 assert.equal(details, branding);
});

test('release filtering preserves executable dependencies, helpers, assets and licenses', async () => {
 const { includeRuntimePath } = await import('../scripts/runtime-filter.mjs');
 for (const file of ['python312.dll','Lib/site-packages/numpy/testing/__init__.py','Lib/site-packages/scipy/_lib/_testutils.py','Lib/site-packages/numpy/_core/_multiarray_umath.pyd','Lib/site-packages/pandas/_libs/tslibs/timestamps.pyd','Lib/site-packages/onnxruntime/capi/onnxruntime.dll','Lib/site-packages/gradio/templates/frontend/assets/index.js','Lib/site-packages/gradio/templates/frontend/assets/index.css','Lib/site-packages/pdf2zh_next-2.10.2.dist-info/licenses/LICENSE','Lib/site-packages/babeldoc/assets/metadata.json','Lib/site-packages/language_data/data/trie/test_data.json','Lib/site-packages/onnx/test/data/model.onnx']) assert.equal(includeRuntimePath(file), true, file);
 for (const file of ['Scripts','Scripts/ruff.exe','Lib/site-packages/numpy/_core/tests/test_numeric.py','Lib/site-packages/pandas/tests/io/data/test.csv','Lib/site-packages/scipy/optimize/tests/test_minimize.py','Lib/site-packages/gradio/templates/frontend/assets/index.js.map','Lib/site-packages/openai/__pycache__/__init__.pyc']) assert.equal(includeRuntimePath(file), false, file);
});
