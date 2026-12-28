# Vibeflow — Cursor Edition

Vibeflow configuration files for **Cursor**.

## What's included

```
cursor/
├── AGENTS.md                                     → repo root (appended if it already exists)
├── rules/
│   ├── vibeflow.mdc                              → .cursor/rules/ (always apply — guardrails)
│   └── vibeflow-architect.mdc                    → .cursor/rules/ (agent-decided — persona)
└── skills/
    ├── vibeflow-analyze/SKILL.md                 → .cursor/skills/ (deep-analyze codebase)
    ├── vibeflow-gen-spec/SKILL.md                → .cursor/skills/ (feature/PRD → spec)
    ├── vibeflow-implement/SKILL.md               → .cursor/skills/ (spec → code with guardrails; --loop)
    ├── vibeflow-prompt-pack/SKILL.md             → .cursor/skills/ (spec → prompt pack)
    ├── vibeflow-audit/SKILL.md                   → .cursor/skills/ (verify DoD + patterns)
    ├── vibeflow-discover/SKILL.md                → .cursor/skills/ (idea → PRD)
    ├── vibeflow-hotfix/SKILL.md                  → .cursor/skills/ (evidence → trace doc + fix + test)
    ├── vibeflow-quick/SKILL.md                   → .cursor/skills/ (fast-track ≤4 files)
    ├── vibeflow-teach/SKILL.md                   → .cursor/skills/ (update .vibeflow/ + --from import)
    └── vibeflow-stats/SKILL.md                   → .cursor/skills/ (audit statistics)
```

Every file uses the `vibeflow-` prefix to avoid clashing with the project's own files.

The installer also copies the execution loop kit into `.cursor/skills/vibeflow-implement/loop/`, downloading from the plugin (`plugins/vibeflow/skills/implement/loop/`, the single source) the files that the kit's `manifest.json` lists. An install made before CLI 0.17.0 does not have the kit: `npx setup-vibeflow@latest --cursor --force` installs it.

**Git:** The repository is yours, or your team uses Vibeflow: install with `npx setup-vibeflow@latest --cursor --team`. It writes no `.gitignore` block (from a block already there it takes `.vibeflow/` and the Cursor lines out, and keeps another edition's) and writes `.vibeflow/.gitignore`, which versions the knowledge base `analyze` writes and leaves out each feature's PRDs, specs, audits and review packages; then commit the Cursor files, `AGENTS.md` and `.vibeflow/`, so a clone has what `AGENTS.md` tells the agent to read. Your team has not adopted Vibeflow: install without `--team`, and the installer adds the installed files and the `.vibeflow/` folder to a Vibeflow block in `.gitignore`, so they stay out of commits (with a `.vibeflow/.gitignore` already in the project, a block it writes leaves the folder out, and the folder follows that file); or keep the folder out with `echo '.vibeflow/' >> .git/info/exclude`, which changes no shared file. Once you take a line out of that block, a reinstall of a finished install does not put it back. With `.vibeflow/` out of git, a new `git worktree` starts without the knowledge base `analyze` wrote in the main checkout: there `vibeflow-gen-spec`, `vibeflow-implement`, `vibeflow-quick`, `vibeflow-prompt-pack` and `vibeflow-audit` stop with `Knowledge base missing in this worktree: ...` and give the `mkdir -p .vibeflow && cp -RL ...` command that copies it, and they go on without it only when you say so (the loop does not; details in [MANUAL.md](../MANUAL.md)).

## Installation

At the root of the target repo:

```bash
npx setup-vibeflow@latest --cursor
```

The installer copies the files, creates the directories, and appends to `AGENTS.md` automatically. The installer downloads every file from the latest release of `pe-menezes/vibeflow` (the tag that `https://github.com/pe-menezes/vibeflow/releases/latest` leads to), all of it before the first write, and records the version, where it came from and the installer in `.vibeflow/install.json`, one entry per edition. If the release cannot be found, or a download fails, nothing is written. Run it again without `--force` and it says what is installed, and writes nothing; an install that stopped part way, or one with files missing (recorded, or made by an older version with fewer files), exits 1 and names the `--force` command that brings it up to date; a record with none of the edition's files in the project, as in a clone where only `.vibeflow/` went to git, installs as a first install does. It refuses to install, with or without `--force`, when a file it would write, or a folder on the way to it, leads outside the project through a link; if your `AGENTS.md` is a link to a shared file, run the installer from the folder where the real file is. It refuses a file it would write that is a hard link, a file with more than one name, the same way, inside the project or out, because writing it would change the file under each of its names; give that file a copy of its own. A known limitation: a Vibeflow marker pair you quote inside a code fence that opens on the line of a list item is read as a real pair, so the install deletes that example ([#44](https://github.com/pe-menezes/vibeflow/issues/44)).

## Usage

After installation, the skills are available in Cursor in two ways:

### Automatic invocation
Cursor detects which skill is relevant from the conversation's context. For example, if you say "I want to build a new feature", the `vibeflow-discover` skill may be activated automatically.

### Manual invocation (slash commands)
Type `/` in the Agent chat and search for the skill's name:

**Core:**
- `/vibeflow-analyze` — analyzes the codebase and generates `.vibeflow/` (flags: `--fresh`, `--scope`, `--interactive`, `--satellite`, `--rules`, `--measure`)
- `/vibeflow-gen-spec` — generates a spec with DoD (including optional `Rules:` with source and limits), scope, anti-scope and applicable patterns
- `/vibeflow-implement` — implements the spec with guardrails (budget, DoD, patterns, oracle tests for `Rules:` or example tests citing the rule id without a property-testing library); `--loop` turns on the execution loop (below), `--no-loop` turns it off for one run
- `/vibeflow-prompt-pack` — generates a self-contained prompt pack with embedded patterns

**Secondary:**
- `/vibeflow-audit` — audits the implementation against DoD + patterns + tests + Critical Gate (PASS / PARTIAL / FAIL), from a review package of the diff (`--package`, `--base <ref>`), plus a mutation check on code covered by `Rules:`; `--reaudit <commit>` checks a fix round; run by hand, it writes the probes, sabotages risk code and runs the mutation check on code covered by `Rules:` only with `--probes`, and the copy each sabotage is undone from goes to a temporary folder outside the project, never to `.vibeflow/`; each copy is deleted once its file is restored and its hash checked, and the folder after the last restore; `--consolidate-hotfixes` reclassifies hotfix trace docs
- `/vibeflow-discover` — interactive dialogue (1–5 rounds) that turns a vague idea into a PRD
- `/vibeflow-hotfix` — observed defect with reproducible evidence: trace doc + fix + regression test written before the fix, in one call (resumes from a halted doc's path)

**Utilities:**
- `/vibeflow-quick` — fast-track for small tasks (≤4 files)
- `/vibeflow-teach` — updates `.vibeflow/` with corrections, conventions or decisions; `--from <url|path>` imports another repository's rules, skills and docs as indexed documents that `gen-spec` selects per feature
- `/vibeflow-stats` — audit statistics: rates, violations, trends, and the loop's numbers when there are ledgers in `.vibeflow/loop/`

### Execution loop (opt-in)

Off by default. With `/vibeflow-implement <spec> --loop` (or `loop: true` in `.vibeflow/loop/config.md`), the conversation becomes the orchestrator: the executor implements each part in a fresh session, the independent audit runs in another one, and one fix round closes what it left open, a second only with your OK. In Cursor, each fresh session is a chat you open with the one-line instruction the orchestrator writes ("Read `<briefing>` and follow it."). The loop ends in a pull request carrying the evidence when the remote is on GitHub (or GitHub Enterprise) and `gh auth status` is ok for its host; otherwise it pushes the branch and writes the body to `.vibeflow/reviews/<feature>-pr-body.md` for you to open the pull request or merge request by hand. On GitHub Enterprise, the watch of the checks takes the `origin` host in `--repo`; that host form was checked only against a fake `gh`, not against a real GitHub Enterprise. It never merges, deploys, migrates a shared environment or reads production. The kit's scripts need Node.js 18 or newer (below that they exit with code 64). Details in [MANUAL.md](../MANUAL.md) (in Portuguese).

### Rules

The rules apply automatically:
- **vibeflow.mdc** (`alwaysApply: true`) — guardrails and an overview of the methodology, active in every conversation
- **vibeflow-architect.mdc** (`alwaysApply: false`) — the Architect persona, activated by Cursor when the conversation involves planning, specs or audits

## After installation

1. Use the `vibeflow-analyze` skill to generate the `.vibeflow/` folder.
2. Put the knowledge base where your case needs it. The repository is yours, or your team uses Vibeflow: install with `--team` (`--team --force` over an install already made) and commit `.vibeflow/`, `AGENTS.md` and the Cursor files (`git add` with the paths the installer prints). Your team has not adopted Vibeflow: keep it out, as the install without `--team` does, or with `echo '.vibeflow/' >> .git/info/exclude`.
3. For new features, start with `vibeflow-discover`.

See [MANUAL.md](../MANUAL.md) (in Portuguese) for the full documentation, or visit [vibeflow.run](https://vibeflow.run) for the command docs and more about the plugin.
