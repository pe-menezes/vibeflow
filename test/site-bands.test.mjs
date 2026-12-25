// Checks on the bands (site/src/lib/bands.js) of the hero (Hero.astro) and of the first window of the
// pipeline scene (HowItWorks.astro, whose own checks are in site-pipeline.test.mjs), with no build:
//
// * the geometry, by property: at any window width, instant and pointer the bands do not touch, do
//   not get thin, do not reach the title and are not cut at the foot, and from the rows on every
//   edge is still, at its row; those of the window never leave it empty, and reach its edge as its
//   rows once they are in line;
// * createBands() against a stand-in browser: each band ends exactly at its row, wherever the CSS
//   puts it, the last one takes the accent, the text waits for its band, who asks for less motion
//   gets one still frame, and nothing here needs an observer;
// * createWindow() there too: it glides to how far into line it is told, and stops where it should;
// * the component: the rows sit in the columns of the call, and until the script draws, or without
//   it, the CSS paints straight bands with the same tokens, so the text is never on nothing.
//
// Inputs come from a seeded generator written here, so every run sees the same cases and no case is
// picked by hand. The oracles are written in this file, not imported from the module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENTRANCE, SPARE, TEXT_AT, createBands, createWindow, edgeY, frontAt, looseness, windowEdgeY, windowLooseness } from '../site/src/lib/bands.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hero = readFileSync(join(root, 'site/src/components/Hero.astro'), 'utf8');
const style = /<style>([\s\S]*?)<\/style>/.exec(hero)[1].replace(/\/\*[\s\S]*?\*\//g, '');

// mulberry32: the test's own generator.
function generator(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function cases(seed, count, build) {
  const r = generator(seed);
  const between = (lo, hi) => lo + (hi - lo) * r();
  return Array.from({ length: count }, () => build({ r, between }));
}

// The stage the CSS of Hero.astro lays out in a window of this width, worked out here by hand: the
// page column of 1180px with its padding, the two columns of the call from 980px on, half of the
// window under it and more than half under 640px.
const between = (lo, v, hi) => Math.min(hi, Math.max(lo, v));
function stageFor(width) {
  const page = Math.min(width, 1180);
  const pad = width >= 720 ? 40 : 16;
  const left = (width - page) / 2 + pad;
  const right = (width + page) / 2 - pad;
  const column = width >= 980 ? left + (right - left - 64) * 0.65 + 64 : width * (width >= 640 ? 0.5 : 0.385);
  return {
    width,
    column,
    end: right,
    top: between(38, width * 0.035, 56),
    row: between(36, width * 0.029, 46),
    gap: between(8, width * 0.0072, 12),
    rows: 6,
  };
}
const stack = (s) => s.rows * s.row + (s.rows - 1) * s.gap;
// Where the canvas ends: the padding under the rows, and the 64px it goes past the block.
const canvasFoot = (s) => s.top + stack(s) + between(30, s.width * 0.03, 46) + 64;
// The rest place of every edge, top and foot of each row, from the top of the first row.
const edges = (s) => Array.from({ length: s.rows }, (_, i) => [i * (s.row + s.gap), i * (s.row + s.gap) + s.row]);

// Windows from the smallest phone to a 4K screen, most of them small; an instant; and, half of the
// time, a pointer near the point looked at.
const moments = (seed, count) => cases(seed, count, ({ r, between: any }) => {
  const s = stageFor(320 + r() * r() * 3520);
  const x = any(-4, s.column);
  return { s, x, t: any(0, 3600), lens: r() < 0.5 ? null : { x: x + any(-150, 150), y: any(0, canvasFoot(s)), pull: r() }, any };
});

test('the bands never touch, never get thin, never reach the title and are never cut at the foot', () => {
  for (const { s, x, t, lens } of moments(1, 40000)) {
    const at = `width ${s.width.toFixed(0)}, x ${x.toFixed(0)}, t ${t.toFixed(1)}`;
    let above = null;
    for (const [top, foot] of edges(s)) {
      const a = edgeY(s, top, x, t, lens);
      const b = edgeY(s, foot, x, t, lens);
      if (above === null) assert.ok(a >= 14, `the first band goes up to ${a.toFixed(1)}px of the title: ${at}`);
      else assert.ok(a - above >= 2, `${(a - above).toFixed(1)}px between two bands: ${at}`);
      assert.ok(b - a >= 10, `a band ${(b - a).toFixed(1)}px thick: ${at}`);
      above = b;
    }
    assert.ok(above <= canvasFoot(s), `the last band is cut at the foot of the canvas: ${at}`);
  }
});

test('from the rows on every edge is still, at its row, at any time and pointer', () => {
  for (const { s, t, lens, any } of moments(2, 2000)) {
    for (const x of [s.column, any(s.column, s.end), s.end]) {
      for (const v of edges(s).flat()) assert.equal(edgeY(s, v, x, t, lens), s.top + v, `x ${x} of a column at ${s.column}`);
    }
  }
});

test('the bands calm down towards the rows and never loosen again, with no step and no kink on the way', () => {
  for (const { s, t } of moments(3, 1500)) {
    assert.equal(looseness(s, 0), 1, 'loose at the left edge');
    assert.equal(looseness(s, s.column), 0, 'in order at the rows');
    let before = 1;
    for (let k = 0; k <= 60; k += 1) {
      const x = (s.column * k) / 60;
      const now = looseness(s, x);
      assert.ok(now >= 0 && now <= before, `looser at ${x.toFixed(0)} than before it`);
      before = now;
      // An edge climbs or falls less than 2px for each px to the right, so half a px on it moved
      // less than one: a step or a kink would not fit.
      const v = stack(s) * (k / 60);
      const rise = Math.abs(edgeY(s, v, x + 0.5, t) - edgeY(s, v, x, t));
      assert.ok(rise < 1, `the edge jumps ${rise.toFixed(2)}px at x ${x.toFixed(0)}, width ${s.width.toFixed(0)}`);
    }
    // It meets the row flat.
    const last = Math.abs(edgeY(s, 0, s.column - 1, t) - (s.top));
    assert.ok(last < 0.05, `the band reaches its row ${last.toFixed(3)}px off`);
  }
});

test('the loose side does wave: every edge goes well above and well below its place', () => {
  for (const { s } of moments(4, 60)) {
    for (const v of [0, stack(s) / 2, stack(s)]) {
      const moves = Array.from({ length: 400 }, (_, i) => edgeY(s, v, s.column * 0.1, i * 0.37) - s.top - v);
      assert.ok(Math.max(...moves) > 18, `goes down ${Math.max(...moves).toFixed(1)}px at most, width ${s.width.toFixed(0)}`);
      assert.ok(Math.min(...moves) < -18, `goes up ${(-Math.min(...moves)).toFixed(1)}px at most, width ${s.width.toFixed(0)}`);
    }
  }
});

test('the pointer pushes a loose edge away from it, by its pull, and a lens with no pull changes nothing', () => {
  for (const { s, t, any } of moments(5, 2000)) {
    const x = any(0, s.column * 0.15);
    const v = any(stack(s) * 0.3, stack(s));
    const y = edgeY(s, v, x, t);
    assert.equal(edgeY(s, v, x, t, { x, y: y - 20, pull: 0 }), y);
    const under = [0.5, 1].map((pull) => edgeY(s, v, x, t, { x, y: y - 20, pull }) - y);
    assert.ok(under[0] > 0 && under[1] > under[0], 'a pointer above pushes the edge down, more with more pull');
    assert.ok(edgeY(s, v, x, t, { x, y: y + 20, pull: 1 }) < y, 'a pointer below pushes it up');
  }
});

test('the front of the bands starts at the left, never goes back and ends at the end of the rows', () => {
  assert.equal(frontAt(0), 0);
  for (const t of [ENTRANCE, ENTRANCE + 1, 1e6]) assert.equal(frontAt(t), 1);
  let before = 0;
  for (const t of cases(6, 500, (g) => g.between(0, ENTRANCE)).sort((a, b) => a - b)) {
    assert.ok(frontAt(t) >= before && frontAt(t) <= 1);
    before = frontAt(t);
  }
  // When the text starts to show, the front is already in the rows.
  for (const { s } of moments(7, 300)) {
    assert.ok(frontAt(TEXT_AT) * s.end > s.column, `the text shows before its band, width ${s.width.toFixed(0)}`);
  }
});

// The first window of the pipeline scene on a screen of this width, with a band of this height, as
// the CSS of HowItWorks.astro lays it out, worked out here by hand: the page column of 1180px with
// its padding, four columns with 24px between them from 860px on, each window running on to a row
// gap of the next one, and a canvas from 64px before it or, past the page column, from the edge.
function windowFor(width, height) {
  const inner = Math.min(width, 1180) - 2 * (width >= 720 ? 40 : 16);
  const gap = between(6, width * 0.008, 11);
  const apart = width >= 860 ? 24 : gap;
  const own = (inner - 3 * apart) / 4 + apart - gap;
  const column = 64 + Math.max(0, (width - 1180) / 2);
  return { width: column + own, column, end: column + own, top: 0, row: (height - 5 * gap) / 6, gap, rows: 6 };
}
// Any screen, with the band as tall as the scene lets it be there, how far into line the bands are
// (all or nothing, one time in five) and, half of the time, a pointer near the point looked at.
const windowMoments = (seed, count) => cases(seed, count, ({ r, between: any }) => {
  const width = 320 + r() * r() * 3520;
  const height = width >= 860 ? any(150, 336) : any(180, 320);
  const s = windowFor(width, height);
  const x = any(-4, s.width);
  const calm = r() < 0.2 ? Math.round(r()) : r();
  const lens = r() < 0.5 ? null : { x: x + any(-150, 150), y: any(0, height), pull: r() };
  return { s, x, height, calm, t: any(0, 3600), lens, at: `screen ${width.toFixed(0)}, band ${height.toFixed(0)}, x ${x.toFixed(0)}, calm ${calm.toFixed(2)}` };
});

test('the waves of the window never touch, never get thin and never leave it empty', () => {
  for (const { s, x, height, calm, t, lens, at } of windowMoments(21, 40000)) {
    const y = (v) => windowEdgeY(s, v, x, t, calm, lens);
    let above = null;
    for (let i = -SPARE; i < s.rows + SPARE; i += 1) {
      const top = i * (s.row + s.gap);
      const [a, b] = [y(top), y(top + s.row)];
      if (above === null) assert.ok(a < -20, `the first band starts at ${a.toFixed(0)}px of the window: ${at}`);
      else assert.ok(a - above > 0.45 * s.gap, `${(a - above).toFixed(1)}px of the ${s.gap.toFixed(1)}px between two bands: ${at}`);
      assert.ok(b - a > 0.45 * s.row, `a band ${(b - a).toFixed(1)}px thick, of ${s.row.toFixed(1)}px: ${at}`);
      above = b;
    }
    assert.ok(above > height + 20, `the last band ends at ${above.toFixed(0)}px of the ${height.toFixed(0)}px of the window: ${at}`);
  }
});

test('in line, the bands reach the edge of the window as its rows, still; loose, they wave there, and at the left always', () => {
  for (const { s, t, lens, height } of windowMoments(22, 1500)) {
    for (const v of [0, s.row, s.row + s.gap, height]) {
      for (const x of [s.width - 0.19 * Math.min(350, s.width), s.width]) assert.equal(windowEdgeY(s, v, x, t, 1, lens), v, `x ${x} of ${s.width}`);
    }
  }
  for (const { s, height } of windowMoments(23, 60)) {
    for (const [x, calm, least] of [[s.width, 0, 12], [0, 0, 18], [0, 1, 18]]) {
      const moves = Array.from({ length: 400 }, (_, i) => windowEdgeY(s, height / 2, x, i * 0.37, calm) - height / 2);
      assert.ok(Math.max(...moves) > least && Math.min(...moves) < -least, `at x ${x.toFixed(0)}, calm ${calm}: ${Math.min(...moves).toFixed(1)} to ${Math.max(...moves).toFixed(1)}`);
    }
  }
});

test('the pointer pushes what is loose in the window, away from it and by its pull', () => {
  for (const { s, t, calm, height } of windowMoments(25, 1500)) {
    const [x, v] = [0, height * 0.6];
    const y = windowEdgeY(s, v, x, t, calm);
    assert.equal(windowEdgeY(s, v, x, t, calm, { x, y: y - 20, pull: 0 }), y);
    const under = [0.5, 1].map((pull) => windowEdgeY(s, v, x, t, calm, { x, y: y - 20, pull }) - y);
    assert.ok(under[0] > 0 && under[1] > under[0], 'a pointer above pushes the edge down, more with more pull');
    assert.ok(windowEdgeY(s, v, x, t, calm, { x, y: y + 20, pull: 1 }) < y, 'a pointer below pushes it up');
  }
  // As much as the band is loose there, so the push fades on the way to the rows.
  for (const { s, x, t, calm, lens, height, at } of windowMoments(26, 4000)) {
    if (!lens) continue;
    const pushed = Math.abs(windowEdgeY(s, height / 2, x, t, calm, lens) - windowEdgeY(s, height / 2, x, t, calm));
    assert.ok(pushed <= 30 * windowLooseness(s, x, calm) + 1e-9, `pushed ${pushed.toFixed(1)}px: ${at}`);
  }
});

test('the bands of the window only calm down, along it and as they are told to, with no step on the way', () => {
  for (const { s, calm } of windowMoments(24, 1500)) {
    assert.equal(windowLooseness(s, 0, calm), 1, 'loose at the left edge');
    let before = 1;
    for (let k = 0; k <= 60; k += 1) {
      const x = (s.width * k) / 60;
      const now = windowLooseness(s, x, calm);
      assert.ok(now >= -1e-12 && now <= before + 1e-12, `${now} at ${x.toFixed(0)}, after ${before}`);
      assert.ok(windowLooseness(s, x, Math.min(1, calm + 0.05)) <= now + 1e-12, `looser at ${x.toFixed(0)} when more in line`);
      assert.ok(Math.abs(windowLooseness(s, x + 0.5, calm) - now) < 0.015, `a step at ${x.toFixed(0)} of ${s.width.toFixed(0)}`);
      before = now;
    }
  }
});

// ---------------------------------------------------------------------------------------------
// createBands() and createWindow() against a stand-in browser, with or without each observer.

// A canvas of 1000 x 420 that starts at (80, 100) of the window, and rows laid out in it: where
// they start and end and where the first one is, in px of the canvas.
const AREA = { left: 80, top: 100, width: 1000, height: 420 };
const rowsAt = (left, right, top, height, gap, count) => Array.from({ length: count }, (_, i) => {
  const t = AREA.top + top + i * (height + gap);
  return { left: AREA.left + left, right: AREA.left + right, top: t, bottom: t + height, width: right - left, height };
});

function browser({ rows = rowsAt(600, 960, 40, 40, 10, 6), reduced = false, observers = true, context = true } = {}) {
  const frames = [];
  const listeners = { window: {}, root: {} };
  const on = (where) => (type, fn) => { (listeners[where][type] ??= []).push(fn); };
  const watchers = { resize: [], seen: [], theme: [] };
  const observer = (list) => class {
    constructor(fn) { this.fn = fn; }
    observe() { list.push(this.fn); }
    disconnect() {}
  };
  // What is on the canvas: the closed shapes filled since the last time it was cleared.
  let shapes = [];
  let path = [];
  let clock = 0;
  const canvas = {
    set width(v) { this.w = v; shapes = []; },
    get width() { return this.w; },
    height: 0,
    getBoundingClientRect: () => ({ ...AREA, right: AREA.left + AREA.width, bottom: AREA.top + AREA.height }),
    getContext: () => (context ? ctx : null),
  };
  const ctx = {
    fillStyle: '',
    setTransform() {},
    clearRect() { shapes = []; },
    beginPath() { path = []; },
    moveTo(x, y) { path.push([x, y]); },
    lineTo(x, y) { path.push([x, y]); },
    arcTo(x, y) { path.push([x, y]); },
    closePath() {},
    fill() { shapes.push({ color: ctx.fillStyle, points: path }); },
  };
  const tokens = { '--ink': '#111111', '--accent': '#3d1f8c' };
  const shell = {};
  const rootEl = {
    dataset: {},
    querySelector: (sel) => (sel === 'canvas' ? canvas : null),
    querySelectorAll: (sel) => (sel === '[data-band]' ? rows.map((_, i) => ({ getBoundingClientRect: () => rows[i] })) : []),
    closest: (sel) => (sel === '[data-gx-acento]' ? shell : null),
    addEventListener: on('root'),
  };
  const globals = {
    window: { devicePixelRatio: 2, addEventListener: on('window') },
    document: { documentElement: {} },
    matchMedia: (query) => ({ matches: /reduced-motion/.test(query) && reduced, addEventListener() {} }),
    getComputedStyle: (el) => ({ getPropertyValue: (name) => (el === shell ? tokens[name] ?? '' : '') }),
    requestAnimationFrame: (fn) => frames.push(fn),
    performance: { now: () => clock },
    MutationObserver: observer(watchers.theme),
    ResizeObserver: observers ? observer(watchers.resize) : undefined,
    IntersectionObserver: observers ? observer(watchers.seen) : undefined,
  };
  const saved = Object.fromEntries(Object.keys(globals).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  return {
    root: rootEl,
    canvas,
    tokens,
    watchers,
    get shapes() { return shapes; },
    get pending() { return frames.length; },
    // One round of the frames asked for, at this instant (a running loop asks for the next one).
    frame(ms) {
      clock = ms;
      frames.splice(0).forEach((fn) => fn(ms));
    },
    fire: (where, type, event) => (listeners[where][type] ?? []).forEach((fn) => fn(event)),
    move(to) { rows = to; },
    restore() {
      for (const [k, d] of Object.entries(saved)) {
        if (d) Object.defineProperty(globalThis, k, d);
        else delete globalThis[k];
      }
    },
  };
}
const withBrowser = (options, run) => {
  const b = browser(options);
  try {
    return run(b);
  } finally {
    b.restore();
  }
};
const right = (shape) => Math.max(...shape.points.map(([x]) => x));
// The box of a shape from this x on.
function boxFrom(shape, x) {
  const ys = shape.points.filter(([px]) => px >= x).map(([, y]) => y);
  return [Math.min(...ys), Math.max(...ys)];
}

test('each band ends exactly at its row, wherever the CSS puts the rows, and the last one takes the accent', () => {
  for (const { rows, r } of cases(8, 40, ({ r, between: any }) => {
    const left = any(150, 700);
    return { rows: rowsAt(left, any(left + 120, 1000), any(38, 60), any(30, 46), any(6, 12), 1 + Math.floor(any(1, 8))), r };
  })) {
    withBrowser({ rows }, (b) => {
      createBands(b.root);
      b.frame(10);
      b.frame(10 + ENTRANCE * 1000 + r() * 1e5);
      assert.equal(b.shapes.length, rows.length, 'one band for each row');
      b.shapes.forEach((shape, i) => {
        const row = rows[i];
        assert.equal(shape.color, i === rows.length - 1 ? b.tokens['--accent'] : b.tokens['--ink'], `the colour of band ${i}`);
        assert.ok(Math.abs(right(shape) - (row.right - AREA.left)) < 1e-9, `band ${i} ends at the end of its row`);
        const [top, foot] = boxFrom(shape, row.left - AREA.left);
        assert.ok(Math.abs(top - (row.top - AREA.top)) < 1e-9 && Math.abs(foot - (row.bottom - AREA.top)) < 1e-9, `band ${i} covers its row, top to foot`);
        assert.ok(Math.min(...shape.points.map(([x]) => x)) < 0, `band ${i} comes from the edge of the screen`);
      });
    });
  }
});

test('the bands come in from the left and the text waits for them; the clock starts on the first frame', () => {
  withBrowser({}, (b) => {
    createBands(b.root);
    assert.equal(b.root.dataset.bandsOn, 'coming', 'the straight bands of the CSS leave at once');
    assert.ok(b.shapes.every((s) => right(s) <= 0), 'nothing drawn yet');
    // A page opened in the background gets its first frame late: the bands still come in from the start.
    const first = 60000;
    b.frame(first);
    assert.ok(b.shapes.every((s) => right(s) <= 0), 'the first frame is the start');
    let before = 0;
    for (let ms = 50; ms <= ENTRANCE * 1000 + 50; ms += 50) {
      b.frame(first + ms);
      const now = right(b.shapes[0]);
      assert.ok(now >= before, 'the front goes back');
      before = now;
      assert.equal(b.root.dataset.bandsOn, ms / 1000 > TEXT_AT ? 'in' : 'coming', `the text at ${ms} ms`);
    }
    assert.equal(before, 960, 'the front ends at the end of the rows');
  });
});

test('who asks for less motion gets one still frame at once, with the text, and no loop', () => {
  withBrowser({ reduced: true }, (b) => {
    createBands(b.root);
    const still = JSON.stringify(b.shapes);
    assert.equal(b.shapes.length, 6);
    assert.equal(right(b.shapes[0]), 960, 'drawn to the end');
    assert.equal(b.root.dataset.bandsOn, 'in');
    b.fire('root', 'pointermove', { clientX: 200, clientY: 200 });
    for (const ms of [16, 5000, 90000]) {
      b.frame(ms);
      assert.equal(JSON.stringify(b.shapes), still, 'the frame does not change with time or pointer');
      assert.equal(b.pending, 0, 'no frame is asked for');
    }
  });
});

test('with the observers: the loop rests while the bands are out of view, a new size draws at once, a new theme takes its colours', () => {
  withBrowser({}, (b) => {
    createBands(b.root);
    b.frame(0);
    b.frame(3000);
    assert.equal(b.pending, 1, 'the loop runs');
    b.watchers.seen[0]([{ isIntersecting: false }]);
    b.frame(3016);
    assert.equal(b.pending, 0, 'out of view it stops');
    b.watchers.seen[0]([{ isIntersecting: true }]);
    assert.equal(b.pending, 1, 'back in view it runs');
    b.move(rowsAt(500, 900, 50, 36, 8, 6));
    b.watchers.resize[0]();
    assert.equal(b.shapes.length, 6, 'the canvas is not left blank until the next frame');
    assert.equal(right(b.shapes[0]), 900, 'the bands follow the rows');
    b.tokens['--accent'] = '#9f8ae8';
    b.watchers.theme[0]();
    b.frame(3032);
    assert.equal(b.shapes.at(-1).color, '#9f8ae8');
  });
});

// Safari runs a module of the page before its style sheets are in: no token has a value, the canvas
// has its default size and the rows have no layout. It happened to the hero: the bands stayed black.
test('a script that runs before the style sheets draws with the colours and the layout they bring', () => {
  for (const observers of [true, false]) {
    withBrowser({ observers }, (b) => {
      const tokens = { ...b.tokens };
      for (const name of Object.keys(tokens)) b.tokens[name] = '';
      b.move(rowsAt(0, 300, 160, 18, 0, 6));
      createBands(b.root);
      b.frame(0);
      Object.assign(b.tokens, tokens);
      b.move(rowsAt(600, 960, 40, 40, 10, 6));
      if (observers) b.watchers.resize[0]();
      else b.fire('window', 'load');
      b.frame(3000);
      assert.deepEqual(b.shapes.map((s) => s.color), [...Array(5).fill(tokens['--ink']), tokens['--accent']]);
      assert.equal(right(b.shapes[0]), 960);
    });
  }
});

test('without the observers nothing throws, the loop runs, and the resize of the window measures again', () => {
  withBrowser({ observers: false }, (b) => {
    createBands(b.root);
    b.frame(0);
    b.frame(3000);
    assert.equal(b.pending, 1);
    b.move(rowsAt(500, 900, 50, 36, 8, 6));
    b.fire('window', 'resize');
    assert.equal(right(b.shapes[0]), 900);
  });
});

test('the pointer moves the loose side little by little, and it goes back when the pointer leaves', () => {
  const run = (visit) => withBrowser({}, (b) => {
    createBands(b.root);
    const at = [];
    for (let ms = 0; ms <= 6000; ms += 16) {
      if (visit && ms === 3200) b.fire('root', 'pointermove', { clientX: AREA.left + 100, clientY: AREA.top + 160 });
      if (visit && ms === 4000) b.fire('root', 'pointerleave');
      b.frame(ms);
      at.push(b.shapes.flatMap((s) => s.points.map(([, y]) => y)));
    }
    return at;
  });
  const calm = run(false);
  const visited = run(true);
  const off = visited.map((ys, i) => Math.max(...ys.map((y, k) => Math.abs(y - calm[i][k]))));
  assert.ok(Math.max(...off.slice(225, 250)) > 8, 'the pointer moves the bands');
  assert.ok(off.at(-1) < 0.1, 'and they go back');
  const jump = Math.max(...off.slice(1).map((d, i) => Math.abs(d - off[i])));
  assert.ok(jump < 5, `the push jumps ${jump.toFixed(1)}px in one frame`);
});

test('with no canvas to draw on, or no row, the bands of the CSS stay', () => {
  for (const options of [{ context: false }, { rows: [] }]) {
    for (const create of [createBands, createWindow]) {
      withBrowser(options, (b) => {
        const made = create(b.root);
        assert.doesNotThrow(() => made?.goTo(0), 'the scene may still say how far it is');
        assert.deepEqual(b.root.dataset, {}, 'the CSS is not told to step aside');
        assert.equal(b.pending, 0);
      });
    }
  }
});

// The rows of a window as tall as the canvas, which ends where they end.
const WINDOW_ROWS = rowsAt(600, AREA.width, 0, 60, 12, 6);
// The bands level with the rows, without the ones above and below them.
const ofRows = (b, rows) => b.shapes.slice((b.shapes.length - rows.length) / 2, (b.shapes.length + rows.length) / 2);

test('each band of the window comes out level with its row, in ink, with more bands above and below them', () => {
  for (const rows of cases(9, 30, ({ between: any }) => {
    const count = Math.floor(any(3, 9));
    const gap = any(6, 12);
    return rowsAt(any(500, 900), AREA.width, 0, (AREA.height - (count - 1) * gap) / count, gap, count);
  })) {
    withBrowser({ rows }, (b) => {
      createWindow(b.root);
      assert.equal(b.root.dataset.bandsOn, 'in', 'the straight bands of the CSS leave at once');
      b.frame(10);
      b.frame(9000);
      assert.deepEqual([...new Set(b.shapes.map((s) => s.color))], [b.tokens['--ink']]);
      ofRows(b, rows).forEach((shape, i) => {
        const [top, foot] = boxFrom(shape, AREA.width - 8);
        assert.ok(Math.abs(top - (rows[i].top - AREA.top)) < 1e-9 && Math.abs(foot - (rows[i].bottom - AREA.top)) < 1e-9, `band ${i} is level with its row`);
        assert.equal(right(shape), AREA.width, `band ${i} ends at the edge of the window`);
        assert.ok(Math.min(...shape.points.map(([x]) => x)) < 0, `band ${i} comes from the edge of the screen`);
      });
      assert.ok(boxFrom(b.shapes[0], 0)[1] < 0 || boxFrom(b.shapes[0], AREA.width - 8)[1] < 0, 'there are bands above the first row');
      assert.ok(boxFrom(b.shapes.at(-1), AREA.width - 8)[0] > AREA.height, 'and below the last');
    });
  }
});

test('told how far into line it is, the window glides there: it waves at its edge, and goes back to the rows', () => {
  withBrowser({ rows: WINDOW_ROWS }, (b) => {
    const waves = createWindow(b.root);
    // How far from its row a band is at the edge of the window, the farthest of the six.
    const off = () => Math.max(...ofRows(b, WINDOW_ROWS).map((shape, i) => Math.abs(boxFrom(shape, AREA.width - 8)[0] - (WINDOW_ROWS[i].top - AREA.top))));
    let ms = 0;
    const run = (until) => {
      const seen = [];
      for (; ms <= until; ms += 16) {
        b.frame(ms);
        seen.push(off());
      }
      return seen;
    };
    assert.equal(Math.max(...run(500)), 0, 'in line until it is told');
    waves.goTo(0);
    const loosening = run(3000);
    assert.ok(Math.max(...loosening) > 12, `it waves ${Math.max(...loosening).toFixed(1)}px at the edge`);
    waves.goTo(1);
    const calming = run(6000);
    assert.ok(calming.at(-1) < 0.01, `it ends ${calming.at(-1)}px off the rows`);
    const all = [0, ...loosening, ...calming];
    const jump = Math.max(...all.slice(1).map((v, i) => Math.abs(v - all[i])));
    assert.ok(jump < 5, `it jumps ${jump.toFixed(1)}px in one frame`);
  });
});

test('who asks for less motion gets the window still, as far into line as it is told, with no glide and no loop', () => {
  withBrowser({ rows: WINDOW_ROWS, reduced: true }, (b) => {
    const waves = createWindow(b.root);
    b.frame(16);
    const inLine = JSON.stringify(b.shapes);
    assert.equal(b.pending, 0, 'one frame, and it rests');
    waves.goTo(0);
    assert.equal(b.pending, 1, 'told something, it draws again');
    b.frame(32);
    const loose = JSON.stringify(b.shapes);
    assert.notEqual(loose, inLine);
    assert.equal(b.pending, 0, 'and rests again');
    waves.goTo(0);
    b.frame(9000);
    assert.equal(JSON.stringify(b.shapes), loose, 'it was there at once');
  });
});

test('out of view the window rests, and in a script that runs before the style sheets it takes their colours and layout', () => {
  for (const observers of [true, false]) {
    withBrowser({ observers, rows: rowsAt(0, 300, 0, 18, 0, 6) }, (b) => {
      const { '--ink': ink } = b.tokens;
      b.tokens['--ink'] = '';
      createWindow(b.root);
      b.frame(0);
      b.tokens['--ink'] = ink;
      b.move(WINDOW_ROWS);
      if (observers) b.watchers.resize[0]();
      else b.fire('window', 'load');
      b.frame(16);
      assert.deepEqual([...new Set(b.shapes.map((s) => s.color))], [ink]);
      assert.deepEqual(boxFrom(ofRows(b, WINDOW_ROWS)[5], AREA.width - 8), [360, 420]);
      if (!observers) return;
      b.watchers.seen[0]([{ isIntersecting: false }]);
      b.frame(32);
      assert.equal(b.pending, 0, 'out of view it stops');
      b.watchers.seen[0]([{ isIntersecting: true }]);
      assert.equal(b.pending, 1, 'back in view it runs');
    });
  }
});

// ---------------------------------------------------------------------------------------------
// The component.

// The declarations of the top-level rules of this exact selector, and of those inside a media query.
function rulesOf(selector, css = style) {
  const out = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const list = m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' '));
    if (list.includes(selector)) out.push(m[2]);
  }
  return out.join(';');
}
const media = (query) => {
  const start = style.indexOf(`@media ${query} {`);
  assert.ok(start >= 0, `the block @media ${query}`);
  const blocks = [];
  for (let from = start; from >= 0; from = style.indexOf(`@media ${query} {`, from + 1)) {
    let depth = 0;
    let i = style.indexOf('{', from);
    const open = i + 1;
    do {
      if (style[i] === '{') depth += 1;
      else if (style[i] === '}') depth -= 1;
      i += 1;
    } while (depth > 0);
    blocks.push(style.slice(open, i - 1));
  }
  return blocks.join('\n');
};

test('on a wide screen the rows share the columns of the call, so they start where the call starts', () => {
  const wide = media('(min-width: 980px)');
  const columns = (selector) => /grid-template-columns:\s*([^;]+);/.exec(rulesOf(selector, wide))?.[1];
  assert.ok(columns('.hero-text'), 'the columns of the call');
  assert.equal(columns('.bands-rows'), columns('.hero-text'));
  const gap = /(?:^|\s)gap:\s*\S+\s+(\S+);/.exec(rulesOf('.hero-text'))[1];
  assert.match(rulesOf('.bands-rows', wide), new RegExp(`column-gap:\\s*${gap.replace(/[()]/g, '\\$&')};`));
  assert.match(rulesOf('.bands-row', wide), /grid-column:\s*2;/);
  assert.match(hero, /<div class="container hero-text">/);
  assert.match(hero, /<ul class="container bands-rows"/, 'the same page column');
});

test('until the script draws the CSS paints the bands, with the tokens of the script, and then steps aside', () => {
  const lib = readFileSync(join(root, 'site/src/lib/bands.js'), 'utf8');
  const [, band, verdict] = /band: v\('(--[\w-]+)'\), verdict: v\('(--[\w-]+)'\)/.exec(lib);
  assert.match(rulesOf('.bands-row::before'), new RegExp(`background:\\s*var\\(${band}\\);`));
  assert.match(rulesOf('.bands-row--verdict::before'), new RegExp(`background:\\s*var\\(${verdict}\\);`));
  assert.match(rulesOf('.bands[data-bands-on] .bands-row::before'), /content:\s*none;/);
  // The canvas has room under the block for a wave that dips.
  assert.match(rulesOf('.bands-canvas'), /height:\s*calc\(100% \+ 64px\);/);
});

test('the text of the rows hides only while its band comes in, and only where motion is allowed', () => {
  const hiding = [...style.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /opacity:\s*0\s*;|visibility:\s*hidden/.test(m[2])).map((m) => m[1].trim());
  assert.deepEqual(hiding, [":global(html.motion-ok) .bands[data-bands-on='coming'] .bands-row > *", 'from']);
  // The keyframe is the short wait of the straight bands; past it they show, script or no script.
  const wait = rulesOf(':global(html.motion-ok) .bands:not([data-bands-on]) .bands-rows');
  assert.match(wait, /animation:\s*bands-wait 1ms 1\.2s both;/);
  assert.equal(style.split('bands-wait').length, 3, 'used there and defined, nowhere else');
});
