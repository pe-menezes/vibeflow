// What a visitor does on a page of the site: reads it in either language, changes the language and
// the theme, copies a command and sends a message. The scripts of the components run as they are
// written, against stand-ins; nothing is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import en from '../site/src/i18n/en.ts';
import ptBr from '../site/src/i18n/pt-br.ts';
import { switchLanguagePath } from '../site/src/lib/language-path.js';
import { nextTheme } from '../site/src/lib/theme.js';

const src = new URL('../site/src/', import.meta.url);
const read = (path) => readFileSync(new URL(path, src), 'utf8');

// The script of a component, run with these names around it.
function run(path, around, tag = '<script>') {
  const source = read(path);
  const start = source.indexOf(tag) + tag.length;
  const code = stripTypeScriptTypes(source.slice(start, source.indexOf('</script>', start)));
  new Function(...Object.keys(around), code)(...Object.values(around));
}

test('every text a page asks for exists in both languages', () => {
  assert.deepEqual(Object.keys(ptBr), Object.keys(en));
  for (const [key, text] of Object.entries(en)) assert.equal(typeof ptBr[key], typeof text, key);
  for (const file of readdirSync(src, { recursive: true }).filter((name) => /\.(astro|js)$/.test(name))) {
    for (const [, key] of read(file).matchAll(/\bt\.(\w+)/g)) assert.ok(key in en, `${file} asks for ${key}`);
  }
});

test('the language link keeps the page', () => {
  assert.equal(switchLanguagePath('/en/commands/', 'en'), '/pt-br/commands/');
  assert.equal(switchLanguagePath('/pt-br/anatomy', 'pt-br'), '/en/anatomy');
  assert.equal(switchLanguagePath('/pt-br/', 'pt-br'), '/en/');
  assert.equal(switchLanguagePath('/en', 'en'), '/pt-br');
});

test('the theme button changes what the page shows, and the choice is there before the next page paints', () => {
  assert.equal(nextTheme(undefined, true), 'light', 'the system is dark and nothing was chosen');
  assert.equal(nextTheme(undefined, false), 'dark');
  assert.equal(nextTheme('light', true), 'dark', 'the choice wins over the system');
  const open = (saved, reduce = false) => {
    const html = { dataset: {}, classList: new Set() };
    run('layouts/Layout.astro', {
      document: { documentElement: html },
      localStorage: { getItem: () => saved },
      matchMedia: () => ({ matches: reduce }),
    }, '<script is:inline>');
    return html;
  };
  assert.equal(open('dark').dataset.theme, 'dark');
  assert.equal(open('light').dataset.theme, 'light');
  assert.equal(open(null).dataset.theme, undefined, 'with no choice, the system');
  assert.ok(open(null).classList.has('motion-ok'));
  assert.ok(!open(null, true).classList.has('motion-ok'), 'who asks for less motion gets none');
});

test('a copy button copies its command and says so, and does not say so when the browser refuses', async () => {
  for (const refuses of [false, true]) {
    const button = { textContent: 'Copy', dataset: { copy: 'npx setup-vibeflow@latest --cursor', copied: 'Copied!' }, addEventListener(_, click) { this.click = click; } };
    const copied = [];
    let restore = () => {};
    run('components/Editions.astro', {
      document: { querySelectorAll: () => [button] },
      navigator: { clipboard: { writeText: async (text) => { if (refuses) throw new Error('denied'); copied.push(text); } } },
      window: { setTimeout: (done) => { restore = done; } },
    });
    await button.click();
    assert.deepEqual(copied, refuses ? [] : [button.dataset.copy]);
    assert.equal(button.textContent, refuses ? 'Copy' : 'Copied!');
    restore();
    assert.equal(button.textContent, 'Copy');
  }
});

test('a message that fails says so and keeps what was typed; one that goes shows the thanks', async () => {
  const button = { textContent: 'Send', disabled: false, dataset: { sending: 'Sending' } };
  const form = { action: 'https://formspree.io/f/x', querySelector: () => button, addEventListener(_, submit) { this.submit = submit; } };
  const body = { hidden: false };
  const success = { hidden: true, focus() { this.focused = true; } };
  const error = { textContent: '', dataset: { message: 'It failed' } };
  const answers = [() => ({ ok: false }), () => { throw new Error('offline'); }, () => ({ ok: true })];
  run('components/ContactForm.astro', {
    document: { getElementById: (id) => ({ 'contact-form': form, 'contact-body': body, 'form-success': success, 'form-error': error })[id] },
    fetch: async () => answers.shift()(),
    FormData: class {},
  });
  for (const why of ['refused', 'offline']) {
    const sending = form.submit({ preventDefault() {} });
    assert.equal(button.disabled, true, 'one message at a time');
    assert.equal(error.textContent, '', 'the old error is gone while it sends');
    await sending;
    assert.equal(error.textContent, 'It failed', why);
    assert.equal(button.disabled, false);
    assert.equal(button.textContent, 'Send');
    assert.equal(body.hidden, false, 'the form stays, with what was typed');
  }
  await form.submit({ preventDefault() {} });
  assert.equal(body.hidden, true);
  assert.equal(success.hidden, false);
  assert.ok(success.focused, 'who listens to the page hears it');
  assert.equal(error.textContent, '');
});
