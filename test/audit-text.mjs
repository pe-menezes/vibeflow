// Where each part of the audit workflow lives, for the tests that read it.
//
// The audit's SKILL.md carries what every audit reads. What only one mode or a
// rare state needs lives in the loop kit, in a file the SKILL.md tells the
// model to read whole when that mode or state comes up:
//
//   knowledge-base.md             the knowledge base guard, when `.vibeflow/index.md`
//                                 is not at the root of the checkout
//   audit/sabotage-and-probes.md  steps 6 and 7 in full, and the restore of a
//                                 sabotage a dead attempt left in progress
//   audit/reaudit.md              `--reaudit <round-commit>`
//   audit/consolidate-hotfixes.md `--consolidate-hotfixes`
//
// The kit has one source in this repository; each edition names it by its own
// installed path, and a reference names it as `<kit>`. The functions here return
// a reference with `<kit>` written as the edition's kit path, so a check that
// looks for the edition's path finds it where the model reads it.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export const KIT_SOURCE = 'plugins/vibeflow/skills/implement/loop';

export const AUDIT_EDITIONS = {
  shared: { path: 'plugins/vibeflow/skills/audit/SKILL.md', kit: '${CLAUDE_SKILL_DIR}/../implement/loop' },
  cursor: { path: 'cursor/skills/vibeflow-audit/SKILL.md', kit: '.cursor/skills/vibeflow-implement/loop' },
  copilot: { path: 'copilot/github/prompts/vibeflow-audit.prompt.md', kit: '.github/vibeflow/loop' },
};

export const AUDIT_REFERENCES = {
  knowledgeBase: 'knowledge-base.md',
  sabotage: 'audit/sabotage-and-probes.md',
  reaudit: 'audit/reaudit.md',
  consolidation: 'audit/consolidate-hotfixes.md',
};

const readRepo = (path) => readFileSync(join(ROOT, path), 'utf8');

function edition(name) {
  const found = AUDIT_EDITIONS[name];
  if (!found) throw new Error(`unknown audit edition: ${name}`);
  return found;
}

// The SKILL.md (or prompt) of an edition, as it is on disk.
export function auditSkill(name) {
  return readRepo(edition(name).path);
}

// A reference as it is in the kit, or null when the kit does not have it.
export function referenceSource(key) {
  const file = AUDIT_REFERENCES[key];
  if (!file) throw new Error(`unknown audit reference: ${key}`);
  const path = join(KIT_SOURCE, file);
  return existsSync(join(ROOT, path)) ? readRepo(path) : null;
}

// A reference with `<kit>` written as the edition's kit path; '' when the kit
// does not have it, so a check that looks for a rule there fails on the rule.
export function reference(key, name = 'shared') {
  const text = referenceSource(key);
  return text === null ? '' : text.split('<kit>').join(edition(name).kit);
}

// A `## ` section of a text, from its heading line to the next `## ` heading
// at the start of a line, or the end; '' when there is none.
export function section(text, heading) {
  const start = text.startsWith(`${heading}\n`) ? 0 : text.indexOf(`\n${heading}`);
  if (start === -1) return '';
  const from = start === 0 ? 0 : start + 1;
  const next = text.indexOf('\n## ', from + heading.length);
  return text.slice(from, next === -1 ? text.length : next);
}

// Numbered step <n> of a text, from its line to the next numbered step, the
// next `## ` heading, or the end; '' when there is none.
export function stepIn(text, n) {
  const open = new RegExp(`(^|\\n)${n}\\. `);
  const match = open.exec(text);
  if (!match) return '';
  const start = match.index + match[1].length;
  const rest = text.slice(start + 1);
  const end = /\n(?:\d+\. |## )/.exec(rest);
  return text.slice(start, end ? start + 1 + end.index : text.length);
}

// Step <n> of the edition's SKILL.md alone.
export function skillStep(name, n) {
  return stepIn(auditSkill(name), n);
}

// Step <n> as the model reads it in a loop part or with `--probes`: for steps 6
// and 7, what the SKILL.md says, then the step in full from the reference.
export function stepInFull(name, n) {
  const own = skillStep(name, n);
  if (n !== 6 && n !== 7) return own;
  return `${own}\n${stepIn(section(reference('sabotage', name), '## The two steps'), n)}`;
}

// The restore of a sabotage that a dead attempt left in progress.
export function sabotageResume(name = 'shared') {
  return section(reference('sabotage', name), '## A sabotage left in progress');
}

// The lines of the report that only a run of steps 6 and 7 writes.
export function sabotageReportLines(name = 'shared') {
  return section(reference('sabotage', name), '## Report lines');
}

export const reauditMode = (name = 'shared') => reference('reaudit', name);
export const consolidationMode = (name = 'shared') => reference('consolidation', name);
export const knowledgeBaseGuard = (name = 'shared') => reference('knowledgeBase', name);

// The SKILL.md followed by every kit file it points at, each with `<kit>` written
// as the edition's path: all the text a loop part can read. A check that looks
// for a rule anywhere the model reads it uses this; a step that lives in both
// places shows up twice, the SKILL.md's part first.
export function auditAsRead(name) {
  const parts = [auditSkill(name)];
  for (const key of Object.keys(AUDIT_REFERENCES)) parts.push(reference(key, name));
  return parts.join('\n\n');
}

// `auditAsRead` for an edition named by the path of its SKILL.md or prompt.
export function auditAsReadAt(path) {
  const found = Object.entries(AUDIT_EDITIONS).find(([, entry]) => entry.path === path);
  if (!found) throw new Error(`not an audit edition: ${path}`);
  return auditAsRead(found[0]);
}
