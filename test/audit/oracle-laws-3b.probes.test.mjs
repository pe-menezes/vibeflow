// vibeflow-probe: oracle-laws-3b
// Behavior probes from the independent audit of oracle-laws part 3b: the text the
// part wrote in the prompts (I5 in implement and gen-spec, the prompt-pack's proof
// instruction, F6). In this repository the prompt is the product, so a probe reads
// the prompt a host loads and checks what one file promises against what another
// file says, where the executor's tests (test/rules-part3-contracts.test.mjs) pin
// each file to its own constant and relate none of them. A case marked `todo`
// asserts what a known open gap asks for: it runs and prints without failing the
// suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ');

const EDITIONS = (workflow) => ({
  shared: `plugins/vibeflow/skills/${workflow}/SKILL.md`,
  cursor: `cursor/skills/vibeflow-${workflow}/SKILL.md`,
  copilot: `copilot/github/prompts/vibeflow-${workflow}.prompt.md`,
});
const LOCK = 'plugins/vibeflow/skills/implement/loop/scripts/rules-lock.mjs';

// The text under a heading, up to the next heading of the same or a higher level,
// headings inside a code fence not counted.
function section(content, heading) {
  const lines = content.split('\n');
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) return '';
  const level = /^#+/.exec(heading)[0].length;
  let inFence = false;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\s*```/.test(lines[i])) inFence = !inFence;
    else if (!inFence && new RegExp(`^#{1,${level}}\\s`).test(lines[i])) return lines.slice(start, i).join('\n');
  }
  return lines.slice(start).join('\n');
}

// The oracle-test list of phase 4: the bullets between "each rule gets an oracle
// test:" and the paragraph that follows them.
function oracleBullets(phase4) {
  const from = phase4.indexOf('each rule gets an oracle test:');
  const to = phase4.indexOf('Without the library', from);
  if (from === -1 || to === -1) return [];
  return phase4.slice(from, to).split('\n- ').slice(1).map((b) => flat(b).trim());
}

// What each element of the phase-4 list has to read like in the pack. The key is
// how the phase-4 bullet opens; the value, the words the pack has to carry.
const ELEMENTS = {
  'generated action sequences:': ['generated action sequences', 'stateful code', 'single generated input for a pure function'],
  'a driver that calls the real code through its public API': ['driver over the public API'],
  'a model that computes the expected answer': ['independent model', 'neither imports production code', 'nor copies production output'],
  'a check that compares the observation with the model after every step': ['a check after every step'],
  'a sabotage case:': ['a sabotage case that hands the check a wrong observation and expects rejection'],
  "the rule's id (`R1`) in the test's name": ["the rule's id `R<n>` in the test's name"],
};

// Contract: F6 of part 1, decided at 16:59 of 11/12 and written in the spec's part 3: the pack carries, next to `Rules:`, the proof instruction of implement's phase 4 (oracle test with generated sequences, driver, independent model, check after every step, sabotage case, id in the test's name; example tests without a library), because the agent that receives the pack reads nothing else. Every element of the phase-4 oracle list, and the no-library path, has its counterpart in the pack's section 1, edition by edition.
// Breaks when: phase 4 gains, drops or renames an element of the oracle list (a seventh bullet, a model rule reworded) and the pack is not updated with it, or the pack loses an element, so a delegated agent proves a rule with less than implement asks of it.
// Not covered by: test/rules-part3-contracts.test.mjs pins the pack's sentence to a constant and pins phase 4's I5 paragraph, but never reads phase 4's oracle list next to the pack; a new phase-4 bullet leaves every executor test green.
test('F6: the pack carries every element of the phase-4 oracle list, and its no-library path, in every edition', () => {
  const implement = EDITIONS('implement');
  const pack = EDITIONS('prompt-pack');
  for (const edition of Object.keys(implement)) {
    const bullets = oracleBullets(section(read(implement[edition]), '## Phase 4: Implement'));
    assert.equal(bullets.length, Object.keys(ELEMENTS).length,
      `${edition}: phase 4 lists ${bullets.length} oracle elements; the pack mirrors ${Object.keys(ELEMENTS).length}`);
    const section1 = flat(section(read(pack[edition]), '### 1. Objective and Definition of Done'));
    for (const [opening, words] of Object.entries(ELEMENTS)) {
      assert.ok(bullets.some((b) => b.startsWith(opening)), `${edition}: phase 4 has an element opening "${opening}"`);
      for (const w of words) assert.ok(section1.includes(w), `${edition}: the pack carries "${w}" (phase-4 element "${opening}")`);
    }
    const phase4 = flat(section(read(implement[edition]), '## Phase 4: Implement'));
    assert.ok(phase4.includes('Without the library, example tests that cite its id cover the edges the rule names'),
      `${edition}: phase 4's no-library path`);
    assert.ok(section1.includes('without a property-testing library, prove it with example tests that cite the id and cover the rule\'s edges'),
      `${edition}: the pack's no-library path`);
  }
});

// Contract: the same F6 decision, for the two sentences of phase 4 that say what to do when the oracle test and the code meet: a rule the code already keeps is proven red by its sabotage case, and where the rule and the code disagree the rule decides, the failing check is a finding and never a reason to fit the model to production. The agent that receives a pack reads only the pack.
// Breaks when: (today) the pack's section 1 lists the parts of an oracle test but not these two sentences, so a delegated agent whose oracle fails on code that keeps the rule's opposite can make it pass by moving the model toward production, which nothing in the pack forbids beyond "copies production output".
// Not covered by: test/rules-part3-contracts.test.mjs pins the pack's sentence as written, without them.
test('F6: the pack carries "the rule decides" and the preservation red of phase 4, in every edition',
  { todo: 'L1 (audit of 3b), low: open; the pack omits two sentences of phase 4' }, () => {
    for (const [edition, path] of Object.entries(EDITIONS('prompt-pack'))) {
      const section1 = flat(section(read(path), '### 1. Objective and Definition of Done'));
      assert.match(section1, /the rule and the code disagree, the rule decides/, `${edition}: the rule decides`);
      assert.match(section1, /never a reason to fit the model to production/, `${edition}: the model is not fitted to production`);
      assert.match(section1, /already keeps[^.]*sabotage case/, `${edition}: preservation is proven by the sabotage case`);
    }
  });

// Contract: I5 of the spec: a spec written before `Rules:` is one thing for the three readers that meet it. The line the lock counts as "written before Rules:" (`rules-lock.mjs`) is the line implement proves as before (phase 4) and gen-spec converts when it rewrites the spec, so each names the same form, "for any <input space>, <invariant>", under a DoD check.
// Breaks when: one reader rewords the form (gen-spec converts "for all …", implement proves "for any …") and an older spec is converted by one, proven by another and recorded by the third under different names, so a property line can be locked as a rule, dropped, or proven with the oracle's demands.
// Not covered by: test/rules-part3-contracts.test.mjs pins implement's and gen-spec's sentences to constants written by hand, and test/rules-lock.test.mjs pins the script's ledger line; no test reads the three forms side by side, and the script's own statement of the form is its --help.
test('I5: implement, gen-spec and rules-lock name the same pre-Rules: property line, in every edition', () => {
  const help = spawnSync(process.execPath, [join(ROOT, LOCK), '--help'], { encoding: 'utf8' });
  const helpText = flat(`${help.stdout}${help.stderr}`);
  const lockForm = /\("(for any [^"]+)" under a DoD check\)/.exec(helpText)?.[1];
  assert.ok(lockForm, 'rules-lock --help names the property form it counts');
  for (const edition of Object.keys(EDITIONS('implement'))) {
    const phase4 = flat(section(read(EDITIONS('implement')[edition]), '## Phase 4: Implement'));
    const implementForm = /A property line in the form "([^"]+)" under a DoD check/.exec(phase4)?.[1];
    assert.equal(implementForm, lockForm, `${edition}: implement proves the form the lock counts`);
    const genSpec = flat(read(EDITIONS('gen-spec')[edition]));
    const genSpecForm = /When rewriting a spec that carries a property line in the form "([^"]+)"/.exec(genSpec)?.[1];
    assert.equal(genSpecForm, lockForm, `${edition}: gen-spec converts the form the lock counts`);
  }
});
