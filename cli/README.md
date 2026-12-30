# setup-vibeflow

Installs [Vibeflow](https://github.com/pe-menezes/vibeflow) in a project, for the agents that read files from it: Cursor, GitHub Copilot and OpenCode.

Vibeflow is ten commands, each one a short text that your agent reads. You say how the product has to behave. The agent builds all of it and checks it once, by using it.

At the root of your project, with Node.js 18 or newer:

```bash
npx setup-vibeflow@latest --cursor
npx setup-vibeflow@latest --copilot
npx setup-vibeflow@latest --opencode
```

Claude Code, Codex and Hermes Agent install a plugin instead. `--claude` and `--codex` print the commands.

## What it does

- It downloads every file from the latest release, never from a branch, before it writes the first one. If something fails, nothing is written.
- It writes the ten commands as skills, in `.cursor/skills/`, `.github/skills/` or `.opencode/skills/`, so you can type them after a `/` and your agent can also choose one by itself.
- It adds a block to `AGENTS.md` and another to `.gitignore`, and records the version in `.vibeflow/install.json`.
- It never writes outside the project, and it leaves what is yours as it was, with one exception. In OpenCode the skills have plain names, so `--force` writes over a skill of yours called `audit`, or any other of the ten names. Rename yours first.

## Options

| Option | What it does |
|---|---|
| `--force` | Installs again over what is there. Coming from 1.x, it also takes out the files that 2.0 does not have, such as the prompts of Copilot, which are now skills, and names each one. If an install stopped in the middle, it finishes it |
| `--team` | For a team that uses Vibeflow: its files go to git, and the documents of each feature stay out. Over an install that is there, use it with `--force` |
| `--help` | Shows the options |

Updating, removing and what goes into git are in the [install guide](https://github.com/pe-menezes/vibeflow/blob/main/docs/install.md).

## If you need 1.x

This installer starts at Vibeflow 2.0. The last 1.x is 1.32.0, and it still installs with the installer it had, over 2.0 too:

```bash
VIBEFLOW_BASE_URL=https://raw.githubusercontent.com/pe-menezes/vibeflow/v1.32.0 npx setup-vibeflow@0.19.1 --cursor --force
```

In Copilot, also delete `.github/skills/vibeflow-*/`, which 1.x does not know. The [install guide](https://github.com/pe-menezes/vibeflow/blob/main/docs/install.md#going-back-to-1320) has the way back for every program.
