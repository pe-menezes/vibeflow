// Behavior probes from the independent audit of the Hermes Agent edition, part 2: `audit`,
// `implement` and `stats` tell a Hermes session to reach the loop kit the way a Codex session
// does — resolve `${CLAUDE_SKILL_DIR}` as the directory of the SKILL.md being read and run the
// command again — instead of landing in the "kit not installed" case written for an old Claude
// Code or an unknown host. The implementer's contract tests pin the two key sentences and the
// kit paragraph of `audit`. Case 1 pins that the Claude Code and unknown-host cases of `audit`
// and `stats` never name Hermes. Case 2 pins that the path the sentence tells the hosts to
// resolve really reaches the scripts each skill names, and that the `implement` kit path is
// followed by one parenthetical that names exactly the hosts of the `audit` never-substituted
// rule. The opencode-kit-path probe's case 1 judges the sentences of the three skills that
// resolve the kit path and name a host of that rule against the rule's host list, each host
// named once. Each case states, as comments, the contract it protects, the plausible regression
// that breaks it and why the implementer's tests did not catch it.
// Run with: node --test test/*.test.mjs test/audit/*.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditAsRead } from '../audit-text.mjs';
import { neverSubstitutedHosts } from '../kit-path-hosts.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const SKILLS = {
  audit: 'plugins/vibeflow/skills/audit/SKILL.md',
  implement: 'plugins/vibeflow/skills/implement/SKILL.md',
  stats: 'plugins/vibeflow/skills/stats/SKILL.md',
};
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ');
// Sentences of a skill body, split on a period followed by a space; a parenthetical that closes
// a sentence stays inside it, so "(in OpenCode, Codex and Hermes, …)" is judged with the sentence it ends.
const sentences = (text) => flat(text).split(/(?<=\.)\s+/);
// The `implement` kit path and the parenthetical that tells the hosts which do not substitute the variable where the kit is.
const KIT_PAREN = /`\$\{CLAUDE_SKILL_DIR\}\/loop\/` \(in ([^()]*?), `loop\/` in the directory of this SKILL\.md\)/;
const hostList = (list) => list.split(/, | and /);
const count = (text, word) => (text.match(new RegExp(`\\b${word}\\b`, 'g')) ?? []).length;
// The hosts that do not substitute the variable are the ones the `audit` rule "In … the variable is never substituted" lists; Codex and Hermes stay the floor.
const FLOOR = ['Codex', 'Hermes'];
const joinHosts = (hosts) => (hosts.length > 1 ? `${hosts.slice(0, -1).join(', ')} and ${hosts.at(-1)}` : hosts.join(''));
// Null when the sentence with the kit path names exactly `hosts` in its parenthetical, in any order, each once in the sentence; otherwise what is wrong.
const kitParenProblem = (text, hosts) => {
  const sentence = sentences(text).find((s) => s.includes('`${CLAUDE_SKILL_DIR}/loop/`'));
  if (!sentence) return 'no sentence names `${CLAUDE_SKILL_DIR}/loop/`';
  const match = KIT_PAREN.exec(sentence);
  if (!match) return `the kit path is not followed by "(in <hosts>, \`loop/\` in the directory of this SKILL.md)": ${sentence}`;
  const named = hostList(match[1]);
  const missing = hosts.filter((host) => !named.includes(host));
  const unknown = named.filter((host) => !hosts.includes(host));
  if (missing.length || unknown.length) return `the parenthetical names ${match[1]}; missing [${missing}], not a never-substituted host [${unknown}]: ${sentence}`;
  const repeated = hosts.filter((host) => count(sentence, host) !== 1);
  if (repeated.length) return `each host is named once in the sentence, inside the parenthetical; not so for [${repeated}]: ${sentence}`;
  return null;
};

// Contract: the sentences that send an old Claude Code, or a host that does not know the variable, to the "kit not installed" (`audit`) or "update Claude Code" (`stats`) case never name Hermes, because a Hermes session that read its name there would record `Review package: none (kit not installed)` or tell its user to update Claude Code, with the kit installed beside the skill.
// Breaks when: a maintainer lists Hermes among the hosts of the Claude Code tail ("In Claude Code and Hermes the variable was not substituted…") while leaving the key sentence intact, so the key sentence's test stays green and the Hermes reader meets two contradicting cases.
// Not covered by: audit-contracts pins the exact tail between the key sentence and "the kit counts as not installed" in `audit`; loop-stats checks only the order of the `stats` sentences, not the words of the Claude Code tail, so Hermes added there passes.
test('Hermes kit path: the Claude Code and unknown-host cases of audit and stats never name Hermes', () => {
  const audit = flat(read(SKILLS.audit));
  const auditTail = /The kit counts as not installed in Claude Code before 2\.1\.69[^]*?at the resolved path\./.exec(audit)?.[0];
  assert.ok(auditTail, 'audit: the old Claude Code and unknown-host cases are one sentence ending with "at the resolved path."');
  assert.doesNotMatch(auditTail, /Hermes/, `audit: the old Claude Code case leaves Hermes out: ${auditTail}`);
  const stats = flat(read(SKILLS.stats));
  const rule = /\* When the command still shows `\$\{CLAUDE_SKILL_DIR\}`[^*]*/.exec(stats)?.[0] ?? '';
  const claude = /In Claude Code the variable was not substituted[^]*?report the rest\./.exec(rule)?.[0];
  assert.ok(claude, 'stats: the old Claude Code case ends with "report the rest."');
  assert.doesNotMatch(claude, /Hermes/, `stats: the old Claude Code case leaves Hermes out: ${claude}`);
  const notInstalled = /\* Otherwise, when the script is missing[^*]*/.exec(stats)?.[0] ?? '';
  assert.doesNotMatch(notInstalled, /Hermes|Codex/, `stats: the missing-kit case names no host: ${notInstalled}`);
});

// Contract: the path the sentence tells the hosts of the `audit` rule "In … the variable is never substituted" to resolve — the kit relative to the directory of the SKILL.md being read — reaches the scripts and files each skill names, so a session of any of those hosts following the sentence runs the kit instead of `node` answering "Cannot find module" and being read as a missing kit; and the `implement` kit path is followed by one parenthetical that names every host the `audit` rule "In … the variable is never substituted" names, in any order, and says the kit is `loop/` in the directory of the SKILL.md, with each host named once in that sentence.
// Breaks when: a skill moves to another depth (`skills/<group>/audit/`), the kit folder is renamed, or the `implement` parenthetical says `loop/` while the kit sits elsewhere, drops a host the `audit` rule names, or a new host is appended after the parenthetical ("…), and in OpenCode that same `loop/`") instead of joining its list; the test rebuilds the sentence with each host dropped and with that appendix, and checks the same check rejects every one.
// Not covered by: cli-kit probes check that the shared `audit` skill sits two levels above the kit, as `../implement/loop/` assumes; no test resolves `../implement/loop/` from the `stats` skill or `loop/` from the `implement` skill, and none launches a script through the resolved path; the opencode-kit-path probes check that every sentence of the three skills that resolves the kit path and names at least one host of the rule's list names each host of that list once (a kit-path sentence that names no host is outside that check), not that the `implement` kit path is followed by one parenthetical that holds that whole list and says `loop/`, with no host appended after it, which only this case checks.
test('Kit path: resolving ${CLAUDE_SKILL_DIR} as the directory of each SKILL.md reaches the kit scripts, and the implement parenthetical names the hosts of the never-substituted rule', () => {
  const dirOf = (path) => dirname(join(ROOT, path));
  const resolved = {
    audit: [join(dirOf(SKILLS.audit), '..', 'implement', 'loop', 'scripts', 'review-package.mjs'), join(dirOf(SKILLS.audit), '..', 'implement', 'loop', 'scripts', 'check-probes.mjs')],
    stats: [join(dirOf(SKILLS.stats), '..', 'implement', 'loop', 'scripts', 'loop-stats.mjs')],
  };
  for (const [name, scripts] of Object.entries(resolved)) {
    // The audit names check-probes in the kit file it points at for step 7,
    // which writes the kit as `<kit>`: read with the SKILL.md's own path for it.
    const body = flat(name === 'audit' ? auditAsRead('shared') : read(SKILLS[name]));
    for (const script of scripts) {
      const file = script.split('/').pop();
      assert.ok(body.includes(`\${CLAUDE_SKILL_DIR}/../implement/loop/scripts/${file}`), `${name}: names the script through the variable`);
      assert.ok(existsSync(script), `${name}: ${file} exists at the resolved path`);
      // No arguments: the script reaches its own usage check (exit 2 or 64), never node's module loader.
      const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
      assert.ok([2, 64].includes(result.status), `${name}: ${file} launched through the resolved path and refused the empty argument list: exit ${result.status}`);
      assert.doesNotMatch(result.stderr, /Cannot find module/, `${name}: ${file} was found at the resolved path`);
    }
  }
  const implement = flat(read(SKILLS.implement));
  const hosts = neverSubstitutedHosts(FLOOR);
  assert.equal(kitParenProblem(implement, hosts), null, `implement: ${kitParenProblem(implement, hosts)}`);
  // Equal force: the same check rejects the sentence with any host dropped from the list, and with a host appended after it.
  const [paren, list] = KIT_PAREN.exec(implement);
  for (const dropped of hosts) {
    const rest = hosts.filter((host) => host !== dropped);
    const narrowed = implement.replace(paren, () => paren.replace(list, () => joinHosts(rest)));
    assert.notEqual(kitParenProblem(narrowed, hosts), null, `implement: a parenthetical without ${dropped} is rejected`);
  }
  const appended = implement.replace(paren, () => `${paren}, and in ${hosts[0]} that same \`loop/\``);
  assert.notEqual(kitParenProblem(appended, hosts), null, `implement: ${hosts[0]} appended after the parenthetical is rejected`);
  assert.ok(existsSync(join(dirOf(SKILLS.implement), 'loop', 'orchestrator.md')), 'implement: orchestrator.md sits in loop/ beside the SKILL.md');
});
