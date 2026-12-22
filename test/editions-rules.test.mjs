// Checks on the four editions' command descriptions and the three file-based edition READMEs
// (Cursor, Copilot, OpenCode) for cohesion with oracle-laws:
//
// * `audit` frontmatter description in all four editions pairs risk-code sabotage with the
//   mutation check on code covered by `Rules:`;
// * the `--probes` / `audit` line in `cursor/README.md`, `copilot/README.md` and
//   `opencode/README.md` pairs risk-code sabotage with the mutation check on code covered by
//   `Rules:`;
// * `gen-spec` frontmatter description in all four editions mentions optional `Rules:` with
//   source and limits;
// * `implement` frontmatter description in all four editions mentions oracle tests for `Rules:`;
// * none of these texts claims that `Rules:` are mandatory or leaks earlier vocabulary.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reference, skillStep } from './audit-text.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function descriptionText(content, file) {
  const frontmatter = content.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(frontmatter, `${file} must start with YAML frontmatter`);
  const lines = frontmatter[1].split('\n');
  const at = lines.findIndex((line) => /^description:(?:[ \t]|$)/.test(line));
  if (at === -1) return undefined;
  const unread = (why) => assert.fail(`${file}: the description is in a form this test does not read (${why})`);
  const blank = (line) => /^[ \t]*$/.test(line);
  const value = lines[at].slice('description:'.length).replace(/^[ \t]+|[ \t]+$/g, '');
  const after = lines.slice(at + 1);
  const indented = after.findIndex((line) => !blank(line) && !/^[ \t]/.test(line));
  const body = indented === -1 ? after : after.slice(0, indented);
  const block = /^([>|])[+-]?(?:[ \t]+#.*)?$/.exec(value);
  if (block) {
    while (body.length && blank(body.at(-1))) body.pop();
    const first = body.find((line) => !blank(line));
    if (!first) return '';
    const indent = first.match(/^ */)[0];
    if (!indent) unread('a block line indented with a tab');
    const text = body.map((line) => {
      if (blank(line)) {
        if (line.includes('\t')) unread('a blank block line with a tab');
        return '';
      }
      if (!line.startsWith(indent)) unread('a block line indented less than its first line');
      return line.slice(indent.length).replace(/[ \t]+$/, '');
    });
    if (block[1] === '|') return text.join('\n');
    let out = '';
    let empty = 0;
    let previous;
    for (const line of text) {
      if (!line) {
        empty += 1;
        continue;
      }
      if (previous === undefined) out += '\n'.repeat(empty);
      else if (/^[ \t]/.test(line) || /^[ \t]/.test(previous)) out += '\n'.repeat(empty + 1);
      else out += empty ? '\n'.repeat(empty) : ' ';
      out += line;
      previous = line;
      empty = 0;
    }
    return out;
  }
  if (/^[>|]/.test(value)) unread(`block header \`${value}\``);
  if (body.some((line) => !blank(line))) unread('the value continues on the next line');
  const commentOnly = (rest) => /^(?:[ \t]+#.*)?$/.test(rest);
  if (value.startsWith("'")) {
    const single = /^'((?:[^']|'')*)'(.*)$/.exec(value);
    if (!single) unread('a single-quoted value that does not close on its line');
    if (!commentOnly(single[2])) unread('text after the closing quote');
    return single[1].replace(/''/g, "'");
  }
  if (value.startsWith('"')) {
    const double = /^("(?:[^"\\]|\\.)*")(.*)$/.exec(value);
    if (!double) unread('a double-quoted value that does not close on its line');
    if (!commentOnly(double[2])) unread('text after the closing quote');
    try {
      return JSON.parse(double[1]);
    } catch {
      return unread('a double-quoted value with an escape outside JSON');
    }
  }
  if (value.startsWith('#')) return '';
  if (/^(?:[,[\]{}&*!%@`]|[-?:](?:[ \t]|$))/.test(value)) unread(`a value starting with \`${value[0]}\``);
  const plain = value.replace(/[ \t]+#.*$/, '');
  if (/:(?:[ \t]|$)/.test(plain)) unread('a plain value with `: ` inside or `:` at the end');
  return plain;
}

function editionFiles(workflow) {
  return [
    ['shared', `plugins/vibeflow/skills/${workflow}/SKILL.md`],
    ['cursor', `cursor/skills/vibeflow-${workflow}/SKILL.md`],
    ['copilot', `copilot/github/prompts/vibeflow-${workflow}.prompt.md`],
    ['opencode', `opencode/commands/vibeflow-${workflow}.md`],
  ];
}

const EDITION_READMES = [
  'cursor/README.md',
  'copilot/README.md',
  'opencode/README.md',
];

test('audit description in all four editions pairs risk-code sabotage with mutation check on Rules:', () => {
  for (const [edition, file] of editionFiles('audit')) {
    const desc = descriptionText(read(file), file);
    assert.ok(desc, `${edition} (${file}) must have a description`);
    assert.match(desc, /sabotages risk code/i, `${edition}: audit description mentions sabotaging risk code`);
    assert.match(desc, /mutation check/i, `${edition}: audit description mentions mutation check alongside risk-code sabotage`);
    assert.ok(desc.includes('Rules:'), `${edition}: audit description mentions Rules:`);
  }
});

test('edition READMEs pair --probes risk-code sabotage with mutation check on Rules:', () => {
  for (const file of EDITION_READMES) {
    const lines = read(file).split('\n');
    const probeLines = lines.filter((line) => /--probes/.test(line) && /sabotages risk code/i.test(line));
    assert.ok(probeLines.length > 0, `${file} must have an audit --probes line mentioning risk-code sabotage`);
    for (const line of probeLines) {
      assert.match(line, /mutation check/i, `${file}: --probes line mentions mutation check alongside risk-code sabotage`);
      assert.ok(line.includes('Rules:'), `${file}: --probes line mentions Rules:`);
    }
  }
});

test('gen-spec description in all four editions mentions optional Rules: with source and limits', () => {
  for (const [edition, file] of editionFiles('gen-spec')) {
    const desc = descriptionText(read(file), file);
    assert.ok(desc, `${edition} (${file}) must have a description`);
    assert.ok(desc.includes('Rules:'), `${edition}: gen-spec description mentions Rules:`);
    assert.match(desc, /optional/i, `${edition}: gen-spec description states Rules: are optional`);
    assert.match(desc, /source and limits/i, `${edition}: gen-spec description mentions source and limits`);
  }
});

test('implement description in all four editions mentions oracle tests and no-library example tests for Rules:', () => {
  for (const [edition, file] of editionFiles('implement')) {
    const desc = descriptionText(read(file), file);
    assert.ok(desc, `${edition} (${file}) must have a description`);
    assert.ok(desc.includes('Rules:'), `${edition}: implement description mentions Rules:`);
    assert.match(desc, /oracle tests?/i, `${edition}: implement description mentions oracle tests`);
    assert.match(desc, /example tests?/i, `${edition}: implement description mentions example tests without a property-testing library`);
    assert.match(desc, /without a property-testing library/i, `${edition}: implement description qualifies the no-library path`);
    assert.match(desc, /\bid\b/i, `${edition}: implement description mentions citing the rule id`);
    assert.match(
      desc,
      /when the spec carries Rules:|optional|for Rules:/i,
      `${edition}: implement description does not present Rules: as mandatory`,
    );
  }
});

test('cursor and opencode READMEs implement line mentions oracle tests and no-library example tests', () => {
  for (const file of ['cursor/README.md', 'opencode/README.md']) {
    const lines = read(file).split('\n');
    const implLines = lines.filter((line) => /\/vibeflow-implement\b/.test(line) && line.includes('Rules:'));
    assert.ok(implLines.length > 0, `${file} must have an implement line mentioning Rules:`);
    for (const line of implLines) {
      assert.match(line, /oracle tests?/i, `${file}: implement line mentions oracle tests`);
      assert.match(line, /example tests?/i, `${file}: implement line mentions example tests without a property-testing library`);
      assert.match(line, /without a property-testing library/i, `${file}: implement line qualifies the no-library path`);
      assert.match(line, /\bid\b/i, `${file}: implement line mentions citing the rule id`);
    }
  }
});

// The summary of what the audit does is its `description`, the only one the
// shared skill carries.
test('shared audit skill summary names the mutation check on code covered by Rules:', () => {
  const file = 'plugins/vibeflow/skills/audit/SKILL.md';
  const front = read(file).split('\n---\n')[0];
  const summary = /\ndescription: >\n([\s\S]*?)\n\S/.exec(front)?.[1]?.replace(/\s+/g, ' ');
  assert.ok(summary, `${file} must have a description`);
  assert.match(summary, /sabotages risk code/i, `${file}: summary mentions sabotaging risk code`);
  assert.match(summary, /mutation check/i, `${file}: summary mentions mutation check on code covered by Rules:`);
  assert.ok(summary.includes('Rules:'), `${file}: summary mentions Rules:`);
});

test('no edition description or README claims Rules: are mandatory or leaks earlier vocabulary', () => {
  const texts = [];
  for (const workflow of ['audit', 'gen-spec', 'implement']) {
    for (const [, file] of editionFiles(workflow)) {
      texts.push([file, descriptionText(read(file), file)]);
    }
  }
  for (const file of EDITION_READMES) {
    texts.push([file, read(file)]);
  }

  for (const [file, text] of texts) {
    assert.doesNotMatch(
      text,
      /\b(Rules:|rules)\s+(are|is)\s+(mandatory|required)\b/i,
      `${file}: must not claim Rules: are mandatory`,
    );
    assert.doesNotMatch(
      text,
      /\b(every|all)\s+(spec|DoD)[^.\n]{0,60}\b(must|requires?)\b[^.\n]{0,40}\bRules:/i,
      `${file}: must not claim every spec requires Rules:`,
    );
    assert.doesNotMatch(
      text,
      /\bLaws:|\bL<n>|\bAuthority:/,
      `${file}: no earlier vocabulary (Laws:, L<n>, Authority:)`,
    );
  }
});

// Who runs the sabotage and the mutation check is said in step 6, where it
// applies: the SKILL.md's part says a standalone audit runs it only with
// `--probes`, and the step in full, in the kit, runs the project's mutation tool
// first and hand sabotage for the rest.
test('R1 (part 5c): shared audit step 6 says who runs sabotage and mutation check, without the ambiguous "by hand" parenthesis', () => {
  const file = 'plugins/vibeflow/skills/audit/SKILL.md';
  const own = skillStep('shared', 6).replace(/\s+/g, ' ');
  const full = reference('sabotage', 'shared').replace(/\s+/g, ' ');
  assert.ok(own && full, `${file}: step 6 and the kit file it points at`);
  // Restoring "(by hand, with `--probes`)" fails this.
  assert.doesNotMatch(read(file), /\(by hand, with `--probes`\)/, `${file}: ambiguous "(by hand, with --probes)" removed`);
  // Dropping the project's mutation tool or hand sabotage fails this.
  assert.match(full, /Where the project has a mutation tool \([^)]*\), it runs first on the changed lines, and hand sabotage covers what it cannot express/, `${file}: step 6 names the mutation tool and hand sabotage`);
  // Dropping the standalone-audit `--probes` condition fails this.
  assert.match(own, /A standalone audit without `--probes` records `Sabotage: skipped \(standalone audit; --probes runs it\)` under `### Sabotage` and skips the stage/, `${file}: step 6 keeps the --probes condition`);
});

// The root README's command table says only when to use each command, and the sentence
// that tells what `implement` proves a rule with carries the clause, in its own word order, so the
// root README is read there with its own phrase.
test('R2 (part 5c): root and plugin READMEs implement line name the no-library example-test path', () => {
  const rootSentence = read('README.md').replace(/\s+/g, ' ').split(/(?<=\.)\s+/).find((s) => s.startsWith('`implement` proves'));
  const cases = [
    ['README.md', rootSentence, /when the project has no property-testing library, with example tests that cite the rule's id/],
    ['plugins/vibeflow/README.md', read('plugins/vibeflow/README.md').split('\n').find((l) => l.startsWith('| `implement` |')), /example tests citing the rule id without a property-testing library/],
  ];
  for (const [file, line, noLibrary] of cases) {
    assert.ok(line, `${file}: implement line`);
    // Removing the no-library example-test path fails this.
    assert.match(line, /oracle tests/, `${file}: implement line mentions oracle tests`);
    assert.match(line, noLibrary, `${file}: implement line names the no-library path`);
  }
});
