# Vibeflow — Copilot Edition

Vibeflow configuration files for **GitHub Copilot**.

## What's included

```
copilot/
├── AGENTS.md                                     → repo root (appended if it already exists)
├── copilot-instructions.md                       → append snippet (optional)
└── github/                                       → maps to .github/ in the target repo
    ├── instructions/vibeflow/
    │   └── vibeflow.instructions.md              → full instructions
    ├── agents/
    │   └── vibeflow-architect.agent.md           → the Architect persona
    ├── prompts/
    │   ├── vibeflow-analyze.prompt.md        (core: deep-analyze codebase)
    │   ├── vibeflow-gen-spec.prompt.md       (core: feature/PRD → spec)
    │   ├── vibeflow-implement.prompt.md      (core: spec → code with guardrails)
    │   ├── vibeflow-audit.prompt.md          (secondary: verify DoD + patterns + gate)
    │   ├── vibeflow-discover.prompt.md       (secondary: idea → PRD)
    │   ├── vibeflow-prompt-pack.prompt.md    (secondary: spec → prompt pack)
    │   ├── vibeflow-hotfix.prompt.md         (secondary: evidence → trace doc + fix + test)
    │   ├── vibeflow-quick.prompt.md          (utility: fast-track ≤4 files)
    │   ├── vibeflow-teach.prompt.md          (utility: update .vibeflow/ + --from import)
    │   └── vibeflow-stats.prompt.md          (utility: audit statistics)
    └── skills/                                       → (reserved for future use)
```

The installer also copies the execution loop kit into `.github/vibeflow/loop/`, downloading from the plugin (`plugins/vibeflow/skills/implement/loop/`, the single source) the files that the kit's `manifest.json` lists, and the `.gitignore` block gains `.github/vibeflow/`. An install made before CLI 0.17.0 does not have the kit: `npx setup-vibeflow@latest --copilot --force` installs it.

Every file uses the `vibeflow-` prefix to avoid clashing with the project's own files.
Instructions live in a `vibeflow/` subfolder (Copilot supports subdirectories).

**Git:** The repository is yours, or your team uses Vibeflow: install with `npx setup-vibeflow@latest --copilot --team`. It writes no `.gitignore` block (from a block already there it takes `.vibeflow/` and the Copilot lines out, and keeps another edition's) and writes `.vibeflow/.gitignore`, which versions the knowledge base `analyze` writes and leaves out each feature's PRDs, specs, audits and review packages; then commit the Copilot files, `AGENTS.md` and `.vibeflow/`, so a clone has what `AGENTS.md` tells the agent to read. Your team has not adopted Vibeflow: install without `--team`, and the installer adds the installed files and the `.vibeflow/` folder to a Vibeflow block in `.gitignore`, so they stay out of commits (with a `.vibeflow/.gitignore` already in the project, a block it writes leaves the folder out, and the folder follows that file); or keep the folder out with `echo '.vibeflow/' >> .git/info/exclude`, which changes no shared file. Once you take a line out of that block, a reinstall of an install recorded in `.vibeflow/install.json`, with its files in the project, does not put it back. With `.vibeflow/` out of git, a new `git worktree` starts without the knowledge base `analyze` wrote in the main checkout: there the `vibeflow-gen-spec`, `vibeflow-implement`, `vibeflow-quick`, `vibeflow-prompt-pack` and `vibeflow-audit` prompts stop with `Knowledge base missing in this worktree: ...` and give the `mkdir -p .vibeflow && cp -RL ...` command that copies it, and they go on without it only when you say so (the loop does not; details in [MANUAL.md](../MANUAL.md)).

## Installation

At the root of the target repo:

```bash
npx setup-vibeflow@latest --copilot
```

The installer copies the files, creates the directories, and appends to `AGENTS.md` and `copilot-instructions.md` automatically. The installer downloads every file from the latest release of `pe-menezes/vibeflow` (the tag that `https://github.com/pe-menezes/vibeflow/releases/latest` leads to), all of it before the first write, and records the version, where it came from and the installer in `.vibeflow/install.json`, one entry per edition. If the release cannot be found, or a download fails, nothing is written. Run it again without `--force` and it says what is installed, and writes nothing; an install that stopped part way, or one with files missing (recorded, or made by an older version with fewer files), exits 1 and names the `--force` command that brings it up to date; a record with none of the edition's files in the project, as in a clone where only `.vibeflow/` went to git, installs as a first install does. It refuses to install, with or without `--force`, when a file it would write, or a folder on the way to it, leads outside the project through a link; if your `AGENTS.md` is a link to a shared file, run the installer from the folder where the real file is. It refuses a file it would write that is a hard link, a file with more than one name, the same way, inside the project or out, because writing it would change the file under each of its names; give that file a copy of its own. A known limitation: a Vibeflow marker pair you quote inside a code fence that opens on the line of a list item is read as a real pair, so the install deletes that example ([#44](https://github.com/pe-menezes/vibeflow/issues/44)).

## Execution loop (opt-in)

Off by default. With the `vibeflow-implement` prompt and `--loop` (or `loop: true` in `.vibeflow/loop/config.md`; `--no-loop` turns it off for one run), the chat becomes the orchestrator: the executor implements each part in a fresh session, the independent audit runs in another one, and one fix round closes what it left open, a second only with your OK. The fix is audited again (`vibeflow-audit --reaudit <commit>`) only when it touched money, permissions, sending, deletion or another person's data. In Copilot, each fresh session is a chat you open with the one-line instruction the orchestrator writes ("Read `<briefing>` and follow it."). The loop ends in a pull request carrying the evidence when the remote is on GitHub (or GitHub Enterprise) and `gh auth status` is ok for its host; otherwise it pushes the branch and writes the body to `.vibeflow/reviews/<feature>-pr-body.md` for you to open the pull request or merge request by hand. On GitHub Enterprise, the watch of the checks takes the `origin` host in `--repo`; that host form was checked only against a fake `gh`, not against a real GitHub Enterprise. It never merges, deploys, migrates a shared environment or reads production. The kit's scripts need Node.js 18 or newer (below that they exit with code 64). Run by hand, `vibeflow-audit` runs probes, sabotages risk code and runs the mutation check on code covered by `Rules:` only with `--probes`; the copy each sabotage is undone from goes to a temporary folder outside the project, never to `.vibeflow/`; each copy is deleted once its file is restored and its hash checked, and the folder after the last restore. Details in [MANUAL.md](../MANUAL.md) (in Portuguese).

## After installation

1. Use the `vibeflow-analyze` prompt to generate the `.vibeflow/` folder.
2. Put the knowledge base where your case needs it. The repository is yours, or your team uses Vibeflow: install with `--team` (`--team --force` over an install already made) and commit `.vibeflow/`, `AGENTS.md` and the Copilot files (`git add` with the paths the installer prints). Your team has not adopted Vibeflow: keep it out, as the install without `--team` does, or with `echo '.vibeflow/' >> .git/info/exclude`.
3. For new features, start with `vibeflow-discover`.

See [MANUAL.md](../MANUAL.md) (in Portuguese) for the full documentation, or visit [vibeflow.run](https://vibeflow.run) for the command docs and more about the plugin.
