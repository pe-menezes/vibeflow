# Vibeflow for OpenCode

The ten commands for OpenCode, which runs [the source](../plugins/vibeflow/skills/) as it is. At the root of your project:

```bash
npx setup-vibeflow@latest --opencode
```

| Here | In your project | What it is |
|---|---|---|
| `../plugins/vibeflow/skills/<command>/` | `.opencode/skills/<command>/` | The ten commands |
| `commands/vibeflow-<command>.md` | `.opencode/commands/` | One line each, so you can type `/vibeflow-<command>` |
| `AGENTS.md` | A block in your `AGENTS.md`, which OpenCode always loads | Read `.vibeflow/` before changing code, and when to use each command |

In the interactive terminal, type `/vibeflow-implement` and what you want. `opencode run` does not expand commands, so there ask in plain words: "use the implement skill to ...". That works in the terminal too, because OpenCode picks a skill by its description.

The skills keep the names of the source, with no prefix. If your project already has a skill called `audit`, or another of the ten names, read [what the installer does with it](../docs/install.md#opencode) first.

[Updating and removing](../docs/install.md#updating-and-removing-cursor-copilot-and-opencode) and [sharing it with your team](../docs/install.md#what-goes-into-git) are in the install guide. How to use each command is in the [README](../README.md#commands).

`scripts/editions.mjs` writes everything in this folder except this page.
