// The ten commands in the six programs: the copies are what the source gives, and each file has
// what its program demands to load it. A program that does not like a header drops the command
// without a word, and nobody finds out.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { differences } from '../scripts/editions.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const COMMANDS = ['analyze', 'audit', 'discover', 'gen-spec', 'hotfix', 'implement', 'prompt-pack', 'quick', 'stats', 'teach'];

// The headers of a file, read as YAML reads the few forms they use: plain or quoted on one line, or
// folded (>) over the next ones. Anything else fails here, before a program fails to read it.
function headers(path) {
  const [, head] = /^---\n([\s\S]*?)\n---\n/.exec(read(path)) || [];
  assert.ok(head, `${path} opens with its headers`);
  const out = {};
  for (const [, key, value] of head.matchAll(/^([\w-]+):[ ]?(.*(?:\n[ ]+.*)*)$/gm)) {
    const quoted = /^"([^"\\]*)"$|^'([^']*)'$/.exec(value);
    const folded = /^>-?\n/.test(value);
    assert.ok(quoted || folded || /^[\p{L}\p{N}](?!.*(: | #))[^\n]*$/u.test(value), `${path}: ${key} is not safe YAML`);
    out[key] = quoted ? quoted[1] ?? quoted[2] : value.replace(/^>-?\n/, '').replace(/\s*\n\s*/g, ' ').trim();
  }
  return out;
}
const names = (folder) => readdirSync(join(ROOT, folder)).filter((name) => name !== '.DS_Store').sort();

test('the copies for Copilot, Cursor and OpenCode are what the source gives (node scripts/editions.mjs)', () => {
  assert.deepEqual(differences(), { write: [], remove: [] });
});

test('Claude Code, Codex, Hermes and OpenCode load the ten skills of the source', () => {
  assert.deepEqual(names('plugins/vibeflow/skills'), COMMANDS);
  for (const name of COMMANDS) {
    const path = `plugins/vibeflow/skills/${name}/SKILL.md`;
    // The installer takes one file of each skill to OpenCode, and the copies come from that one.
    assert.deepEqual(names(`plugins/vibeflow/skills/${name}`), ['SKILL.md'], name);
    const { name: id, description, ...others } = headers(path);
    assert.equal(id, name, `${path}: OpenCode loads a skill only when its name is the name of its folder`);
    assert.deepEqual(others, {}, `${path}: Codex refuses a header it does not know, and with allowed-tools Claude Code denied in claude -p what was not on the list`);
    assert.ok(description.length <= 1024 && !/[<>]/.test(description), `${path}: Codex and Copilot refuse a description over 1,024 characters, and Codex one with < or >`);
  }
});

test('each program finds the ten commands under the name and the headers it asks for', () => {
  for (const folder of ['copilot/github/skills', 'cursor/skills']) assert.deepEqual(names(folder), COMMANDS.map((name) => `vibeflow-${name}`));
  assert.deepEqual(names('opencode/commands'), COMMANDS.map((name) => `vibeflow-${name}.md`));
  for (const name of COMMANDS) {
    const { description } = headers(`plugins/vibeflow/skills/${name}/SKILL.md`);
    assert.match(description, /\bUse (once, )?(when|before|after)\b/, `${name}: an agent chooses a skill by when its description says to use it`);
    // Copilot and Cursor load a skill only when its name is the name of its folder.
    for (const folder of ['copilot/github/skills', 'cursor/skills']) assert.deepEqual(headers(`${folder}/vibeflow-${name}/SKILL.md`), { name: `vibeflow-${name}`, description });
    assert.deepEqual(headers(`opencode/commands/vibeflow-${name}.md`), { description });
    assert.match(read(`opencode/commands/vibeflow-${name}.md`), new RegExp(`\`${name}\` skill[^]*\\$ARGUMENTS`), 'it loads the skill and passes on what the person typed');
  }
});

test('the rule of each program is always on and names the ten commands', () => {
  assert.equal(headers('copilot/github/instructions/vibeflow/vibeflow.instructions.md').applyTo, '**');
  assert.equal(headers('cursor/rules/vibeflow.mdc').alwaysApply, 'true');
  for (const path of ['copilot/github/instructions/vibeflow/vibeflow.instructions.md', 'cursor/rules/vibeflow.mdc', 'copilot/AGENTS.md', 'cursor/AGENTS.md', 'opencode/AGENTS.md']) {
    assert.deepEqual([...read(path).matchAll(/^- `\/vibeflow-([a-z-]+)`/gm)].map(([, name]) => name).sort(), COMMANDS, path);
  }
});
