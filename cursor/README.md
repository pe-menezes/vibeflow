# Vibeflow for Cursor

The ten commands in Cursor's format. At the root of your project:

```bash
npx setup-vibeflow@latest --cursor
```

| Here | In your project | What it is |
|---|---|---|
| `skills/vibeflow-<command>/` | `.cursor/skills/` | One skill for each command |
| `rules/vibeflow.mdc` | `.cursor/rules/` | A short rule that is always on: read `.vibeflow/` before changing code, and when to use each command |
| `AGENTS.md` | A block in your `AGENTS.md` | The same, for the other agents that read that file |

In the Agent chat, type `/vibeflow-implement` and what you want. You can also ask in plain words, and Cursor picks the skill by its description.

[Updating and removing](../docs/install.md#updating-and-removing-cursor-copilot-and-opencode) and [sharing it with your team](../docs/install.md#what-goes-into-git) are in the install guide. How to use each command is in the [README](../README.md#commands).

`scripts/editions.mjs` writes everything in this folder except this page. To change a command, change [the source](../plugins/vibeflow/skills/).
