const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const python = path.join(root, 'resources', 'python-runtime', 'python.exe');
test('provider failure diagnostics: wrapped logs, recovered retry, concurrent tasks', {skip: !fs.existsSync(python)}, () => {
  const result = spawnSync(python, ['-I', '-B', path.join(__dirname, 'test_engine_errors.py')], {windowsHide:true,encoding:'utf8'});
  assert.equal(result.status, 0, result.stderr);
});
