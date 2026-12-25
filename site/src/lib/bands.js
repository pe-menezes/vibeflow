// The bands: the thick bands of the logo. They come in waving from the left edge of the screen,
// calm down, and each one ends as a row of the spec, with its text inside.
//
// The geometry lives in pure, exported functions (tested by property in test/site-bands.test.mjs).
// createBands() draws it on the canvas behind the rows and is the only part that touches the DOM;
// nothing runs when the module loads.
//
// A stage is where the bands are drawn, in px of its canvas: `width`, how wide it is; `column` and
// `end`, where the rows start and end; `top`, where the first row starts; `row` and `gap`, the
// height of a row and the space between two; `rows`, how many there are.

const TAU = Math.PI * 2;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// From 0 at a to 1 at b, with no kink at either end: neither the slope nor the bend jumps.
export function smootherstep(a, b, x) {
  if (x >= b) return 1;
  if (x <= a) return 0;
  const t = (x - a) / (b - a);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// From the top of the first row to the foot of the last.
export const stackHeight = ({ rows, row, gap }) => rows * row + (rows - 1) * gap;

// The most the wave takes an edge away from its place.
export const swing = ({ width }) => Math.min(60, width * 0.03 + 27);

// How far up an edge that rests v px below the first row may go: the title is right above.
export const ceiling = (stage, v) => Math.max(8, stage.top - 14) + (v / stackHeight(stage)) * swing(stage);

// How loose the bands are at x: 1 at the left, 0 from just before the rows on. On a phone the
// loose side is short, so the calming takes nearly all of it.
export function looseness({ column }, x) {
  return column < 240
    ? 1 - smootherstep(column * 0.02, column - 4, x)
    : 1 - smootherstep(column * 0.18, column - 26, x);
}

// The height, on the canvas, of the edge that rests v px below the top of the first row, at x and
// time t (seconds): two waves, one long and one short, that lag a little from one band to the
// next. `lens` (x, y and a pull from 0 to 1) pushes away what is still loose; a row never moves.
export function edgeY(stage, v, x, t, lens) {
  const rest = stage.top + v;
  const loose = looseness(stage, x);
  if (loose === 0) return rest;
  const q = v / stackHeight(stage);
  const length = Math.min(640, Math.max(250, stage.width * 0.4));
  let d = swing(stage) * loose * (
    0.66 * Math.sin((TAU * x) / length - t * 0.55 + 2.5 * q + 0.4)
    + 0.34 * Math.sin((TAU * x) / (length * 0.56) - t * 0.8 + 3.1 * q + 2.1)
  );
  if (lens?.pull > 0) {
    const dx = x - lens.x;
    const dy = rest + d - lens.y;
    d += 30 * lens.pull * loose * (dy / Math.sqrt(dy * dy + 900)) * Math.exp(-(dx * dx + dy * dy) / 16000);
  }
  // Downwards there is room. Upwards the ceiling is approached and never crossed.
  return rest + (d < 0 ? d / (1 + (-d / ceiling(stage, v)) ** 3) ** (1 / 3) : d);
}

// How the bands come in, in seconds: how long they take to reach the end of the rows, and when the
// text of the rows shows.
export const ENTRANCE = 1.5;
export const TEXT_AT = 0.75;
// Where the front of the bands is at time t, from 0 to 1 of the way to the end of the rows.
export const frontAt = (t) => 1 - (1 - clamp01(t / ENTRANCE)) ** 3;

// The instant shown to who asks for less motion.
const STILL = 1000;
const STEP = 4;
// The corner of a row, --r-2 of the design system.
const RADIUS = 8;

function drawBand(ctx, stage, i, t, front, lens) {
  const top = i * (stage.row + stage.gap);
  const foot = top + stage.row;
  const loose = Math.min(stage.column, front);
  const xs = [];
  for (let x = -STEP; x < loose; x += STEP) xs.push(x);
  xs.push(loose);
  ctx.beginPath();
  ctx.moveTo(-STEP, edgeY(stage, top, -STEP, t, lens));
  for (const x of xs) ctx.lineTo(x, edgeY(stage, top, x, t, lens));
  if (front > stage.column) {
    const r = Math.min(RADIUS, stage.row / 2, front - stage.column);
    ctx.arcTo(front, stage.top + top, front, stage.top + foot, r);
    ctx.arcTo(front, stage.top + foot, stage.column, stage.top + foot, r);
  }
  for (const x of xs.reverse()) ctx.lineTo(x, edgeY(stage, foot, x, t, lens));
  ctx.closePath();
  ctx.fill();
}

// Draws the bands on the canvas inside `root`, one for each [data-band] row, each exactly where the
// CSS put its row; the last one, the verdict, takes the accent. While it runs, `root` says in
// data-bands-on how far it is: "coming" until the text of the rows may show, then "in". Before that,
// and wherever this does not run, the component's CSS paints the bands, straight.
export function createBands(root) {
  const canvas = root.querySelector('canvas');
  const rows = [...root.querySelectorAll('[data-band]')];
  const ctx = canvas?.getContext('2d');
  if (!ctx || !rows.length) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const shell = root.closest('[data-gx-acento]') ?? document.documentElement;
  const lens = { x: 0, y: 0, pull: 0 };
  let pointer = null;
  let stage;
  let height = 1;
  let dpr = 1;
  let colors = {};
  let start;
  let last = 0;
  let visible = true;
  let frame = 0;

  function readColors() {
    const style = getComputedStyle(shell);
    const v = (name) => style.getPropertyValue(name).trim();
    colors = { band: v('--ink'), verdict: v('--accent') };
  }

  function measure() {
    const area = canvas.getBoundingClientRect();
    const [first, second] = rows.map((row) => row.getBoundingClientRect());
    dpr = Math.min(2, window.devicePixelRatio || 1);
    height = area.height;
    canvas.width = Math.round(area.width * dpr);
    canvas.height = Math.round(height * dpr);
    stage = {
      width: area.width,
      column: first.left - area.left,
      end: first.right - area.left,
      top: first.top - area.top,
      row: first.height,
      gap: second ? second.top - first.bottom : 0,
      rows: rows.length,
    };
  }

  // The lens glides after the pointer and lets go slowly, so nothing jumps when it comes or goes.
  function follow(now) {
    const ease = 1 - Math.exp(-Math.max(0, now - last) / 110);
    last = now;
    if (pointer) {
      const near = lens.pull < 0.01 ? 1 : ease;
      lens.x += (pointer.x - lens.x) * near;
      lens.y += (pointer.y - lens.y) * near;
    }
    lens.pull += ((pointer ? 1 : 0) - lens.pull) * ease;
  }

  function draw(now) {
    const still = reduced.matches;
    const t = still ? STILL : (now - (start ?? now)) / 1000;
    const front = stage.end * (still ? 1 : frontAt(t));
    follow(now);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stage.width, height);
    rows.forEach((_, i) => {
      ctx.fillStyle = i === rows.length - 1 ? colors.verdict : colors.band;
      drawBand(ctx, stage, i, t, front, still ? null : lens);
    });
    const on = still || t > TEXT_AT ? 'in' : 'coming';
    if (root.dataset.bandsOn !== on) root.dataset.bandsOn = on;
  }

  // The clock starts on the first frame, so a page opened in the background comes in when it is seen.
  function loop(now) {
    frame = 0;
    start ??= now;
    draw(now);
    if (visible && !reduced.matches) frame = requestAnimationFrame(loop);
  }
  const wake = () => {
    if (!frame) frame = requestAnimationFrame(loop);
  };
  // Safari may run this before the style sheets are in, with no colour and no layout to read yet, so
  // each measure reads the colours again: the first one after them, from the observer or the load of
  // the page, sets both right. Setting the size of a canvas clears it, so it is drawn at once, not
  // on the next frame.
  const refit = () => {
    readColors();
    measure();
    draw(performance.now());
  };
  const recolor = () => {
    readColors();
    wake();
  };

  refit();
  // Each observer is an improvement where the browser has it, never a requirement: without
  // ResizeObserver the load and the resize of the window measure again, and without
  // IntersectionObserver the bands count as always visible.
  if (typeof ResizeObserver === 'function') new ResizeObserver(refit).observe(canvas);
  else for (const type of ['load', 'resize']) window.addEventListener(type, refit);
  if (typeof IntersectionObserver === 'function') {
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) wake();
    }).observe(canvas);
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);
  new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  reduced.addEventListener('change', wake);
  root.addEventListener('pointermove', (e) => {
    const area = canvas.getBoundingClientRect();
    pointer = { x: e.clientX - area.left, y: e.clientY - area.top };
  });
  root.addEventListener('pointerleave', () => { pointer = null; });
  wake();
}
