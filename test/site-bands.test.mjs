// The bands the site draws (site/src/lib/bands.js): the ones of the hero, with its text inside, and
// the ones of the first window of the scene. Out of place, they leave the text on nothing or go over
// the title, on a width, at an instant or in a browser nobody looked at.
//
// The cases come from a seeded generator, so every run sees the same ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENTRANCE, SPARE, createBands, createWindow, edgeY, windowEdgeY } from '../site/src/lib/bands.js';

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
  return { s, x, t: any(0, 3600), lens: r() < 0.5 ? null : { x: x + any(-150, 150), y: any(0, canvasFoot(s)), pull: r() } };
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
