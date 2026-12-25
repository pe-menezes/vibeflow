// The bands: the thick bands of the logo. In the hero they come in waving from the left edge of the
// screen, calm down, and each one ends as a row of the spec, with its text inside. The pipeline
// scene starts with a window onto them: its edges cut the waves, as the letters of the logo do, and
// the scroll brings them into line.
//
// The geometry lives in pure, exported functions (tested by property in test/site-bands.test.mjs).
// createBands() and createWindow() draw it on a canvas and are the only part that touches the DOM;
// nothing runs when the module loads. It imports nothing, because the page the share image is taken
// from carries this file as it is (scripts/make-assets.mjs).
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

// Two waves, one long and one short, from -1 to 1 at x and time t (seconds). They lag a little from
// one band to the next: q is how far down the stack the edge is, from 0 to 1.
const ripple = (x, t, q, length) => (
  0.66 * Math.sin((TAU * x) / length - t * 0.55 + 2.5 * q + 0.4)
  + 0.34 * Math.sin((TAU * x) / (length * 0.56) - t * 0.8 + 3.1 * q + 2.1)
);

// How far the lens (x, y and a pull from 0 to 1) pushes an edge at (x, y): away from the pointer,
// and only what is still loose. A row never moves.
function push(lens, x, y, loose) {
  if (!(lens?.pull > 0)) return 0;
  const dx = x - lens.x;
  const dy = y - lens.y;
  return 30 * lens.pull * loose * (dy / Math.sqrt(dy * dy + 900)) * Math.exp(-(dx * dx + dy * dy) / 16000);
}

// ---------- The hero: the bands in the open, from the edge of the screen to the rows ----------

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

// The height, on the canvas, of the edge that rests v px below the top of the first row.
export function edgeY(stage, v, x, t, lens) {
  const rest = stage.top + v;
  const loose = looseness(stage, x);
  if (loose === 0) return rest;
  const length = Math.min(640, Math.max(250, stage.width * 0.4));
  let d = swing(stage) * loose * ripple(x, t, v / stackHeight(stage), length);
  d += push(lens, x, rest + d, loose);
  // Downwards there is room. Upwards the ceiling is approached and never crossed.
  return rest + (d < 0 ? d / (1 + (-d / ceiling(stage, v)) ** 3) ** (1 / 3) : d);
}

// How the bands come in, in seconds: how long they take to reach the end of the rows, and when the
// text of the rows shows.
export const ENTRANCE = 1.5;
export const TEXT_AT = 0.75;
// Where the front of the bands is at time t, from 0 to 1 of the way to the end of the rows.
export const frontAt = (t) => 1 - (1 - clamp01(t / ENTRANCE)) ** 3;

// ---------- The window: the bands cut by its edges ----------

// How loose the bands are at x of a window. `calm` goes from 0, when they still wave at its right
// edge, to 1, when they reach it as straight rows.
export function windowLooseness({ width }, x, calm) {
  const loose = width * 2.2;
  const inLine = width - Math.min(70, width * 0.2);
  return 1 - smootherstep(width * 0.1, loose + (inLine - loose) * calm, x);
}

// The height, in the window, of the edge that rests v px below its top.
export function windowEdgeY(stage, v, x, t, calm, lens) {
  const rest = stage.top + v;
  const loose = windowLooseness(stage, x, calm);
  if (loose === 0) return rest;
  const stack = stackHeight(stage);
  const length = Math.min(440, Math.max(200, stage.width * 1.05));
  const d = Math.min(50, stack * 0.155) * loose * ripple(x, t, v / stack, length);
  return rest + d + push(lens, x, rest + d, loose);
}
// The bands drawn above the first and below the last, so the waves never leave the window empty.
export const SPARE = 3;

// ---------- Drawing ----------

// The instant shown to who asks for less motion.
const STILL = 1000;
const STEP = 4;
// The corner of a row, --r-2 of the design system.
const RADIUS = 8;

// Fills band i from the left edge to `front`. Its edges follow edge(v, x) as far as `level`, where
// they are straight, and past it the end is round.
function drawBand(ctx, { row, gap }, i, level, front, edge) {
  const top = i * (row + gap);
  const foot = top + row;
  const loose = Math.min(level, front);
  const xs = [];
  for (let x = -STEP; x < loose; x += STEP) xs.push(x);
  xs.push(loose);
  ctx.beginPath();
  ctx.moveTo(-STEP, edge(top, -STEP));
  for (const x of xs) ctx.lineTo(x, edge(top, x));
  if (front > level) {
    const r = Math.min(RADIUS, row / 2, front - level);
    ctx.arcTo(front, edge(top, front), front, edge(foot, front), r);
    ctx.arcTo(front, edge(foot, front), level, edge(foot, level), r);
  }
  for (const x of xs.reverse()) ctx.lineTo(x, edge(foot, x));
  ctx.closePath();
  ctx.fill();
}

// Keeps a drawing alive on the canvas inside `root`: `measure(area)` reads the layout and
// `draw(ctx, moment)` paints one frame. The moment has the time `t` in seconds, whether the drawing
// is `still`, how much of the way anything that glides goes in this frame (`ease`), the lens and
// the colours of the theme. Returns the function that asks for a frame, or nothing where there is
// no canvas to draw on.
function animate(root, measure, draw) {
  const canvas = root.querySelector('canvas');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return undefined;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const shell = root.closest('[data-gx-acento]') ?? document.documentElement;
  const lens = { x: 0, y: 0, pull: 0 };
  let pointer = null;
  let width = 1;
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

  // The lens glides after the pointer and lets go slowly, so nothing jumps when it comes or goes.
  function follow(ease) {
    if (pointer) {
      const near = lens.pull < 0.01 ? 1 : ease;
      lens.x += (pointer.x - lens.x) * near;
      lens.y += (pointer.y - lens.y) * near;
    }
    lens.pull += ((pointer ? 1 : 0) - lens.pull) * ease;
  }

  function paint(now) {
    const still = reduced.matches;
    const ease = 1 - Math.exp(-Math.max(0, now - last) / 110);
    last = now;
    follow(ease);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    draw(ctx, {
      t: still ? STILL : (now - (start ?? now)) / 1000, still, ease, colors, lens: still ? null : lens,
    });
  }

  // The clock starts on the first frame, so a page opened in the background comes in when it is seen.
  function loop(now) {
    frame = 0;
    start ??= now;
    paint(now);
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
    const area = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    ({ width, height } = area);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    readColors();
    measure(area);
    paint(performance.now());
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
  return wake;
}

// The stage of the rows of `root` ([data-band]) on a canvas that covers `area`: where the CSS put them.
function stageOf(rows, area) {
  const [first, second] = rows.map((row) => row.getBoundingClientRect());
  return {
    width: area.width,
    column: first.left - area.left,
    end: first.right - area.left,
    top: first.top - area.top,
    row: first.height,
    gap: second ? second.top - first.bottom : 0,
    rows: rows.length,
  };
}

const rowsOf = (root) => [...root.querySelectorAll('[data-band]')];
const mark = (root, on) => {
  if (root.dataset.bandsOn !== on) root.dataset.bandsOn = on;
};

// Draws the bands on the canvas inside `root`, one for each [data-band] row, each exactly where the
// CSS put its row; the last one, the verdict, takes the accent. While it runs, `root` says in
// data-bands-on how far it is: "coming" until the text of the rows may show, then "in". Before that,
// and wherever this does not run, the component's CSS paints the bands, straight.
export function createBands(root) {
  const rows = rowsOf(root);
  let stage;
  if (!rows.length) return;
  animate(root, (area) => { stage = stageOf(rows, area); }, (ctx, { t, still, colors, lens }) => {
    const front = stage.end * (still ? 1 : frontAt(t));
    const edge = (v, x) => edgeY(stage, v, x, t, lens);
    rows.forEach((_, i) => {
      ctx.fillStyle = i === rows.length - 1 ? colors.verdict : colors.band;
      drawBand(ctx, stage, i, stage.column, front, edge);
    });
    mark(root, still || t > TEXT_AT ? 'in' : 'coming');
  });
}

// Draws the bands through the window `root`: its canvas goes from the left edge of the screen to the
// right edge of the window, where they come out level with its [data-band] rows. Returns
// { goTo(calm) }, how far into line they are, from 0 to 1; they start in line. While it runs, `root`
// has data-bands-on="in"; before that, and wherever this does not run, the CSS paints the bands.
export function createWindow(root) {
  const rows = rowsOf(root);
  let stage;
  let calm = 1;
  let target = 1;
  const wake = rows.length && animate(root, (area) => { stage = stageOf(rows, area); }, (ctx, { t, still, ease, colors, lens }) => {
    calm = still ? target : calm + (target - calm) * ease;
    ctx.fillStyle = colors.band;
    const edge = (v, x) => windowEdgeY(stage, v, x, t, calm, lens);
    for (let i = -SPARE; i < rows.length + SPARE; i += 1) drawBand(ctx, stage, i, stage.width - RADIUS, stage.width, edge);
    mark(root, 'in');
  });
  return {
    goTo(value) {
      target = value;
      if (wake) wake();
    },
  };
}
