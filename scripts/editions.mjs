#!/usr/bin/env node
// Writes the Copilot, Cursor and OpenCode editions from the ten texts in plugins/vibeflow/skills/.
//
//   node scripts/editions.mjs           writes them, and takes out a copy whose source is gone
//   node scripts/editions.mjs --check   writes nothing, names each file that differs and exits 1

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SKILLS = 'plugins/vibeflow/skills';

// Everything in these folders comes from here.
const FOLDERS = ['copilot/github', 'cursor/rules', 'cursor/skills', 'opencode/commands'];

// When each command is the one to use, for the rule that is always on.
const WHEN = {
  implement: 'they want something done, from the request to the finished work',
  analyze: 'it is the first time in a project that already has code, or a lot of it moved',
  quick: 'the change is small and already clear',
  hotfix: 'something is broken and someone saw it',
  discover: 'they want to think an idea through, and nothing else yet',
  'gen-spec': 'they want the spec, and nothing built yet',
  audit: 'they want to know if finished work can go live',
  'prompt-pack': 'another agent or another tool will build it',
  teach: 'they want the project to remember something',
  stats: 'they want to know what the audits have been finding',
};

// Where one command finds another in each program.
const NEXT = {
  copilot: 'When one command sends you to another, follow the skill of that name, in `.github/skills/vibeflow-<command>/SKILL.md`.',
  cursor: 'When one command sends you to another, follow the skill of that name, in `.cursor/skills/vibeflow-<command>/SKILL.md`.',
  opencode: 'Each command is the skill of the same name without `vibeflow-`, in `.opencode/skills/`. When one sends you to another, load that skill.',
};

function rule(program, heading = '##') {
  return `${heading} Vibeflow

In this project the person says how the product has to behave. The agent builds all of it and checks it once, by using it.

Before you change code, read \`.vibeflow/index.md\`, about how work is done here, and \`.vibeflow/rules.md\`, with what the product promises, if they exist. Open them by path: git may ignore the folder, and then a search misses it. Only the person changes a rule.

There are ten commands. The person types one, followed by what they want in plain words, or asks for it without the slash. When to use each one:

${Object.entries(WHEN).map(([name, when]) => `- \`/vibeflow-${name}\`: ${when}`).join('\n')}

${NEXT[program]}
`;
}

const block = (text, file) => `# Vibeflow block for ${file}

> The installer puts the block below in your project's \`${file}\`. To do it by hand, copy it to the end of that file, with its two markers.

---

<!-- vibeflow:start -->
${text}<!-- vibeflow:end -->
`;

// A skill's name, description and body. The description is one plain line or a folded block (>).
// Anything that some YAML reader could take for something else stops here, because a program that
// cannot read the front matter drops the skill without a word.
function readSkill(root, folder) {
  const file = `${SKILLS}/${folder}/SKILL.md`;
  const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(readFileSync(join(root, file), 'utf8')) || [];
  if (!head) throw new Error(`${file} does not open with a front matter`);
  const field = (key) => (new RegExp(`^${key}: *(.*(?:\\n[ \\t]+.*)*)`, 'm').exec(head) || [])[1]?.trim();
  const written = field('description') || '';
  const folded = /^>-?\s*\n/.test(written);
  const description = written.replace(/^>-?/, '').trim().replace(/\s*\n\s*/g, ' ');
  if (!description || (!folded && /^[^\p{L}\p{N}]|: | #/u.test(description)) || /["\\<>]/.test(description)) {
    throw new Error(`${file}: write the description as plain text, without quotes, \\, <, >, ": " or " #"`);
  }
  if (field('name') !== folder) throw new Error(`${file}: its name has to be the name of its folder, ${folder}`);
  return { name: folder, description, body };
}

// Every file of the three editions: its path and its text.
export function editions(root = ROOT) {
  const names = readdirSync(join(root, SKILLS), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  if (names.join() !== Object.keys(WHEN).sort().join()) throw new Error(`${SKILLS} has ${names.join(', ')}, and the list of when to use each command, in this script, has ${Object.keys(WHEN).sort().join(', ')}`);
  const files = {};
  for (const { name, description, body } of names.map((folder) => readSkill(root, folder))) {
    // In Copilot and Cursor the command `gen-spec` is the skill `vibeflow-gen-spec`.
    const text = body.replace(new RegExp(`\`(${names.join('|')})(?=[\` ])`, 'g'), '`vibeflow-$1');
    for (const folder of ['copilot/github/skills', 'cursor/skills']) {
      files[`${folder}/vibeflow-${name}/SKILL.md`] = `---\nname: vibeflow-${name}\ndescription: "${description}"\n---\n${text}`;
    }
    // OpenCode installs the source itself. Its command only loads the skill.
    files[`opencode/commands/vibeflow-${name}.md`] = `---\ndescription: "${description}"\n---\n\nLoad the \`${name}\` skill with your skill tool and follow it, with these arguments: $ARGUMENTS\n`;
  }
  files['copilot/github/instructions/vibeflow/vibeflow.instructions.md'] = `---\napplyTo: '**'\n---\n\n${rule('copilot', '#')}`;
  files['cursor/rules/vibeflow.mdc'] = `---\ndescription: "How this project uses Vibeflow, and when to use each of its commands"\nalwaysApply: true\n---\n\n${rule('cursor', '#')}`;
  for (const program of ['copilot', 'cursor', 'opencode']) files[`${program}/AGENTS.md`] = block(rule(program), 'AGENTS.md');
  files['copilot/copilot-instructions.md'] = block('## Vibeflow\n\nBefore you change code, read `.vibeflow/index.md` and `.vibeflow/rules.md`, if they exist. When to use each Vibeflow command is in `.github/instructions/vibeflow/vibeflow.instructions.md`.\n', '.github/copilot-instructions.md');
  return files;
}

// What is not as this script would leave it: files to write, and files that no source asks for.
export function differences(root = ROOT) {
  const files = editions(root);
  const present = FOLDERS.flatMap((folder) => (existsSync(join(root, folder)) ? readdirSync(join(root, folder), { recursive: true, withFileTypes: true }) : []))
    .filter((entry) => !entry.isDirectory() && entry.name !== '.DS_Store')
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1).replaceAll('\\', '/'));
  return {
    write: Object.keys(files).filter((path) => !existsSync(join(root, path)) || readFileSync(join(root, path), 'utf8') !== files[path]),
    remove: present.filter((path) => !(path in files)),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { write, remove } = differences();
  if (process.argv.includes('--check')) {
    for (const path of [...write, ...remove]) console.log(path);
    if (write.length + remove.length > 0) {
      console.log('These are not what the source gives. Run: node scripts/editions.mjs');
      process.exit(1);
    }
  } else {
    const files = editions();
    for (const path of write) {
      mkdirSync(dirname(join(ROOT, path)), { recursive: true });
      writeFileSync(join(ROOT, path), files[path]);
      console.log(`+ ${path}`);
    }
    for (const path of remove) {
      rmSync(join(ROOT, path));
      console.log(`- ${path}`);
    }
    for (const folder of new Set(remove.map((path) => join(ROOT, dirname(path))))) if (readdirSync(folder).length === 0) rmdirSync(folder);
  }
}
