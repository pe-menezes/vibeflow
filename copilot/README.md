# Vibeflow for GitHub Copilot

The ten commands in Copilot's format. At the root of your project:

```bash
npx setup-vibeflow@latest --copilot
```

| Here | In your project | What it is |
|---|---|---|
| `github/skills/vibeflow-<command>/` | `.github/skills/` | One skill for each command |
| `github/instructions/vibeflow/` | `.github/instructions/vibeflow/` | A short instruction that Copilot always loads: read `.vibeflow/` before changing code, and when to use each command |
| `AGENTS.md` | A block in your `AGENTS.md` | The same, for the other agents that read that file |
| `copilot-instructions.md` | A block in your `.github/copilot-instructions.md`, if you have one | The same again, for projects that already use that file |

In Copilot Chat, type `/vibeflow-implement` and what you want. You can also ask in plain words, and Copilot picks the skill by its description. In 1.x the commands were prompt files, and VS Code [stops reading those by February 2027](https://code.visualstudio.com/docs/agent-customization/prompt-files).

[Updating and removing](../docs/install.md#updating-and-removing-cursor-copilot-and-opencode) and [sharing it with your team](../docs/install.md#what-goes-into-git) are in the install guide. How to use each command is in the [README](../README.md#commands).

`scripts/editions.mjs` writes everything in this folder except this page. To change a command, change [the source](../plugins/vibeflow/skills/).
