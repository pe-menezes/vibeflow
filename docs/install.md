# Installing Vibeflow

Codex, Claude Code and Hermes Agent install one shared plugin, whose source is
[`plugins/vibeflow/`](../plugins/vibeflow/). Their manifests only handle
packaging and discovery. Cursor, GitHub Copilot and OpenCode get their files
from an installer, `setup-vibeflow`, that writes them into the project.
OpenCode runs the plugin's skill files unchanged.

The update and remove commands below were run on Claude Code 2.1.354, Codex
CLI 0.179.0 and Hermes Agent 0.22.5.

## Claude Code

```bash
claude plugin install vibeflow --marketplace pe-menezes/vibeflow
```

`--marketplace` adds the marketplace first when it is not there yet. If
`claude plugin install --help` does not list `--marketplace`, run these two
inside a Claude Code session in the terminal (they do not work in the Desktop
chat):

```text
/plugin marketplace add pe-menezes/vibeflow
/plugin install vibeflow@vibeflow-marketplace
```

Then run `/vibeflow:analyze` to get started. The plugin also brings the
`vibeflow:executor` and `vibeflow:auditor` agents that `implement --loop`
dispatches.

Update, then restart Claude Code:

```bash
claude plugin marketplace update vibeflow-marketplace
claude plugin update vibeflow@vibeflow-marketplace
```

Remove:

```bash
claude plugin uninstall vibeflow@vibeflow-marketplace
claude plugin marketplace remove vibeflow-marketplace
```

Existing users of
[pe-menezes/vibeflow-claude](https://github.com/pe-menezes/vibeflow-claude)
remain supported through an automatic compatibility mirror.

## Claude Desktop

1. Sidebar, then **Customize**
2. Click **+** next to "Personal plugins", then **Add marketplace**
3. Paste: `pe-menezes/vibeflow`
4. Click **Sync**
5. **Browse plugins**, then install **Vibeflow**

## Codex

```bash
codex plugin marketplace add pe-menezes/vibeflow
codex plugin add vibeflow@vibeflow-marketplace
```

Start a new task after installation. Ask in plain words, for example "analyze
this project with Vibeflow", and Codex selects the matching skill.

Update: refresh the marketplace, then add the plugin again.

```bash
codex plugin marketplace upgrade vibeflow-marketplace
codex plugin add vibeflow@vibeflow-marketplace
```

Remove:

```bash
codex plugin remove vibeflow@vibeflow-marketplace
codex plugin marketplace remove vibeflow-marketplace
```

## Hermes Agent

```bash
hermes plugins install pe-menezes/vibeflow/plugins/vibeflow
hermes plugins enable vibeflow
```

The install scan flags lines of the skills as risks, among them the kit
README's description of the secret detector, and it holds a plugin from a
community source on such findings. In a terminal it asks whether to install
anyway. Without a terminal it refuses, and `--force` installs:

```bash
hermes plugins install --force pe-menezes/vibeflow/plugins/vibeflow
```

Start a new session after installation. Ask in plain words, as in Codex: the
ten skills load, and Hermes has no slash commands for them.

Update (the scan runs again, and asks again, or takes `--force`):

```bash
hermes plugins update vibeflow
```

Remove:

```bash
hermes plugins remove vibeflow
```

## Cursor

```bash
npx setup-vibeflow@latest --cursor
```

It writes `.cursor/rules/vibeflow.mdc`, `.cursor/rules/vibeflow-architect.mdc`,
`.cursor/skills/vibeflow-*/` and the loop kit in
`.cursor/skills/vibeflow-implement/loop/`. Type `/vibeflow-analyze` in Cursor
Agent chat to get started. See [`cursor/README.md`](../cursor/README.md) for
details.

## GitHub Copilot

```bash
npx setup-vibeflow@latest --copilot
```

It writes `.github/prompts/vibeflow-*.prompt.md`,
`.github/agents/vibeflow-architect.agent.md`,
`.github/instructions/vibeflow/` and the loop kit in `.github/vibeflow/loop/`.
When the project has a `.github/copilot-instructions.md`, it adds a Vibeflow
snippet to it. Run
`/vibeflow-analyze` in Copilot Chat to get started. See
[`copilot/README.md`](../copilot/README.md) for details.

## OpenCode

```bash
npx setup-vibeflow@latest --opencode
```

The installer writes into the project: the `architect`, `executor` and
`auditor` agents to `.opencode/agents/`, the ten `/vibeflow-<name>` commands to
`.opencode/commands/`, the ten shared skills to `.opencode/skills/<name>/`, and
the loop kit to `.opencode/skills/implement/loop/`. The Vibeflow block goes into
the project's `AGENTS.md`, which OpenCode loads as instructions.

Type `/vibeflow-analyze` in OpenCode's interactive terminal to get started.
Only that terminal expands a command: `opencode run` passes `/vibeflow-analyze`
on to the model as plain text. You can also ask in plain words, and OpenCode
can load the matching skill by its description. `architect` is a primary agent
you switch to with Tab; `implement --loop` runs from Build, which sends each
round to the `executor` and `auditor` subagents. Not checked for this edition:
the command expanding and the Tab switch, which only the interactive terminal
shows, and a whole `implement --loop` run. See
[`opencode/README.md`](../opencode/README.md) for what OpenCode does not have.

If the project already has its own `.opencode/agents/architect.md`,
`executor.md` or `auditor.md`, or its own skill named like one of the ten
workflows (`audit`, `stats`, ...), the installer skips that file without
`--force` and overwrites it with `--force`. Skipped, the Vibeflow agent or
skill is missing, and the installer's `.gitignore` block hides your own file
from git. The names come from the host: OpenCode names an agent after its
file, the loop calls `executor` and `auditor` by name, and a skill's name has
to match its folder.

## What the installer does

This section is about `setup-vibeflow`, the installer of Cursor, Copilot and
OpenCode. Its npm page is [`cli/README.md`](../cli/README.md).

- **Where the files come from.** The installer downloads every file from the
  latest release of `pe-menezes/vibeflow` (the tag that
  `https://github.com/pe-menezes/vibeflow/releases/latest` leads to), all of it
  before the first write. If the release cannot be found, or a download fails,
  nothing is written.
- **What it records.** `.vibeflow/install.json` holds, per edition, the version
  installed, where it came from and the installer that wrote it. It is written
  last.
- **Running it again.** Without `--force`, it says the version installed and
  writes nothing. An install that stopped part way exits 1 and names
  `--force`.
- **`--force`.** It reinstalls the edition from the latest release,
  overwriting the files it installs, and finishes an install that stopped part
  way.
- **`AGENTS.md`.** The Vibeflow block goes between a pair of markers, and the
  rest of the file stays as it was.
- **Encoding.** An `AGENTS.md`, `.gitignore` or
  `.github/copilot-instructions.md` that is not UTF-8 stops the install before
  any write: save it as UTF-8 and run the installer again.
- **Links.** The installer refuses to install, with or without `--force`, when
  a file it would write, or a folder on the way to it, leads outside the
  project through a link; if your `AGENTS.md` is a link to a shared file, run
  the installer from the folder where the real file is. It refuses a file it
  would write that is a hard link, a file with more than one name, the same
  way, inside the project or out, because writing it would change the file
  under each of its names; give that file a copy of its own.
- **A known limitation.** A Vibeflow marker pair you quote inside a code fence
  that opens on the line of a list item is read as a real pair, so the install
  deletes that example
  ([#44](https://github.com/pe-menezes/vibeflow/issues/44)).

Update an edition by installing it again with `--force`:

```bash
npx setup-vibeflow@latest --cursor --force
npx setup-vibeflow@latest --copilot --force
npx setup-vibeflow@latest --opencode --force
```

The installer has no command that removes an edition. To remove one, delete
the paths listed above for that edition, the Vibeflow block between
`<!-- vibeflow:start -->` and `<!-- vibeflow:end -->` in `AGENTS.md` (and, for
Copilot, in `.github/copilot-instructions.md`), the Vibeflow block in
`.gitignore`, and the edition's entry in `.vibeflow/install.json`.

## What goes into git

`analyze` writes a missing `.vibeflow/.gitignore` on every run. It leaves it
unwritten when a paper of a feature is already in git, or when a rule such as
`.vibeflow/*` already ignores the knowledge base. The file versions `index.md`, `conventions.md`,
`decisions.md`, `patterns/`, `hotfixes/`, `loop/config.md` and `install.json`,
and leaves out `prds/`, `specs/`, `prompt-packs/`, `audits/`, the rest of
`loop/`, `briefings/`, `progress/` and `reviews/`.

- **The repository is yours, or your team uses Vibeflow.** Commit the
  knowledge base with `git add .vibeflow`. With Cursor, Copilot or OpenCode,
  install with `--team`: the installer writes no `.gitignore` block, takes
  `.vibeflow/` and the edition's lines out of a block that is already there,
  and writes `.vibeflow/.gitignore` itself. Then commit the edition's files and
  `AGENTS.md` too, so a clone has what `AGENTS.md` tells the agent to read.
- **Your team has not adopted Vibeflow.** Keep the whole folder out with
  `echo '.vibeflow/' >> .git/info/exclude`, which changes no shared file.
  Without `--team`, the installer adds the installed files and the
  `.vibeflow/` folder to `.gitignore`. For OpenCode the block lists each
  installed path, never `.opencode/` as a whole, which also holds your own
  files. Once you take a line out of that block, a reinstall does not put it
  back.

With `.vibeflow/` out of git, a new `git worktree` starts without the
knowledge base `analyze` wrote in the main checkout: there `gen-spec`,
`implement`, `quick`, `prompt-pack` and `audit` stop and give the command that
copies it, and the loop's `preflight.mjs` stops before any dispatch.
