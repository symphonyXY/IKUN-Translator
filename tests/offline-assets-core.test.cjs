const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const python = path.resolve(__dirname, '../resources/python-runtime/python.exe');

test('core CN/EN offline font warmup skips network for unbundled languages', () => {
  execFileSync(python, ['-I', '-B', path.join(__dirname, 'test_offline_assets_core.py')], {
    windowsHide: true,
    stdio: 'pipe',
  });
});
