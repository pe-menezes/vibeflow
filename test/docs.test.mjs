// What a person copies or clicks in the documents: a link leads somewhere, a command exists, and
// the installer takes the options that are written there.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

const EDITIONS = ['cli', 'copilot', 'cursor', 'opencode', 'plugins/vibeflow'].map((folder) => `${folder}/README.md`);
const DOCS = [
  ...readdirSync(ROOT).filter((name) => name.endsWith('.md') && name !== 'CHANGELOG.md'),
  ...readdirSync(join(ROOT, 'docs'), { recursive: true }).map((name) => `docs/${name.replaceAll('\\', '/')}`).filter((name) => name.endsWith('.md')),
  ...EDITIONS,
];
// These two are also read away from the repository: on npm, and at the root of the mirror.
const ALONE = ['cli/README.md', 'plugins/vibeflow/README.md'];

const prose = (text) => text.replace(/^(```|~~~)[^]*?^\1.*$/gm, '').replace(/`[^`\n]*`/g, '');
const links = (text) => [...prose(text).matchAll(/\]\(<?([^)\s>]+)|\s(?:href|src|srcset)="([^"\s]+)/g)].map((match) => match[1] ?? match[2]);
// The anchors GitHub gives the headings of a file.
const anchors = (text) => [...text.replace(/^(```|~~~)[^]*?^\1.*$/gm, '').matchAll(/^#+ +(.+?) *$/gm)].map(([, title]) => title.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-'));

test('every link inside the repository leads to a file, and to a heading that is there', () => {
  const broken = [];
  for (const file of DOCS) {
    for (const link of links(read(file))) {
      if (/^[a-z]+:/i.test(link)) continue;
      const [path, anchor] = link.split('#');
      const target = path ? normalize(join(dirname(file), decodeURIComponent(path))) : file;
      if (path && ALONE.includes(file)) broken.push(`${file}: ${link} only works inside the repository`);
      else if (!existsSync(join(ROOT, target))) broken.push(`${file}: ${link}`);
      else if (anchor && !anchors(read(target)).includes(anchor)) broken.push(`${file}: ${link} (no such heading)`);
    }
  }
  assert.deepEqual(broken, []);
});

test('every command and every option of the installer that is written there exists', () => {
  const commands = readdirSync(join(ROOT, 'plugins/vibeflow/skills'));
  const [, options] = /const EDITION_OPTIONS = \{(.*)\};\nconst OPTIONS/.exec(read('cli/index.js'));
  const wrong = [];
  for (const file of DOCS) {
    const text = read(file);
    for (const [written, name] of text.matchAll(/(?<![\w.-])\/vibeflow[:-]([a-z-]+)/g)) if (!commands.includes(name)) wrong.push(`${file}: ${written}`);
    for (const [line] of text.matchAll(/setup-vibeflow(?:@\S+)? --[^\n`|]*/g)) {
      for (const option of line.match(/--[a-z-]+/g)) if (!options.includes(`'${option}'`) && !['--force', '--team', '--help'].includes(option)) wrong.push(`${file}: ${line}`);
    }
  }
  assert.deepEqual(wrong, []);
});
