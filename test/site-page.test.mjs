// What a visitor does on a page of the site: reads it in either language, changes the language and
// copies the command for their agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import en from '../site/src/i18n/en.ts';
import ptBr from '../site/src/i18n/pt-br.ts';
import { switchLanguagePath } from '../site/src/lib/language-path.js';
import { agents, install } from '../site/src/lib/agents.js';
import { cut, stretches } from '../site/src/lib/name.js';

const src = new URL('../site/src/', import.meta.url);
const read = (path) => readFileSync(new URL(path, src), 'utf8');

test('every text a page asks for exists in both languages', () => {
  assert.deepEqual(Object.keys(ptBr), Object.keys(en));
  const shape = (text) => (Array.isArray(text) ? text.map(shape) : typeof text);
  for (const [key, text] of Object.entries(en)) assert.deepEqual(shape(ptBr[key]), shape(text), key);
  for (const file of readdirSync(src, { recursive: true }).filter((name) => /\.(astro|js)$/.test(name))) {
    for (const [, key] of read(file).matchAll(/\bt\.(\w+)/g)) assert.ok(key in en, `${file} asks for ${key}`);
  }
});

test('the language link keeps the page', () => {
  assert.equal(switchLanguagePath('/en/commands/', 'en'), '/pt-br/commands/');
  assert.equal(switchLanguagePath('/pt-br/commands', 'pt-br'), '/en/commands');
  assert.equal(switchLanguagePath('/pt-br/', 'pt-br'), '/en/');
  assert.equal(switchLanguagePath('/en', 'en'), '/pt-br');
});

test('picking an agent shows its command, and the button copies the one on the screen', async () => {
  const element = (more) => ({ hidden: false, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, addEventListener(_, click) { this.click = click; }, ...more });
  for (const refuses of [false, true]) {
    const commands = agents.map(({ command }, i) => element({ textContent: `${command} `, hidden: i > 0 }));
    const picks = agents.map(() => element());
    const copy = element({ textContent: 'Copy', dataset: { copied: 'Copied' } });
    const copied = [];
    install({
      querySelectorAll: (what) => ({ '[data-command]': commands, '[data-agent]': picks })[what],
      querySelector: () => copy,
    }, { writeText: async (text) => { if (refuses) throw new Error('denied'); copied.push(text); } });
    for (const [i, { command }] of agents.entries()) {
      picks[i].click();
      assert.deepEqual(commands.map(({ hidden }) => hidden), agents.map((_, j) => i !== j));
      assert.deepEqual(picks.map(({ attributes }) => attributes['aria-pressed']), agents.map((_, j) => String(i === j)));
      await copy.click();
      assert.equal(copied.at(-1), refuses ? undefined : command);
      assert.equal(copy.textContent, refuses ? 'Copy' : 'Copied');
    }
  }
});

test('the commands of the site are the ones of the README', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const { command } of agents) for (const part of command.split(' && ')) assert.ok(readme.includes(`\`${part}\``), part);
});

test('the cuts of the name never meet, never leave the letters, and end up straight', () => {
  for (const t of [0, 0.4, 1.3, 2.9, 7.7]) {
    for (const pointer of [undefined, { x: 1500, y: 480, pull: 1 }]) {
      for (let x = -100; x <= 6100; x += 50) {
        let below = 0;
        for (let j = 1; j <= 7; j++) {
          const stretch = stretches(j).find(([a, b]) => x >= a && x <= b);
          if (!stretch) continue;
          const [low, high] = cut(j, x, t, 1, stretch[2], pointer);
          assert.ok(low - below > 30, `the band under cut ${j} is ${low - below} high at x ${x}, t ${t}`);
          assert.ok(high - low > 15, `cut ${j} closes at x ${x}, t ${t}`);
          assert.ok(high < stretch[2], `cut ${j} leaves the letter at x ${x}, t ${t}`);
          below = high;
          const straight = cut(j, x, t, 0, stretch[2], pointer);
          assert.deepEqual(straight, cut(j, 0, 0, 0));
        }
      }
    }
  }
});
