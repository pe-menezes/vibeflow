// Checks on the site's i18n sources (en and pt-br), with no build, for cohesion with the
// oracle-laws behavior across gen-spec, implement (and its loop), audit, hotfix, prompt-pack
// and quick:
//
// * each command's rendered keys in CommandsDocs.astro carry the new rules/oracle behavior in
//   both languages, with the approved field and technique names;
// * the old "property that names its oracle" wording in cmdGenSpecScenarios is gone;
// * no text in either language claims that Rules: are mandatory, and specs without Rules: keep
//   running as before;
// * no earlier vocabulary (Laws:, L<n>, Authority:) appears in the site's i18n files;
// * updated pt-br command keys contain no em-dash (—).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { i18nEntries } from '../site/scripts/home-rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const LANGS = ['en', 'pt-br'];
const COMMANDS_SRC = read('site/src/components/CommandsDocs.astro');
const COMMANDS_KEYS = new Set([...COMMANDS_SRC.matchAll(/\bt\.([A-Za-z0-9_]+)/g)].map((m) => m[1]));

const load = (lang) => i18nEntries(read(`site/src/i18n/${lang}.ts`));

const UPDATED_KEYS = [
  'cmdGenSpecScenarios',
  'cmdGenSpecMarkers',
  'cmdGenSpecRiskCode',
  'cmdGenSpecLiterals',
  'cmdImplementPhase4',
  'cmdImplementLoop',
  'cmdAuditDesc',
  'cmdAuditProbes',
  'cmdHotfixRedProof',
  'cmdPromptPackDesc',
  'cmdQuickWhen',
];

test('every key checked by this suite is actually rendered by CommandsDocs.astro', () => {
  for (const key of UPDATED_KEYS) {
    assert.ok(COMMANDS_KEYS.has(key), `CommandsDocs.astro does not use t.${key}`);
  }
});

for (const lang of LANGS) {
  test(`${lang}: gen-spec describes Rules:, R<n>, Source:, Limits: and ## Clarifications without the old oracle-property line`, () => {
    const t = load(lang);
    const scenarios = t.cmdGenSpecScenarios;
    assert.ok(scenarios.includes('Rules:'), `${lang}: cmdGenSpecScenarios mentions Rules:`);
    assert.ok(scenarios.includes('R<n>'), `${lang}: cmdGenSpecScenarios mentions R<n>`);
    assert.ok(scenarios.includes('Source:'), `${lang}: cmdGenSpecScenarios mentions Source:`);
    assert.ok(scenarios.includes('Limits:'), `${lang}: cmdGenSpecScenarios mentions Limits:`);
    assert.ok(scenarios.includes('## Clarifications'), `${lang}: cmdGenSpecScenarios mentions ## Clarifications for unsourced rules`);
    assert.match(
      scenarios,
      lang === 'en' ? /\buser decision\b/i : /\bdecisão do usuário\b/i,
      `${lang}: cmdGenSpecScenarios names a user decision as a Source:`,
    );
    assert.doesNotMatch(
      scenarios,
      /property that names its oracle|propriedade com o oráculo nomeado/i,
      `${lang}: old property-that-names-its-oracle wording is gone`,
    );

    const literals = t.cmdGenSpecLiterals;
    for (const token of ['Rules:', 'R<n>', 'Source:', 'Limits:']) {
      assert.ok(literals.includes(token), `${lang}: cmdGenSpecLiterals lists ${token}`);
    }
  });

  test(`${lang}: implement describes oracle tests, sabotage case, no-library example tests and optionality`, () => {
    const t = load(lang);
    const phase4 = t.cmdImplementPhase4;
    assert.ok(phase4.includes('Rules:'), `${lang}: cmdImplementPhase4 mentions Rules:`);
    assert.match(phase4, /\boracle\b/i, `${lang}: cmdImplementPhase4 mentions oracle`);
    assert.match(
      phase4,
      lang === 'en' ? /generates sequences of actions/i : /gera sequências de ações/i,
      `${lang}: cmdImplementPhase4 says the test generates action sequences`,
    );
    assert.match(
      phase4,
      lang === 'en' ? /model predicts independently/i : /model prevê por conta própria/i,
      `${lang}: cmdImplementPhase4 says the model predicts independently`,
    );
    assert.match(
      phase4,
      lang === 'en' ? /one case[^.]*deliberately wrong result[^.]*catches it/i : /um dos casos[^.]*resultado errado de propósito[^.]*detecta o erro/i,
      `${lang}: cmdImplementPhase4 says a case checks detection of a deliberately wrong result`,
    );
    assert.ok(phase4.includes('R<n>'), `${lang}: cmdImplementPhase4 mentions R<n>`);
    assert.match(
      phase4,
      lang === 'en' ? /after every step/i : /depois de cada passo|a cada passo/i,
      `${lang}: cmdImplementPhase4 mentions check after every step`,
    );
    assert.match(
      phase4,
      lang === 'en' ? /example tests/i : /testes de exemplo/i,
      `${lang}: cmdImplementPhase4 mentions no-library example tests`,
    );
    assert.match(
      phase4,
      lang === 'en' ? /without Rules:/i : /sem Rules:/i,
      `${lang}: cmdImplementPhase4 states specs without Rules: keep running as before`,
    );
  });

  // Rewritten in 5b-hash: the lock freezes the whole spec, and a change needs a Decision: in the ledger with the new hash.
  test(`${lang}: implement --loop describes rules-lock.mjs freezing the whole spec, with a Decision: by the new hash`, () => {
    const t = load(lang);
    const loop = t.cmdImplementLoop;
    assert.ok(loop.includes('rules-lock.mjs'), `${lang}: cmdImplementLoop mentions rules-lock.mjs`);
    assert.ok(loop.includes('Rules:'), `${lang}: cmdImplementLoop mentions Rules:`);
    assert.match(loop, lang === 'en' ? /whole spec/ : /spec inteira/, `${lang}: the whole spec is frozen`);
    assert.match(loop, /Decision:[^.;]*ledger[^.;]*hash|Decision:[^.;]*hash[^.;]*ledger/, `${lang}: a Decision: in the ledger with the new hash`);
  });

  test(`${lang}: audit describes mutation check on rule-covered code and ### Rules in the report`, () => {
    const t = load(lang);
    const audit = `${t.cmdAuditDesc} ${t.cmdAuditProbes}`;
    assert.match(
      audit,
      lang === 'en' ? /mutation testing on the code covered by the spec’s rules/i : /testes de mutation no código coberto pelas regras da spec/i,
      `${lang}: audit describes mutation testing of the code covered by Rules:`,
    );
    assert.ok(audit.includes('### Rules'), `${lang}: audit mentions ### Rules`);
    assert.ok(audit.includes('Rules:'), `${lang}: audit mentions Rules:`);
  });

  test(`${lang}: hotfix puts regressions in rule-covered code into the oracle first`, () => {
    const t = load(lang);
    const hotfix = t.cmdHotfixRedProof;
    assert.match(hotfix, /\boracle\b/i, `${lang}: cmdHotfixRedProof mentions oracle`);
    assert.match(
      hotfix,
      lang === 'en' ? /rule/i : /regra/i,
      `${lang}: cmdHotfixRedProof mentions rule-covered code`,
    );
    assert.ok(hotfix.includes('## Deviations'), `${lang}: cmdHotfixRedProof mentions ## Deviations`);
  });

  test(`${lang}: prompt-pack carries Rules: verbatim from the DoD and the proof instruction`, () => {
    const t = load(lang);
    const pack = t.cmdPromptPackDesc;
    assert.ok(pack.includes('Rules:'), `${lang}: cmdPromptPackDesc mentions Rules:`);
    assert.match(
      pack,
      lang === 'en' ? /\bverbatim\b/i : /\bliteralmente\b|\bliterais?\b|como estão/i,
      `${lang}: cmdPromptPackDesc states Rules: are carried verbatim`,
    );
    assert.match(pack, /\boracle\b/i, `${lang}: cmdPromptPackDesc mentions oracle proof instruction`);
  });

  test(`${lang}: quick preserves the rule and keeps its proof green`, () => {
    const t = load(lang);
    const quick = t.cmdQuickWhen;
    assert.match(quick, /\boracle\b/i, `${lang}: cmdQuickWhen mentions oracle`);
    assert.match(
      quick,
      lang === 'en'
        ? /preserves the rule and keeps its proof passing \(the oracle test or, without a property-testing library, the example tests that cite its id\)/i
        : /preserva a regra e mantém sua prova passando \(o teste de oracle ou, sem biblioteca de property testing, os testes de exemplo que citam seu id\)/i,
      `${lang}: cmdQuickWhen preserves the rule and keeps both forms of proof passing`,
    );
  });

  test(`${lang}: no text claims Rules: are mandatory and no earlier vocabulary leaks`, () => {
    const t = load(lang);
    const allText = Object.values(t)
      .flatMap((v) => (Array.isArray(v) ? v : [v]))
      .join('\n');

    assert.doesNotMatch(
      allText,
      /\b(Rules:|rules|regras?)\s+(are|is|são|é)\s+(mandatory|required|obrigatóri[ao]s?)\b/i,
      `${lang}: must not claim Rules: are mandatory`,
    );
    assert.doesNotMatch(
      allText,
      /\b(every|all|toda|todo)\s+(spec|DoD)[^.\n]{0,60}\b(must|requires?|exige|precisa)\b[^.\n]{0,40}\bRules:/i,
      `${lang}: must not claim every spec requires Rules:`,
    );
    assert.doesNotMatch(
      allText,
      /\bLaws:|\bL<n>|\bAuthority:/,
      `${lang}: no earlier vocabulary (Laws:, L<n>, Authority:)`,
    );
  });
}

test('pt-br: updated command keys contain no em-dash (—)', () => {
  const pt = load('pt-br');
  for (const key of UPDATED_KEYS) {
    assert.ok(!pt[key].includes('—'), `pt-br.${key} must not contain an em-dash`);
  }
});
