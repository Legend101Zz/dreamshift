// Sidebar fold glide lifecycle (web/sideglide.ts) and CSS regression checks (web/css/sidebar-toggle.css) (#7572).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SIDE_GLIDE_FALLBACK_MS, createSideGlide, estimateOpenSideWidth, type TransitionLikeEvent } from './sideglide.ts';

function fakeDom(initialWidth: number, rootSideW = '', viewportWidth = 1440) {
  const listeners = new Map<string, Set<(e: TransitionLikeEvent) => void>>();
  const app = {
    addEventListener(type: string, fn: (e: TransitionLikeEvent) => void) {
      let set = listeners.get(type);
      if (!set) listeners.set(type, (set = new Set()));
      set.add(fn);
    },
    removeEventListener(type: string, fn: (e: TransitionLikeEvent) => void) {
      listeners.get(type)?.delete(fn);
    },
    emit(type: string, e: TransitionLikeEvent) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(e);
    },
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0;
    },
  };
  const bodyClasses = new Set<string>();
  let glideWidth: string | null = '999px';
  let sideW = initialWidth;
  let nextTimerId = 1;
  const timers = new Map<number, { fn: () => void; ms: number }>();

  const glide = createSideGlide({
    app: () => app,
    sideWidth: () => sideW,
    openTargetWidth: () => estimateOpenSideWidth(rootSideW, viewportWidth),
    setGlideWidth: (px) => {
      glideWidth = px;
    },
    toggleBodyClass: (name, on) => {
      if (on) bodyClasses.add(name);
      else bodyClasses.delete(name);
    },
    setTimer: (fn, ms) => {
      const id = nextTimerId++;
      timers.set(id, { fn, ms });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: (id) => {
      timers.delete(id as unknown as number);
    },
  });

  return {
    app,
    bodyClasses,
    timers,
    glide,
    getGlideWidth: () => glideWidth,
    setSideWidth: (w: number) => {
      sideW = w;
    },
  };
}

test('sideGlide ends on .app grid-template-columns transitionend and ignores unrelated events', () => {
  const d = fakeDom(304);
  d.glide();
  assert.equal(d.getGlideWidth(), '304px');
  assert.equal(d.bodyClasses.has('side-anim'), true);
  assert.equal(d.bodyClasses.has('side-narrow-250'), false);
  assert.equal(d.bodyClasses.has('side-narrow-220'), false);
  assert.equal(d.app.listenerCount('transitionend'), 1);

  // A child element or unrelated property must not prematurely end side-anim.
  d.app.emit('transitionend', { target: {}, propertyName: 'grid-template-columns' });
  d.app.emit('transitionend', { target: d.app, propertyName: 'padding-left' });
  assert.equal(d.bodyClasses.has('side-anim'), true);

  // The grid track transition ending on .app clears side-anim, listeners, and fallback timer.
  d.app.emit('transitionend', { target: d.app, propertyName: 'grid-template-columns' });
  assert.equal(d.bodyClasses.has('side-anim'), false);
  assert.equal(d.app.listenerCount('transitionend'), 0);
  assert.equal(d.app.listenerCount('transitioncancel'), 0);
  assert.equal(d.timers.size, 0);
});

test('fallback timer clears side-anim after SIDE_GLIDE_FALLBACK_MS when no transitionend fires', () => {
  const d = fakeDom(304);
  d.glide();
  assert.equal(d.timers.size, 1);
  const [entry] = [...d.timers.values()];
  assert.equal(entry.ms, SIDE_GLIDE_FALLBACK_MS);
  assert.ok(entry.ms >= 450, 'fallback should leave headroom past the 280 ms transition on slow frames');

  entry.fn();
  assert.equal(d.bodyClasses.has('side-anim'), false);
  assert.equal(d.app.listenerCount('transitionend'), 0);
});

test('rapid double toggle replaces previous listener and timer cleanly', () => {
  const d = fakeDom(304);
  d.glide();
  const [firstId] = [...d.timers.keys()];
  d.setSideWidth(120);
  d.glide();
  assert.equal(d.timers.has(firstId), false, 'previous fallback timer cancelled');
  assert.equal(d.timers.size, 1);
  assert.equal(d.app.listenerCount('transitionend'), 1);
  assert.equal(d.bodyClasses.has('side-anim'), true);

  d.app.emit('transitioncancel', { target: d.app, propertyName: 'grid-template-columns' });
  assert.equal(d.bodyClasses.has('side-anim'), false);
});

test('opening from collapsed clears stale --side-glide-w and preserves narrow classes when target is narrow', () => {
  const normal = fakeDom(0, '', 1440);
  normal.glide();
  assert.equal(normal.getGlideWidth(), null, 'stale --side-glide-w cleared on collapsed open');
  assert.equal(normal.bodyClasses.has('side-narrow-250'), false);
  assert.equal(normal.bodyClasses.has('side-narrow-220'), false);

  const narrow = fakeDom(0, '210px', 1440);
  narrow.glide();
  assert.equal(narrow.getGlideWidth(), null);
  assert.equal(narrow.bodyClasses.has('side-narrow-250'), true);
  assert.equal(narrow.bodyClasses.has('side-narrow-220'), true);

  const closingNarrow = fakeDom(215, '215px', 1440);
  closingNarrow.glide();
  assert.equal(closingNarrow.getGlideWidth(), '215px');
  assert.equal(closingNarrow.bodyClasses.has('side-narrow-250'), true);
  assert.equal(closingNarrow.bodyClasses.has('side-narrow-220'), true);
  closingNarrow.app.emit('transitionend', { target: closingNarrow.app, propertyName: 'grid-template-columns' });
  assert.equal(closingNarrow.bodyClasses.has('side-narrow-250'), false);
  assert.equal(closingNarrow.bodyClasses.has('side-narrow-220'), false);
});

test('sidebar-toggle.css guards container queries, keeps minmax() in split view, and transitions bots-board-head', () => {
  const css = fs.readFileSync(path.resolve(import.meta.dirname, 'css', 'sidebar-toggle.css'), 'utf8');
  // Split view collapsed state must keep minmax() on track 1 so grid-template-columns interpolates smoothly.
  assert.match(css, /\.app\.side-off\.with-split\s*\{\s*grid-template-columns:\s*minmax\(0,\s*0px\)/);
  // Both narrow-sidebar @container blocks must guard against body.side-anim so mid-glide width changes never snap.
  const blocks = [...css.matchAll(/@container\s+side\s*\([^)]+\)\s*\{([^}]+)\}/g)];
  assert.equal(blocks.length, 2);
  for (const [, inner] of blocks) {
    for (const line of inner.split('\n').map((l) => l.trim()).filter(Boolean)) {
      assert.match(line, /^body:not\(\.side-anim\)/, `expected body:not(.side-anim) guard on: ${line}`);
    }
  }
  // Bots board header margin-top transitions with the sidebar glide.
  assert.match(css, /body\.side-anim\s+\.app:not\(\.phone\)\s+\.bots-board-head\s*\{[^}]*transition:\s*margin-top\s+280ms/);
});
