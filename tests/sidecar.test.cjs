const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { RotatingLog, redact } = require('../electron/sidecar.cjs');

test('redacts provider keys, bearer tokens and JSON credentials', () => {
  for (const text of ['openai_api_key = "hidden-secret"', 'Authorization: Bearer hidden-secret', '{"apiKey":"hidden-secret"}', 'sk-hidden-secret']) assert.ok(!redact(text).includes('hidden-secret'));
});
test('redacts credentials split across stdout chunks before disk write', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikun-log-test-'));
  const log = new RotatingLog(dir); const stream = new PassThrough(); log.capture(stream, 'test');
  stream.write('api_key = "hidden'); stream.write('-secret"\n'); stream.end();
  await new Promise(r => stream.on('end', r));
  assert.ok(!fs.readFileSync(log.file, 'utf8').includes('hidden-secret'));
});
