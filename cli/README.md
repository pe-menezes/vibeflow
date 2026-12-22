# setup-vibeflow

Installs [Vibeflow](https://github.com/pe-menezes/vibeflow) into a project for
the agents that read files from it: Cursor, GitHub Copilot and OpenCode.
Vibeflow is a set of prompts and Node.js scripts that has the agent write a
spec, implement inside it and audit the result against it.

```bash
npx setup-vibeflow@latest --cursor
npx setup-vibeflow@latest --copilot
npx setup-vibeflow@latest --opencode
```

Claude Code, Codex and Hermes Agent install a plugin instead: `--claude` and
`--codex` print the commands.

**Where the files come from.** Every file comes from the latest release of
`pe-menezes/vibeflow`, never from a branch, all of it downloaded before the
first write. If the release cannot be found or a download fails, nothing is
written.

**What it writes.** The edition's prompts, skills and agents, the loop kit, a
Vibeflow block in `AGENTS.md`, a Vibeflow block in `.gitignore` (none with
`--team`, for a team that versions the knowledge base), and
`.vibeflow/install.json`, which records the version, its source and the
installer.

**`--force`.** Run again without it, the installer says what is installed and
writes nothing; an install that stopped part way, or one with files missing,
exits 1 and names the `--force` command. With it, it reinstalls from the
latest release and finishes an install that stopped part way.

**`--team`.** For a repository that is yours, or a team that uses Vibeflow: no
`.gitignore` block, `.vibeflow/` and the edition's lines taken out of a block
already there, and a `.vibeflow/.gitignore` that versions the knowledge base
and keeps each feature's papers out. Over an install already made, it needs
`--force`. An option the installer does not know stops it with exit 1 before
anything is downloaded or written.

Per agent, with updating and removing:
[docs/install.md](https://github.com/pe-menezes/vibeflow/blob/main/docs/install.md).
