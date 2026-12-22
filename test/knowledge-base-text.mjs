// Where the knowledge base guard lives, for the tests that read it.
//
// Five workflows guard on the knowledge base: gen-spec, implement, quick,
// prompt-pack and audit. Each SKILL.md (or prompt) keeps a `## Knowledge base`
// section. In gen-spec, implement, quick and prompt-pack it says what the base
// is, its signal, when to settle the state, and the three states, with the stop
// of `missing here` and its literal first line, so the run stops even when the
// kit file cannot be read. When `.vibeflow/index.md` is not at the root, it sends
// the model to the loop kit's `knowledge-base.md`, read whole, which holds the
// rest (the worktree of a submodule, a host without a shell, the copy command,
// the person's word); without that file, the state is settled by the section's
// lines and the reply says the kit is not installed.
//
// The functions here return the guard as the model reads it when the base is
// not at the root: the section, with the edition's kit path written as `<kit>`
// and its install hint as `<install hint>`, then the kit file.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export const KIT_SOURCE = 'plugins/vibeflow/skills/implement/loop';
export const KIT_FILE = 'knowledge-base.md';

export const GUARD_WORKFLOWS = ['gen-spec', 'implement', 'quick', 'prompt-pack', 'audit'];
export const EDITION_NAMES = ['shared', 'cursor', 'copilot'];

export function editionPath(workflow, edition) {
  if (edition === 'shared') return `plugins/vibeflow/skills/${workflow}/SKILL.md`;
  if (edition === 'cursor') return `cursor/skills/vibeflow-${workflow}/SKILL.md`;
  if (edition === 'copilot') return `copilot/github/prompts/vibeflow-${workflow}.prompt.md`;
  throw new Error(`unknown edition: ${edition}`);
}

// The loop kit as each edition names it. The shared implement skill holds the
// kit in its own folder; every other shared skill reaches it one level up.
export function kitPath(workflow, edition) {
  if (edition === 'shared') return workflow === 'implement' ? '${CLAUDE_SKILL_DIR}/loop' : '${CLAUDE_SKILL_DIR}/../implement/loop';
  if (edition === 'cursor') return '.cursor/skills/vibeflow-implement/loop';
  if (edition === 'copilot') return '.github/vibeflow/loop';
  throw new Error(`unknown edition: ${edition}`);
}

// What installs the kit, as each edition says it.
export const INSTALL_HINT = {
  shared: 'updating the Vibeflow plugin installs it, and where this SKILL.md sits in `.opencode/skills/`, `npx setup-vibeflow@latest --opencode --force` (setup-vibeflow 0.18.0 or newer) installs it',
  cursor: '`npx setup-vibeflow@latest --cursor --force` (setup-vibeflow 0.17.0 or newer) installs it',
  copilot: '`npx setup-vibeflow@latest --copilot --force` (setup-vibeflow 0.17.0 or newer) installs it',
};

// How the shared skills that reach the kit one level up tell OpenCode, Codex
// and Hermes, which never substitute the variable, where the kit is.
export const HOSTS_PATH = '(in OpenCode, Codex and Hermes, the same path relative to the directory of this SKILL.md)';

// The shared implement skill, whose kit sits in its own folder, says it the way
// its loop mode does.
export const IMPLEMENT_HOSTS_PATH = '(in OpenCode, Codex and Hermes, `loop/knowledge-base.md` in the directory of this SKILL.md)';

// What the shared edition of a workflow says to those hosts after the kit path.
export function hostsPath(workflow, edition) {
  if (edition !== 'shared') return '';
  return workflow === 'implement' ? IMPLEMENT_HOSTS_PATH : HOSTS_PATH;
}

// What the shared edition adds after the install hint: Claude Code before
// 2.1.69 leaves the skill variable in the kit path, and the fix is Claude Code.
// It names Claude Code, since OpenCode, Codex and Hermes never substitute the
// variable and have no version to update.
export const VARIABLE_HINT = 'In Claude Code, a path that still shows `${CLAUDE_SKILL_DIR}` means a version older than 2.1.69: say that updating Claude Code fixes it, not the plugin.';

export function variableHint(edition) {
  return edition === 'shared' ? VARIABLE_HINT : '';
}

// The sentence each workflow uses to say when the state is settled.
export const WHEN = {
  'gen-spec': 'Before reading the input or writing any file',
  implement: 'Before phase 0, with or without `--loop`',
  quick: 'Before writing anything',
  'prompt-pack': 'Before step 0, and before any file is written',
  audit: 'Before writing the review package or the report, in every mode',
};

export const flat = (text) => text.replace(/\s+/g, ' ');

export function readRepo(path) {
  return readFileSync(join(ROOT, path), 'utf8');
}

export function kitGuard() {
  return readRepo(`${KIT_SOURCE}/${KIT_FILE}`);
}

// The `## Knowledge base` section of a text, from its heading to the next
// `## ` heading; '' when there is none.
export function guardSection(raw) {
  const start = raw.indexOf('\n## Knowledge base\n');
  if (start === -1) return '';
  const end = raw.indexOf('\n## ', start + 1);
  return raw.slice(start + 1, end === -1 ? raw.length : end);
}

// The section with the edition's kit path written as `<kit>`.
export function guardSectionWithKit(raw, workflow, edition) {
  return guardSection(raw).split(kitPath(workflow, edition)).join('<kit>');
}

// The guard as the model reads it when `.vibeflow/index.md` is not at the
// root: the section, then the kit file it points at.
export function guardAsRead(raw, workflow, edition) {
  return `${guardSectionWithKit(raw, workflow, edition)}\n${kitGuard()}`;
}

// The same, as one line with what only names the edition (the kit path, the
// install hint, the hosts' path, the shared variable hint) written the same in
// every edition, so the three editions of a workflow compare equal when they
// say the same thing.
export function guardForComparison(raw, workflow, edition) {
  let text = flat(guardAsRead(raw, workflow, edition)).split(flat(INSTALL_HINT[edition])).join('<install hint>');
  const hosts = hostsPath(workflow, edition);
  if (hosts) text = text.split(` ${hosts}`).join('');
  const variable = variableHint(edition);
  if (variable) text = text.split(` ${variable}`).join('');
  return text;
}
