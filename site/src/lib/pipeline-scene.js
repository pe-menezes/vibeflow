// The pipeline scene pinned to the scroll: the scroll is the timeline. Each quarter of it is one
// step: the bands fall into line, the spec draws its empty rows, the code fills them and the audit
// checks them one by one. Where the scene does not pin (narrow or short screen, a stage taller than
// the screen, reduced motion, no script) the section runs as a normal one, with everything done and
// the four steps lit.
//
// sceneState() is pure and tested in test/site-pipeline.test.mjs; bindPipelineScene() is the only
// part that touches the DOM, and nothing runs when the module loads.
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// The same query the component's CSS pins the stage under (checked by the test).
export const SCENE_QUERY = '(min-width: 860px) and (min-height: 660px) and (prefers-reduced-motion: no-preference)';
// A step is done at this part of its quarter, and rests until the next one.
export const DONE = 0.86;
// The least and the most height of the band while the stage is pinned, in px (the component's CSS
// writes the band row as minmax(BAND_MIN px, BAND_MAX px), checked by the test).
export const BAND_MIN = 150;
export const BAND_MAX = 336;
// Marks the scene root when its stage does not fit the screen: the CSS does not pin it then.
const LOOSE = 'data-scene-loose';

// How far the pinned scene has scrolled, 0 to 1.
export function scrollProgress(trackTop, trackHeight, stageHeight) {
  return clamp01(-trackTop / Math.max(1, trackHeight - stageHeight));
}

// What the scene shows at a scroll progress (0 to 1), pinned or not: which steps are lit, and how
// far each one is, from 0 to 1.
export function sceneState(progress, pinned) {
  const quarter = pinned ? clamp01(progress) * 4 : 4;
  const [calm, spec, code, audit] = [0, 1, 2, 3].map((i) => clamp01((quarter - i) / DONE));
  const step = Math.min(3, Math.floor(quarter));
  return { steps: [0, 1, 2, 3].map((i) => !pinned || i === step), calm, spec, code, audit };
}

// Ties the scroll to the scene inside `root`: the track ([data-scene-track]), the stage
// ([data-scene-stage]), the band ([data-scene-band]) and the steps ([data-step]). The CSS of the
// band draws the spec, the code and the audit from how far they are, in --spec, --code and --audit;
// `waves` is what createWindow() returned for the first window.
//
// The safety net: the stage pins only while its content fits the screen. Pinned, the stage has the
// height of the screen and does not grow with what it holds, so the measure reads the content: from
// the top of its first child to the foot of its last, plus the padding, without the band, plus the
// band at its least height. Pinned or loose, the head, the steps, the gaps and the padding lay out
// the same, and only the band changes, so the measure gives the same answer in both states and the
// scene never flips between them. Without a band there is nothing that gives way, and nothing to
// measure.
//
// The screen it measures against is the height the pinned stage has: the ruler ([data-scene-ruler])
// carries the stage's declared height (the visible one, which stays while the browser bars collapse
// and come back), and the measure takes the smaller of it and innerHeight. Without a ruler, or with
// a ruler of no height, it takes innerHeight.
export function bindPipelineScene(root, waves) {
  const track = root.querySelector('[data-scene-track]');
  const stage = root.querySelector('[data-scene-stage]');
  const band = root.querySelector('[data-scene-band]');
  const ruler = root.querySelector('[data-scene-ruler]');
  const steps = [...root.querySelectorAll('[data-step]')];
  if (!track || !stage) return;
  const scene = matchMedia(SCENE_QUERY);
  const motion = () => document.documentElement.classList.contains('motion-ok');
  let fits = true;

  function contentHeight() {
    const boxes = [...stage.children].map((child) => child.getBoundingClientRect());
    const pad = getComputedStyle(stage);
    const top = Math.min(...boxes.map((box) => box.top));
    const bottom = Math.max(...boxes.map((box) => box.bottom));
    return bottom - top + parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom);
  }

  function screenHeight() {
    const declared = ruler ? ruler.getBoundingClientRect().height : 0;
    return declared > 0 ? Math.min(innerHeight, declared) : innerHeight;
  }

  function measure() {
    if (!band) return;
    fits = contentHeight() - band.getBoundingClientRect().height + BAND_MIN <= screenHeight();
    if (root.hasAttribute(LOOSE) === fits) root.toggleAttribute(LOOSE, !fits);
  }

  function update() {
    const pinned = scene.matches && motion() && fits;
    const r = track.getBoundingClientRect();
    const s = sceneState(scrollProgress(r.top, r.height, stage.offsetHeight), pinned);
    steps.forEach((el, i) => { el.dataset.active = String(s.steps[i]); });
    for (const part of ['spec', 'code', 'audit']) band?.style.setProperty(`--${part}`, s[part].toFixed(4));
    waves.goTo(s.calm);
  }

  // The layout changes with the screen, the media and the fonts; the scroll only moves it.
  function refit() {
    measure();
    update();
  }

  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', refit);
  scene.addEventListener('change', refit);
  document.fonts?.ready.then(refit);
  refit();
}
