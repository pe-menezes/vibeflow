// What the scroll moves on the home page: the scene of the four steps (site/src/lib/pipeline-scene.js)
// and the spec beside the conversation (site/src/lib/demo.js). Wrong, they leave a visitor with text
// cut by the screen, or dimmed for good.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BAND_MAX, BAND_MIN, SCENE_QUERY, bindPipelineScene, sceneState } from '../site/src/lib/pipeline-scene.js';
import { demoStage } from '../site/src/lib/demo.js';

test('where the scene does not pin, the four steps are lit and everything is done', () => {
  for (const progress of [-1, 0, 0.3, 1, 2]) {
    assert.deepEqual(sceneState(progress, false), { steps: [true, true, true, true], calm: 1, spec: 1, code: 1, audit: 1 });
  }
});

test('pinned, the scroll lights one step at a time, and each one is done before the next', () => {
  ['calm', 'spec', 'code', 'audit'].forEach((part, i) => {
    const start = sceneState(i / 4, true);
    const end = sceneState((i + 0.99) / 4, true);
    for (const { steps } of [start, end]) assert.deepEqual(steps, [0, 1, 2, 3].map((k) => k === i));
    assert.equal(start[part], 0);
    assert.equal(end[part], 1);
  });
});

test('the style sheet pins the scene where the script says it does', () => {
  const css = readFileSync(new URL('../site/src/components/HowItWorks.astro', import.meta.url), 'utf8');
  assert.ok(css.includes(`@media ${SCENE_QUERY} {`));
  assert.ok(css.includes(`minmax(${BAND_MIN}px, ${BAND_MAX}px)`));
});

// A page with the scene on it: the text takes `text` px, padding included, and the band what the
// CSS gives it, more when the stage is loose. `screen` is the height of the window and `visible` the
// one the browser bars leave, which the ruler has.
function page({ text, screen, visible = screen, allowed = true }) {
  const loose = new Set();
  const steps = [0, 1, 2, 3].map(() => ({ dataset: {} }));
  const bandHeight = () => (loose.size ? 300 : Math.max(BAND_MIN, visible - text));
  const box = (from, to) => ({ getBoundingClientRect: () => ({ top: from(), bottom: to(), height: to() - from() }) });
  const band = { ...box(() => text / 2, () => text / 2 + bandHeight()), style: { setProperty() {} } };
  const parts = {
    '[data-scene-track]': { getBoundingClientRect: () => ({ top: -screen, height: 3.3 * screen }) },
    '[data-scene-stage]': { offsetHeight: screen, children: [box(() => 0, () => text / 2), band, box(() => text / 2 + bandHeight(), () => text + bandHeight())] },
    '[data-scene-band]': band,
    '[data-scene-ruler]': box(() => 0, () => visible),
  };
  const root = {
    querySelector: (selector) => parts[selector],
    querySelectorAll: () => steps,
    hasAttribute: (name) => loose.has(name),
    toggleAttribute: (name, on) => (on ? loose.add(name) : loose.delete(name)),
  };
  const globals = {
    matchMedia: () => ({ matches: allowed, addEventListener() {} }),
    document: { documentElement: { classList: { contains: () => allowed } } },
    getComputedStyle: () => ({ paddingTop: '0px', paddingBottom: '0px' }),
    addEventListener() {},
    innerHeight: screen,
  };
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true });
  bindPipelineScene(root, { goTo() {} });
  bindPipelineScene(root, { goTo() {} });
  for (const name of Object.keys(globals)) delete globalThis[name];
  return { loose: loose.size > 0, lit: steps.filter((step) => step.dataset.active === 'true').length };
}

test('the scene pins only while its text fits the screen, and measures the same once it let go', () => {
  assert.deepEqual(page({ text: 500, screen: 700 }), { loose: false, lit: 1 });
  assert.deepEqual(page({ text: 560, screen: 700 }), { loose: true, lit: 4 }, 'ten pixels short');
  assert.deepEqual(page({ text: 500, screen: 700, visible: 640 }), { loose: true, lit: 4 }, 'the bars of the browser take the space');
  assert.deepEqual(page({ text: 500, screen: 700, allowed: false }), { loose: false, lit: 4 }, 'with less motion it never pins');
});

test('the spec only fills in on the way down, and is whole at the end of the section', () => {
  const turns = [0, 260, 420, 640, 900, 1300, 1600, 1950].map((top, i) => ({ top, stage: i + 1 }));
  for (const viewport of [600, 900, 1400]) {
    let before = 1;
    for (let scroll = -2000; scroll <= 2400; scroll += 7) {
      const at = turns.map(({ top, stage }) => ({ top: top - scroll, stage }));
      const now = demoStage(at, { bottom: 2400 - scroll, viewport });
      assert.ok(now >= before, `from ${before} back to ${now} at ${scroll}`);
      if (2400 - scroll <= viewport) assert.equal(now, 8);
      before = now;
    }
    assert.equal(before, 8);
  }
});
