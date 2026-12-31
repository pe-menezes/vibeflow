# Vibeflow

Ten commands for the coding agent you already use. You say how the product has to behave. The agent builds all of it and checks it once, by using it.

This folder is the plugin that Claude Code, Codex and Hermes Agent install. Cursor, GitHub Copilot and OpenCode get the same ten texts from an installer.

## Install

Claude Code:

```bash
claude plugin install vibeflow --marketplace pe-menezes/vibeflow
```

Codex:

```bash
codex plugin marketplace add pe-menezes/vibeflow
codex plugin add vibeflow@vibeflow-marketplace
```

Hermes Agent:

```bash
hermes plugins install pe-menezes/vibeflow/plugins/vibeflow
hermes plugins enable vibeflow
```

Then open a new session. Claude Desktop, the other three programs, updating, removing and what changes for those who come from 1.x are in the [install guide](https://github.com/pe-menezes/vibeflow/blob/main/docs/install.md).

## Use

Once, if the project already has code:

```text
/vibeflow:analyze
```

It writes one page about how to change that code the way it is already done there. Then, for each thing you want:

```text
/vibeflow:implement due dates on tasks
```

It asks what is missing, shows you how the thing will behave and waits for your ok. Then it builds all of it, uses it, and has an agent that has not seen the conversation read the change. For a small change, the plan is three lines.

That is how Claude Code spells them. In Codex and Hermes, ask in plain words: "use Vibeflow to implement due dates on tasks".

The other eight are for when you want less than the whole path: `quick` for a small change, `hotfix` for something broken, `discover` to think an idea through, `gen-spec` for the spec alone, `audit` to know if finished work can go live, `prompt-pack` to hand the work to another agent, `teach` to make the project remember something and `stats` to see what the audits have been finding.

What was agreed, what the product promises and what each audit found stay in your project, in `.vibeflow/`, as plain text.

## More

- [vibeflow.run](https://vibeflow.run): the commands and examples, in English and Portuguese
- [The same request](https://github.com/pe-menezes/vibeflow/tree/main/docs/example), with and without Vibeflow
- [Manual](https://github.com/pe-menezes/vibeflow/blob/main/MANUAL.md), in Portuguese
- [Changelog](https://github.com/pe-menezes/vibeflow/blob/main/CHANGELOG.md)

`pe-menezes/vibeflow-claude` is a copy of this folder that a workflow writes, for those who installed from there. Issues and pull requests go to [pe-menezes/vibeflow](https://github.com/pe-menezes/vibeflow).

## License

MIT
