'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { shimmerCss } = require('./shimmer.cjs');
const { cloudPage, pageState: cloudState } = require('./cloudpage.cjs');
const { offlinePage, pageState: connectState } = require('./connect.cjs');
const { installPage, installState } = require('./install.cjs');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const decodePage = (dataUrl) => decodeURIComponent(dataUrl.split(',')[1]);

test('shimmerCss generates transform-veil CSS with reduced-motion fallback', () => {
  const css = shimmerCss({ duration: '3.2s', easing: 'ease-in-out' });
  assert.match(css, /@keyframes shim \{ from \{ transform:translateX\(-100%\) \} to \{ transform:translateX\(100%\) \} \}/);
  assert.match(css, /animation:shim 3\.2s ease-in-out infinite/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(css, /background-position/);
});

test('desktop standalone pages share the transform-veil shimmer without background-position keyframes', () => {
  const pages = [
    ['cloudpage.cjs', decodePage(cloudPage(cloudState({ step: 'checking' })))],
    ['connect.cjs', decodePage(offlinePage(connectState({ url: 'http://127.0.0.1:5270', reason: { kind: 'connecting' }, mac: true })))],
    ['install.cjs', decodePage(installPage(installState({ phase: 'installing' })))],
  ];
  for (const [name, html] of pages) {
    assert.match(html, /@keyframes shim \{ from \{ transform:translateX\(-100%\) \} to \{ transform:translateX\(100%\) \} \}/, name);
    assert.doesNotMatch(html, /background-position/, name);
  }
});

test('web shimmer CSS and boot page avoid animating background-position and split working status dots into SVGs', () => {
  for (const rel of ['web/css/motion.css', 'web/css/progress.css', 'web/css/working-line.css', 'web/index.html']) {
    assert.doesNotMatch(read(rel), /background-position/, rel);
  }
  assert.doesNotMatch(read('web/styles.css'), /voice-shimmer/);
  assert.match(read('web/index.html'), /\/\* __SHIMMER_CSS__ \*\//);
  assert.match(read('vite.config.ts'), /order:\s*'pre'/);
  assert.match(read('web/Chat.tsx'), /className="td-shimmer"/);
  assert.match(read('web/icons.tsx'), /className="rm-dots"/);
  assert.match(read('web/css/status-mark.css'), /\.rm-dots > svg/);
  assert.doesNotMatch(read('web/css/status-mark.css'), /transform-box:\s*fill-box/);
});
