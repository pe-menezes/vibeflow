# Vibeflow — OpenCode Edition

Vibeflow configuration files for **OpenCode** (checked against OpenCode 2.2.5).

## What's included

```
opencode/
├── AGENTS.md                                     → repo root (its Vibeflow block goes into the project's `AGENTS.md`)
├── agents/
│   ├── architect.md                              → .opencode/agents/ (primary agent — the Architect persona)
│   ├── executor.md                               → .opencode/agents/ (subagent — executor and fix rounds of the loop)
│   └── auditor.md                                → .opencode/agents/ (subagent — audit and re-audit rounds of the loop)
└── commands/
    ├── vibeflow-analyze.md                       → .opencode/commands/ (deep-analyze codebase)
    ├── vibeflow-gen-spec.md                      → .opencode/commands/ (feature/PRD → spec)
    ├── vibeflow-implement.md                     → .opencode/commands/ (spec → code with guardrails; --loop)
    ├── vibeflow-prompt-pack.md                   → .opencode/commands/ (spec → prompt pack)
    ├── vibeflow-audit.md                         → .opencode/commands/ (verify DoD + patterns)
    ├── vibeflow-discover.md                      → .opencode/commands/ (idea → PRD)
    ├── vibeflow-hotfix.md                        → .opencode/commands/ (evidence → trace doc + fix + test)
    ├── vibeflow-quick.md                         → .opencode/commands/ (fast-track ≤4 files)
    ├── vibeflow-teach.md                         → .opencode/commands/ (update .vibeflow/ + --from import)
    └── vibeflow-stats.md                         → .opencode/commands/ (audit statistics)
```

The workflows themselves are the shared skills of the plugin, unchanged: each `plugins/vibeflow/skills/<name>/` folder goes to `.opencode/skills/<name>/`, keeping its name, because OpenCode requires a skill's name to match its folder and the `implement` loop kit is reached as `loop/` inside the `implement` folder. Each command is a thin entry point that loads the skill of the same name and passes what you typed after it as `$ARGUMENTS`.

OpenCode names an agent and a command after its file, so the agents are `architect`, `executor` and `auditor` (the names the loop's orchestrator calls), and the commands carry the `vibeflow-` prefix to avoid clashing with the project's own commands.

## Installation

At the root of the target repo:

```bash
npx setup-vibeflow@latest --opencode
```

The installer (CLI 0.19.0) writes into the project:

- the `architect`, `executor` and `auditor` agents to `.opencode/agents/`
- the ten `/vibeflow-<name>` commands to `.opencode/commands/`
- the ten shared skills to `.opencode/skills/<name>/`, keeping their names
- the loop kit to `.opencode/skills/implement/loop/`, beside the `implement` skill
- the Vibeflow block of `opencode/AGENTS.md` into the project's `AGENTS.md`, which OpenCode loads into its system instructions
- without `--team`, a Vibeflow block in `.gitignore` that lists `.vibeflow/` (left out when the project already has a `.vibeflow/.gitignore`, which the folder then follows) and each installed path, never `.opencode/` as a whole, which also holds your own files; with `--team` (`npx setup-vibeflow@latest --opencode --team`), no block: it takes `.vibeflow/` and the OpenCode lines out of a block already there, keeps another edition's, and writes `.vibeflow/.gitignore`, which versions the knowledge base `analyze` writes and leaves out each feature's PRDs, specs, audits and review packages. The repository is yours, or your team uses Vibeflow: install with `--team`, then commit the OpenCode files, `AGENTS.md` and `.vibeflow/`, so a clone has what `AGENTS.md` tells the agent to read. Your team has not adopted Vibeflow: install without `--team`, or keep the folder out with `echo '.vibeflow/' >> .git/info/exclude`, which changes no shared file. Once you take a line out of the block, a reinstall of a finished install does not put it back. With `.vibeflow/` out of git, a new `git worktree` starts without the knowledge base `analyze` wrote in the main checkout: there `/vibeflow-gen-spec`, `/vibeflow-implement`, `/vibeflow-quick`, `/vibeflow-prompt-pack` and `/vibeflow-audit` stop with `Knowledge base missing in this worktree: ...` and give the `mkdir -p .vibeflow && cp -RL ...` command that copies it, and they go on without it only when you say so (the loop does not; details in [MANUAL.md](../MANUAL.md))

The installer downloads every file from the latest release of `pe-menezes/vibeflow` (the tag that `https://github.com/pe-menezes/vibeflow/releases/latest` leads to), all of it before the first write, and records the version, where it came from and the installer in `.vibeflow/install.json`, one entry per edition. If the release cannot be found, or a download fails, nothing is written. Run it again without `--force` and it says what is installed, and writes nothing; an install that stopped part way, or one with files missing (recorded, or made by an older version with fewer files), exits 1 and names the `--force` command that brings it up to date; a record with none of the edition's files in the project, as in a clone where only `.vibeflow/` went to git, installs as a first install does.

The installer refuses to install, with or without `--force`, when a file it would write, or a folder on the way to it, leads outside the project through a link; if your `AGENTS.md` is a link to a shared file, run the installer from the folder where the real file is. It refuses a file it would write that is a hard link, a file with more than one name, the same way, inside the project or out, because writing it would change the file under each of its names; give that file a copy of its own. A known limitation: a Vibeflow marker pair you quote inside a code fence that opens on the line of a list item is read as a real pair, so the install deletes that example ([#44](https://github.com/pe-menezes/vibeflow/issues/44)).

> If the project already has its own `.opencode/agents/architect.md`,
> `executor.md` or `auditor.md`, or its own skill named like one of the ten
> workflows (`audit`, `stats`, ...), the installer skips that file without
> `--force` and overwrites it with `--force`. Skipped, the Vibeflow agent or
> skill is missing, and the installer's `.gitignore` block hides your own file
> from git. The names come from the host: OpenCode names an agent after its
> file, the loop calls `executor` and `auditor` by name, and a skill's name has
> to match its folder.

### By hand, without the CLI

At the root of the target repo, copy the files into `.opencode/`:

- `opencode/agents/*.md` into `.opencode/agents/`
- `opencode/commands/*.md` into `.opencode/commands/`
- each `plugins/vibeflow/skills/<name>/` folder, with everything inside it, into `.opencode/skills/<name>/` (the `implement` folder carries the loop kit in `loop/`)

Then add the content of `opencode/AGENTS.md` to the project's `AGENTS.md`, as the note at its top says.

OpenCode does not read Claude Code plugins (`~/.claude/plugins/`), so the Claude Code plugin being installed on the same machine does not make the workflows available here.

## Usage

### Slash commands
Type `/` in OpenCode's interactive terminal and pick the command (`opencode run` does not expand it, and the expansion in that terminal was not checked for this edition):

**Core:**
- `/vibeflow-analyze` — analyzes the codebase and generates `.vibeflow/` (flags: `--fresh`, `--scope`, `--interactive`, `--satellite`, `--rules`, `--measure`)
- `/vibeflow-gen-spec` — generates a spec with DoD (including optional `Rules:` with source and limits), scope, anti-scope and applicable patterns
- `/vibeflow-implement` — implements the spec with guardrails (budget, DoD, patterns, oracle tests for `Rules:` or example tests citing the rule id without a property-testing library); `--loop` turns on the execution loop (below), `--no-loop` turns it off for one run
- `/vibeflow-prompt-pack` — generates a self-contained prompt pack with embedded patterns

**Secondary:**
- `/vibeflow-audit` — audits the implementation against DoD + patterns + tests + Critical Gate (PASS / PARTIAL / FAIL), from a review package of the diff (`--package`, `--base <ref>`), plus a mutation check on code covered by `Rules:`; `--reaudit <commit>` checks a fix round; `--probes` runs probes, sabotages risk code and runs the mutation check on code covered by `Rules:` when run by hand; `--consolidate-hotfixes` reclassifies hotfix trace docs
- `/vibeflow-discover` — interactive dialogue (1–5 rounds) that turns a vague idea into a PRD
- `/vibeflow-hotfix` — observed defect with reproducible evidence: trace doc + fix + regression test written before the fix, in one call

**Utilities:**
- `/vibeflow-quick` — fast-track for small tasks (≤4 files)
- `/vibeflow-teach` — updates `.vibeflow/` with corrections, conventions or decisions; `--from <url|path>` imports another repository's rules, skills and docs as indexed documents that `gen-spec` selects per feature
- `/vibeflow-stats` — audit statistics: rates, violations, trends, and the loop's numbers when there are ledgers in `.vibeflow/loop/`

A command runs in the agent you are in. OpenCode also offers the skills by themselves, so asking in plain words ("audit the last part") can load the matching skill without the command.

### The Architect agent
`architect` is a primary agent: switch to it with Tab, as you switch to OpenCode's own `plan` (the Tab switch to `architect` was not checked for this edition). It reads, searches, runs commands, edits, browses the web and asks you questions, and it can load the eight workflows its command table names (discover, analyze, gen-spec, prompt-pack, audit, quick, teach, stats). `implement` and `hotfix` write code, so they are denied there, and the architect cannot open a subagent, which the execution loop sends its rounds through: run them from Build, which has the skills, the edit tools and the `subagent` tool.

### Execution loop (opt-in)

Off by default. With `/vibeflow-implement <spec> --loop` (or `loop: true` in `.vibeflow/loop/config.md`), the session becomes the orchestrator: the executor implements each part in a fresh session, the independent audit runs in another one, and one fix round closes what it left open, a second only with your OK. In OpenCode, each fresh session is a call of the `subagent` tool in the foreground, to the `executor` agent for executor and fix rounds and to the `auditor` agent for audits; the call returns when the round ends. Not checked for this edition: a whole `implement --loop` run on OpenCode, whether a foreground `subagent` call has a time ceiling, and how a subagent's permission question reaches you. Without these agents installed, the orchestrator calls OpenCode's `general` agent instead. The kit's scripts need Node.js 18 or newer (below that they exit with code 64). Details in [MANUAL.md](../MANUAL.md) (in Portuguese).

## What OpenCode does not have

- **No restriction by allow-list.** OpenCode starts every agent from "allow everything" and lets the last matching permission rule win, so each agent opens with `"*": deny` and lists what its role may do after it. `executor` and `auditor` may read, search, run shell commands and edit; they cannot load skills, ask questions, browse or open another subagent. None of the three opens a subagent. Reading `.env` files asks first, as in OpenCode's own agents.
- **Files outside the project ask first.** OpenCode's own agents resolve `external_directory` to allow (the `general` agent reads a file outside the project without asking); the three Vibeflow agents set `external_directory: ask`, the least privilege their roles need, since the edition installs inside the project. In OpenCode 2.2.5 that question comes from the file tools (`read`, `edit`, `glob`, `grep`) given a path outside the project, and from a shell command that changes into a folder outside it (`cd`, `pushd` or the `workdir` of the call); a path passed as an argument to a shell command does not ask. The auditor's sabotage copies (`mktemp`, `cp`, restore, `rm`) run through the shell that way, so an audit that sabotages risk code runs without a question. In a non-interactive `opencode run` the question is refused and the agent goes on without that action; how a subagent's question reaches you in the interactive TUI has not been checked.
- **No agent memory.** The Claude Code architect keeps a `MEMORY.md` index through Claude Code's project memory; OpenCode has no such memory, so the OpenCode architect reads `.vibeflow/index.md` first, as the Copilot agent does, and the knowledge lives in `.vibeflow/` alone. Its body is the Claude Code text with that index and the command form changed: in OpenCode the commands are `/vibeflow-<name>`.
- **No `tools:` list.** The Claude Code agent files do not load in OpenCode as they are: a comma-separated `tools:` field makes OpenCode drop the file. Use the files in this folder.

## After installation

1. Run `/vibeflow-analyze` to generate the `.vibeflow/` folder.
2. Put the knowledge base where your case needs it. The repository is yours, or your team uses Vibeflow: install with `--team` (`--team --force` over an install already made) and commit `.vibeflow/`, `AGENTS.md` and the OpenCode files (`git add` with the paths the installer prints). Your team has not adopted Vibeflow: keep it out, as the install without `--team` does, or with `echo '.vibeflow/' >> .git/info/exclude`.
3. For new features, start with `/vibeflow-discover`.

See [MANUAL.md](../MANUAL.md) (in Portuguese) for the full documentation, or visit [vibeflow.run](https://vibeflow.run) for the command docs and more about the plugin.
