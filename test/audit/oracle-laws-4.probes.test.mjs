// vibeflow-probe: oracle-laws-4
// Behavior probes from the independent audit of oracle-laws part 4: the site (en
// and pt-br), the READMEs and the command descriptions of the four editions telling
// the Rules behavior the skills carry. In this repository the prompt and its
// description are the product, so a probe reads the texts a reader meets and checks
// a property of all of them, or what one file says against what another says, where
// the executor's tests (test/site-rules.test.mjs, test/editions-rules.test.mjs)
// match words of one key or one description at a time. Measured in this audit:
// sabotages S1, S3, S4, S6 and S7 left both executor tests green.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { i18nEntries } from '../../site/scripts/home-rules.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ').trim();

const SITE = {
  en: i18nEntries(read('site/src/i18n/en.ts')),
  'pt-br': i18nEntries(read('site/src/i18n/pt-br.ts')),
};
const siteValues = (lang) => Object.entries(SITE[lang]).flatMap(([key, v]) => [v].flat().map((value) => [`${lang}.${key}`, value]));

// The description of a front matter, joined into one line: the plain, quoted and
// folded forms the four editions use.
function description(path) {
  const front = /^---\n([\s\S]*?)\n---\n/.exec(read(path));
  assert.ok(front, `${path} has front matter`);
  const lines = front[1].split('\n');
  const at = lines.findIndex((line) => line.startsWith('description:'));
  assert.notEqual(at, -1, `${path} has a description`);
  const body = [lines[at].slice('description:'.length)];
  for (const line of lines.slice(at + 1)) {
    if (!/^\s/.test(line)) break;
    body.push(line);
  }
  return flat(body.join(' ')).replace(/^[>|][+-]?\s*/, '').replace(/^(['"])(.*)\1$/, '$2');
}

const WORKFLOWS = ['gen-spec', 'implement', 'audit', 'hotfix', 'quick', 'prompt-pack'];
const DESCRIPTIONS = WORKFLOWS.flatMap((w) => [
  `plugins/vibeflow/skills/${w}/SKILL.md`,
  `cursor/skills/vibeflow-${w}/SKILL.md`,
  `copilot/github/prompts/vibeflow-${w}.prompt.md`,
  `opencode/commands/vibeflow-${w}.md`,
]);
const READMES = ['README.md', 'plugins/vibeflow/README.md', 'cursor/README.md', 'copilot/README.md', 'opencode/README.md'];

// Every sentence, clause or table cell (split at ". ", "; " and " | ") that names
// the Rules: field, with where it came from. A clause about changing an approved
// rule (the lock's `Decision:` line) is an obligation on the change, not on carrying
// the field, and stays out.
function rulesClauses() {
  const sources = [
    ...siteValues('en'),
    ...siteValues('pt-br'),
    ...DESCRIPTIONS.map((path) => [path, description(path)]),
    ...READMES.map((path) => [path, flat(read(path))]),
  ];
  return sources.flatMap(([where, text]) =>
    text
      .split(/(?<=[.;])\s+|\s+\|\s+/)
      .filter((clause) => clause.includes('Rules:') && !clause.includes('Decision:'))
      .map((clause) => [where, clause]),
  );
}

// Contract: part 4 of the spec and I5: a spec without `Rules:` runs as before, so no text a reader meets (the site in both languages, the five READMEs, the six command descriptions in the four editions) says or implies that a check, a spec or a DoD has to carry `Rules:`. Read clause by clause, a clause that names `Rules:` carries no word of obligation and does not put the field on every spec or check.
// Breaks when: a rewrite turns the optional field into an obligation in words other than "Rules: are mandatory", such as "a Rules: field that every functional check must carry" (sabotage S1 on en.ts), "each carrying Rules: with source and limits" (S6 on the gen-spec description) or "oracle tests for Rules:, which each spec must carry" (S7 on the implement description), so an older spec reads as broken and a user adds rules nobody decided, against D1.
// Not covered by: test/site-rules.test.mjs and test/editions-rules.test.mjs reject only "Rules:/rules/regras are|is|são|é mandatory|required|obrigatória" and "every|all|toda|todo spec|DoD ... must|requires|exige|precisa ... Rules:" in that order; S1, S6 and S7 left both green (measured in this audit).
test('no clause that names Rules: makes the field an obligation, in the site, the READMEs or any edition description', () => {
  const clauses = rulesClauses();
  assert.ok(clauses.length >= 20, `expected the Rules: clauses of the texts, found ${clauses.length}`);
  const obligation = /\b(must|mandatory|required|requires?|always|needs? to|obrigatóri[ao]s?|precisam?|devem?|exigem?|sempre)(?![\p{L}])/iu;
  const everywhere = /\b(every|each|all|any|toda|todo|todas|todos|cada|qualquer)\s+(functional\s+)?(DoD\s+)?(specs?|checks?|DoD|features?)\b/i;
  // A quantifier over something other than the rules themselves, right before the field ("each carrying Rules:").
  const quantified = /\b(every|each|all|cada|toda|todo|todas|todos)\s+(?!rules?\b|regras?\b)[^,;.()]{0,25}\bRules:/i;
  const offenders = clauses.filter(([, clause]) => obligation.test(clause) || everywhere.test(clause) || quantified.test(clause));
  assert.deepEqual(
    offenders.map(([where, clause]) => `${where}: ${clause}`),
    [],
    'a clause that names Rules: reads as an obligation',
  );
});

// Contract: L4 of part 3b, carried to the site by part 4: where the hotfix workflow proves a regression in rule-covered code without a property-testing library (an example test that cites the rule's id), the site's hotfix text, in each language, names that path next to the oracle one, so the page does not tell a reader without a library to add the regression to an oracle that cannot exist.
// Breaks when: the parenthesis with the no-library path leaves cmdHotfixRedProof in one language (sabotage S3 on en.ts), or the skill gains the path and the site never does.
// Not covered by: test/site-rules.test.mjs checks cmdHotfixRedProof only for "oracle", "rule"/"regra" and "## Deviations"; S3 left it green (measured in this audit).
test('L4 on the site: the hotfix key names the no-library path the hotfix workflow has, in both languages', () => {
  const editions = ['plugins/vibeflow/skills/hotfix/SKILL.md', 'cursor/skills/vibeflow-hotfix/SKILL.md', 'copilot/github/prompts/vibeflow-hotfix.prompt.md'];
  const noLibrary = editions.map((path) => /without a property-testing library, as an example test that cites the rule's id/.test(flat(read(path))));
  assert.ok(noLibrary.every(Boolean), 'the hotfix workflow in each edition has the no-library path');
  const pattern = { en: /example test[^.]*\bid\b|\bid\b[^.]*example test/i, 'pt-br': /teste de exemplo[^.]*\bid\b|\bid\b[^.]*teste de exemplo/i };
  for (const lang of ['en', 'pt-br']) {
    const text = SITE[lang].cmdHotfixRedProof;
    assert.match(text, /\boracle\b/i, `${lang}: cmdHotfixRedProof names the oracle path`);
    assert.match(text, pattern[lang], `${lang}: cmdHotfixRedProof names the example test that cites the id`);
  }
});

// Contract: part 4 asks en and pt-br to tell the same behavior; the approved names stay in English in both (`Rules:`, `R<n>`, `Source:`, `Limits:`, sabotage case, generated action sequences, mutation check, oracle, plus the report and trace headings and the lock script). So, key by key, the set of those names a site text carries is the same in en and pt-br.
// Breaks when: a key loses or gains a piece of the Rules behavior in one language only, such as the Risk code key of en dropping "alongside the mutation check on code covered by Rules:" (sabotage S4) while pt-br keeps it.
// Not covered by: test/site-rules.test.mjs reads cmdGenSpecRiskCode and cmdGenSpecMarkers for nothing beyond being rendered, and compares no key across languages; S4 left it green (measured in this audit).
test('en and pt-br carry the same Rules vocabulary, key by key, across the whole site', () => {
  const NAMES = ['Rules:', 'R<n>', 'Source:', 'Limits:', '### Rules', '## Clarifications', '## Deviations', 'rules-lock.mjs', 'mutation check', 'sabotage case', 'generated action sequences', 'oracle'];
  const carried = (text) => NAMES.filter((name) => new RegExp(`(^|[^\\w])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text));
  const keys = Object.keys(SITE.en).filter((key) => Object.hasOwn(SITE['pt-br'], key));
  assert.ok(keys.length > 300, `expected the site's shared keys, found ${keys.length}`);
  const differ = [];
  for (const key of keys) {
    const en = carried([SITE.en[key]].flat().join(' '));
    const pt = carried([SITE['pt-br'][key]].flat().join(' '));
    if (en.join('|') !== pt.join('|')) differ.push(`${key}: en [${en}] pt-br [${pt}]`);
  }
  const withRules = keys.filter((key) => carried([SITE.en[key]].flat().join(' ')).length > 0);
  assert.ok(withRules.length >= 8, `expected the keys that tell the Rules behavior, found ${withRules.length}`);
  assert.deepEqual(differ, [], 'a key tells a different piece of the Rules behavior in en and pt-br');
});
