# Working on this repository

Vibeflow is ten short texts that a coding agent reads. Everything else here gets them to six programs, or explains them.

## Where things live

| Path | What it is |
|---|---|
| `plugins/vibeflow/skills/<command>/SKILL.md` | The ten commands. This is the source, and the only place where a command is written |
| `plugins/vibeflow/` | The plugin that Claude Code, Codex and Hermes Agent install, with a manifest for each one |
| `.claude-plugin/`, `.agents/plugins/` | The catalogs where Claude Code and Codex find the plugin |
| `copilot/`, `cursor/`, `opencode/` | The ten commands in the format of each program. `scripts/editions.mjs` writes everything there except the READMEs |
| `cli/` | `setup-vibeflow`, the npm installer for Cursor, Copilot and OpenCode |
| `site/` | [vibeflow.run](https://vibeflow.run), in English and Portuguese |
| `docs/` | How to install, and one real run |
| `test/` | The suite that the CI runs |

`pe-menezes/vibeflow-claude` is a copy of the plugin, for those who installed from there. A workflow writes it after a push to `main`, once the suite passes. Never edit it.

## Changing a command

Edit its `SKILL.md` in `plugins/vibeflow/skills/`, then write the editions and run the suite:

```bash
node scripts/editions.mjs
node --test "test/**/*.test.mjs"
```

Do not edit an edition by hand. The next run of the script writes over it, and a test fails while the two differ. The rule that stays on in Cursor, Copilot and OpenCode, which says when to use each command, is written in the script.

**How to write one.** Put in only what the model does not do by itself. Say what has to be true at the end and leave the way to the agent. Write each rule once, in plain words, in the one command where it applies, and let the others point there. If you are writing a fixed list of cases, look for the rule behind it. Capital letters do not make a sentence clearer. A command has no options, because the person says what they want in their own words.

**What gets in.** A sentence enters after you saw a current model get a real task wrong without it, and it stays only if it also helps in a case that you did not use to write it. It leaves when the model no longer needs it. The ten texts have about 2,900 words. When something has to go in, look first for what can come out.

## What the tests protect

They cover what would break someone's day: the installer and the files of the person who runs it, the editions matching the source, the version numbers matching each other, what each program demands of the format, the links and the commands written in the documents, and the site. They need Node.js 22.18 or newer and nothing else.

No test checks that a sentence is still written in a command. That protects nobody, and only running the command in a real project shows if it works. Before you add a test, say who gets hurt without it.

## Releasing a version

1. Raise the version in the three plugin manifests (`plugins/vibeflow/plugin.json`, `.claude-plugin/plugin.json` and `.codex-plugin/plugin.json` inside `plugins/vibeflow/`) and in the three places of `.claude-plugin/marketplace.json`. Write the entry at the top of `CHANGELOG.md`: what changes for whoever uses it, what left, how to update, what was measured and on how many runs. A test compares the numbers.
2. Raise the version of `cli/`, in `package.json` and `package-lock.json`, only when the installer changed.
3. Merge into `main`. The mirror and the site publish themselves.
4. If the installer changed, publish `cli/` to npm.
5. Publish the release on GitHub, with the tag `vX.Y.Z`. The installer downloads from the latest release, so this is when the version reaches Cursor, Copilot and OpenCode.

Do the last three one right after the other, because in between the installer and the release may not fit. In 2.0, for example, the 0.19.1 installer stops with an error when it meets the new release, and 0.20.0 refuses an older one and gives the command that installs it. Neither writes anything.

## What each program demands

- **Codex** refuses a skill with a header it does not know, or with a description over 1,024 characters or with `<` or `>` in it.
- **Hermes Agent** refuses a `plugin.json` with a field it does not expect. It finds the skills by their place, `skills/<command>/SKILL.md`, and reads every file of the plugin for risky text before it installs.
- **Copilot** loads a skill only when its `name` is the name of its folder.
- **OpenCode** names a command after its file.
- **All of them** choose a skill by its `description`, so it has to say when to use it.

The installer takes one file from each skill, so a skill folder has only its `SKILL.md`.

## Documents

- `README.md` is for someone who has just arrived: what it is, how to install it, the first thing to do.
- `docs/install.md` has everything about installing, updating and removing. The other documents point there.
- `MANUAL.md` is how to use Vibeflow well. It is the only one in Portuguese.
- `docs/example/` is one request built twice, with and without Vibeflow. The conversations are translated, and what was cut is marked.

When a change alters what someone sees, change the document that says it, in the same pull request.

This repository is public. No private project, no person and no path of your machine goes in. A number goes in only if somebody measured it, with the size of the sample next to it.
