// 验证论文工作台 WebContentsView 的 loopback 导航白名单、坐标校验与深浅色/护眼主题 CSS 生成。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildPaperThemeCss,
  resolveEffectiveTheme,
  isAllowedPaperNavigation,
  isSafeZoteroLink,
  sanitizeBounds,
} = require('../electron/desktop/paper-view.cjs');

test('isAllowedPaperNavigation strictly permits only matching local loopback paper routes', () => {
  assert.equal(isAllowedPaperNavigation('http://127.0.0.1:8890/paper', 8890), true);
  assert.equal(isAllowedPaperNavigation('http://127.0.0.1:8890/paper?job=123', 8890), true);
  assert.equal(isAllowedPaperNavigation('http://localhost:8890/api/omni-paper/result/1', 8890), true);
  assert.equal(isAllowedPaperNavigation('http://127.0.0.1:8890/translatedFile/a.pdf', 8890), true);
  assert.equal(isAllowedPaperNavigation('http://127.0.0.1:9999/paper', 8890), false);
  assert.equal(isAllowedPaperNavigation('http://127.0.0.1:8890/', 8890), false);
  assert.equal(isAllowedPaperNavigation('https://github.com/symphonyXY/IKUN-Translator', 8890), false);
  assert.equal(isAllowedPaperNavigation('file:///C:/Windows/win.ini', 8890), false);
  assert.equal(isAllowedPaperNavigation('javascript:alert(1)', 8890), false);
});

test('isSafeZoteroLink allows only strict zotero://select item links', () => {
  assert.equal(isSafeZoteroLink('zotero://select/library/items/ABCD1234'), true);
  assert.equal(isSafeZoteroLink('zotero://select/groups/123456/items/ZX98AB12'), true);
  assert.equal(isSafeZoteroLink('zotero://open-pdf/library/items/ABCD1234'), false);
  assert.equal(isSafeZoteroLink('zotero://select/library/items/../../bad'), false);
  assert.equal(isSafeZoteroLink('file:///C:/Windows/cmd.exe'), false);
});

test('sanitizeBounds rejects undersized, negative, or non-finite rectangles', () => {
  assert.deepEqual(sanitizeBounds({ x: 248.4, y: 112.6, width: 920.2, height: 610.7 }), {
    x: 248,
    y: 113,
    width: 920,
    height: 611,
  });
  assert.equal(sanitizeBounds({ x: 0, y: 0, width: 80, height: 600 }), null);
  assert.equal(sanitizeBounds({ x: -10, y: 20, width: 800, height: 600 }), null);
  assert.equal(sanitizeBounds({ x: 10, y: 20, width: Number.NaN, height: 600 }), null);
  assert.equal(sanitizeBounds(null), null);
});

test('resolveEffectiveTheme and buildPaperThemeCss follow light, dark, eyecare and accent palettes', () => {
  assert.equal(resolveEffectiveTheme({ theme: 'system' }, { dark: true }), 'dark');
  assert.equal(resolveEffectiveTheme({ theme: 'system' }, { dark: false }), 'light');
  assert.equal(resolveEffectiveTheme({ theme: 'eyecare' }, { dark: false }), 'eyecare');

  const darkBlue = buildPaperThemeCss('dark', 'blue');
  assert.match(darkBlue, /color-scheme:\s*dark/);
  assert.match(darkBlue, /--brand:\s*#2997FF/i);
  assert.match(darkBlue, /background:\s*#121214/i);

  const eyecareGraphite = buildPaperThemeCss('eyecare', 'graphite');
  assert.match(eyecareGraphite, /background:\s*#161618/i);
  assert.match(eyecareGraphite, /--brand:\s*#D4D2CD/i);

  const lightTeal = buildPaperThemeCss('light', 'teal');
  assert.match(lightTeal, /color-scheme:\s*light/);
  assert.match(lightTeal, /--brand:\s*#007A87/i);
});
