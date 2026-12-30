# Installing Vibeflow

Claude Code, Codex and Hermes Agent install a plugin. Cursor, GitHub Copilot and OpenCode read files from your project, and an installer, `setup-vibeflow`, writes them there. All six get the same ten commands. The plugin commands on this page were last run on Claude Code 2.1.358, Codex CLI 0.180.0 and Hermes Agent 0.22.5.

- [Claude Code](#claude-code)
- [Claude Desktop](#claude-desktop)
- [Codex](#codex)
- [Hermes Agent](#hermes-agent)
- [Cursor](#cursor)
- [GitHub Copilot](#github-copilot)
- [OpenCode](#opencode)
- [Updating and removing Cursor, Copilot and OpenCode](#updating-and-removing-cursor-copilot-and-opencode)
- [Coming from 1.x](#coming-from-1x)
- [What the installer does](#what-the-installer-does)
- [What goes into git](#what-goes-into-git)

## Claude Code

```bash
claude plugin install vibeflow --marketplace pe-menezes/vibeflow
```

If `claude plugin install --help` does not list `--marketplace`, run these two inside a Claude Code session in the terminal:

```text
/plugin marketplace add pe-menezes/vibeflow
/plugin install vibeflow@vibeflow-marketplace
```

Open a new session and type `/vibeflow:analyze`. If the project has no code yet, go straight to `/vibeflow:implement` and what you want. The same goes for the other programs.

Update, then restart Claude Code:

```bash
claude plugin marketplace update vibeflow-marketplace
claude plugin update vibeflow@vibeflow-marketplace
```

Remove:

```bash
claude plugin uninstall vibeflow@vibeflow-marketplace
claude plugin marketplace remove vibeflow-marketplace
```

If you installed from `pe-menezes/vibeflow-claude`, it keeps working. It is a copy that receives each version by itself.

## Claude Desktop

1. In the sidebar, open **Customize**, then **Plugins**.
2. Click **Add**, then **Add marketplace**, and enter `pe-menezes/vibeflow`.
3. Under **Discover**, select **Vibeflow** and install it.

Update: select **Check for updates** on the marketplace. Remove: open the plugin under **Customize**, **Plugins**, and select **Remove**. These names come from [Claude's own guide](https://claude.com/docs/cowork/guide/plugins), and your version may show others.

## Codex

```bash
codex plugin marketplace add pe-menezes/vibeflow
codex plugin add vibeflow@vibeflow-marketplace
```

Start a new task and ask in plain words: "analyze this project with Vibeflow".

Update:

```bash
codex plugin marketplace upgrade vibeflow-marketplace
codex plugin add vibeflow@vibeflow-marketplace
```

Remove:

```bash
codex plugin remove vibeflow@vibeflow-marketplace
codex plugin marketplace remove vibeflow-marketplace
```

## Hermes Agent

```bash
hermes plugins install pe-menezes/vibeflow/plugins/vibeflow
hermes plugins enable vibeflow
```

Start a new session and ask in plain words, as in Codex.

Update:

```bash
hermes plugins update vibeflow
```

Remove:

```bash
hermes plugins remove vibeflow
```

## Cursor

At the root of your project, with Node.js 18 or newer:

```bash
npx setup-vibeflow@latest --cursor
```

It writes:

- one skill for each command, in `.cursor/skills/vibeflow-<command>/`
- a short rule that is always on, `.cursor/rules/vibeflow.mdc`
- a block in `AGENTS.md`, another in `.gitignore`, and the record of the install in `.vibeflow/install.json`

Type `/vibeflow-analyze` in the Agent chat.

## GitHub Copilot

At the root of your project, with Node.js 18 or newer:

```bash
npx setup-vibeflow@latest --copilot
```

It writes:

- one skill for each command, in `.github/skills/vibeflow-<command>/`
- a short instruction that is always on, in `.github/instructions/vibeflow/`
- a block in `AGENTS.md`, another in `.gitignore`, one more in `.github/copilot-instructions.md` if your project has that file, and the record of the install in `.vibeflow/install.json`

Type `/vibeflow-analyze` in Copilot Chat.

## OpenCode

At the root of your project, with Node.js 18 or newer:

```bash
npx setup-vibeflow@latest --opencode
```

It writes:

- the ten commands as skills, in `.opencode/skills/<command>/`
- the `/vibeflow-<command>` entries, in `.opencode/commands/`
- a block in `AGENTS.md`, which OpenCode always loads, another in `.gitignore`, and the record of the install in `.vibeflow/install.json`

Type `/vibeflow-analyze` in the interactive terminal. `opencode run` does not expand commands, so there ask in plain words.

The skills keep the names of the source, with no prefix. If your project already has a skill of its own with one of the ten names, such as `audit` or `stats`, rename it before you install. Without `--force` the installer leaves yours in place and Vibeflow's is missing. With `--force` it writes over yours.

## Updating and removing Cursor, Copilot and OpenCode

Update by installing again with `--force`:

```bash
npx setup-vibeflow@latest --cursor --force
npx setup-vibeflow@latest --copilot --force
npx setup-vibeflow@latest --opencode --force
```

If your team has it in git, add `--team`.

There is no command that removes an edition. Delete by hand:

- the files listed above for that edition
- the block between `<!-- vibeflow:start -->` and `<!-- vibeflow:end -->` in `AGENTS.md` and, for Copilot, in `.github/copilot-instructions.md`
- the Vibeflow lines in `.gitignore`
- the edition's entry in `.vibeflow/install.json`

In any of the six programs, what the commands wrote stays in `.vibeflow/`, and `analyze` may have left one line in your `CLAUDE.md` or `AGENTS.md`: `Read @.vibeflow/index.md before changing code.` If you are leaving for good, delete both.

## Coming from 1.x

Nothing changes until you update, unless you turned on automatic updates for the marketplace, in Claude Code or in Claude Desktop. If you depend on something that left, such as the loop, stay on 1.32.0 or [go back to it](#going-back-to-1320). It stays available and keeps working. New fixes, security ones included, go to 2.x.

1. **Update** with the commands above for your agent. In Cursor, Copilot and OpenCode, `--force` also takes out the files that 1.x installed and 2.0 does not have, and names each one. A file of yours stays.
2. **Run `analyze` once in each project.** It writes `.vibeflow/index.md` again, now as one page. The old files next to it do no harm, and you can have them cleaned in the same request. If `.vibeflow/` is not in git, copy the folder first, because what is deleted there does not come back:

   ```text
   /vibeflow:analyze this project comes from Vibeflow 1.x. Bring into the
   page what still holds in .vibeflow/conventions.md, .vibeflow/decisions.md
   and .vibeflow/patterns/. Then delete those three, and also
   .vibeflow/hotfixes/, .vibeflow/loop/, .vibeflow/briefings/,
   .vibeflow/progress/ and .vibeflow/reviews/.
   ```

   In Cursor, Copilot and OpenCode, it opens with `/vibeflow-analyze`. In Codex and Hermes, with "use Vibeflow to analyze this project".
3. **Keep everything else.** `rules.md`, `specs/`, `prds/`, `audits/`, `prompt-packs/` and the `.gitignore` inside `.vibeflow/` are used as they are. A new rule goes into `rules.md` as one plain sentence, and `implement` builds a spec that 1.x wrote.

What you used before, and what to do now:

| 1.x | 2.0 |
|---|---|
| `implement --loop` | `implement`. It builds the whole delivery and audits it once. It opens a pull request if you ask |
| `gen-spec` that splits the work into parts | One spec for the whole delivery. Ask for slices if you want to receive it in slices |
| `analyze --scope`, `--fresh`, `--interactive`, `--satellite`, `--measure` | Say it: "analyze only the billing folder" |
| `analyze --rules <area>` | Say it: "analyze the rules of billing" |
| `teach --from <repository>` | Say it: "teach what holds here from that repository" |
| `audit`, which only reported | It also fixes what would hurt someone. If you want only the opinion, say so |
| `audit --reaudit`, `--probes`, `--package`, `--base` | They are gone. There is one reading and one round of fixes |
| `quick`, which wrote a prompt pack | It does the change, after an agreement in three lines. For a pack, use `prompt-pack` |
| PASS, PARTIAL and FAIL | Ready or not ready |
| The file budget and the Definition of Done | They are gone. The rules of the spec, each with an example, say when it is done |
| The lock on approved rules | It is gone. A request that goes against a rule still stops and asks, because the agent reads `rules.md`. No program checks |
| The Critical Gate | It is gone. If you counted on it to find secrets or destructive operations, put a scanner in your CI |
| The `architect` agent | `discover` and `gen-spec` |

### Going back to 1.32.0

In Cursor, Copilot and OpenCode, first delete the Vibeflow lines of `.gitignore`, `.vibeflow/.gitignore` and `.vibeflow/install.json`, so that the old installer writes its own.

| Agent | What to do |
|---|---|
| Claude Code | [Remove](#claude-code) the plugin and the marketplace, then<br>`claude plugin marketplace add pe-menezes/vibeflow#v1.32.0`<br>`claude plugin install vibeflow@vibeflow-marketplace` |
| Codex | [Remove](#codex) the plugin and the marketplace, then<br>`codex plugin marketplace add pe-menezes/vibeflow --ref v1.32.0`<br>`codex plugin add vibeflow@vibeflow-marketplace` |
| Hermes Agent | `hermes plugins install --force --ref 450206610ff367cb973fa5ca8029b85373366741 pe-menezes/vibeflow/plugins/vibeflow` |
| Cursor, Copilot and OpenCode | `VIBEFLOW_BASE_URL=https://raw.githubusercontent.com/pe-menezes/vibeflow/v1.32.0 npx setup-vibeflow@0.19.1 --cursor --force`<br>In Copilot, also delete `.github/skills/vibeflow-*/`, which 1.x does not know |

## What the installer does

This is about `setup-vibeflow`, for Cursor, Copilot and OpenCode. It is tested on macOS and Linux. It has not been tested on Windows yet, and reports are welcome.

- **It downloads from the latest release** of `pe-menezes/vibeflow`, never from a branch, and finishes every download before it writes the first file. If a download fails, nothing is written. To install from a mirror, set `VIBEFLOW_BASE_URL`.
- **It records what it did** in `.vibeflow/install.json`: for each edition, the version, where it came from and which installer wrote it.
- **It does not write over an install by accident.** Without `--force`, it says which version is there and stops. If files are missing, or an earlier run stopped in the middle, it exits with 1 and gives you the command that finishes the job.
- **`--force` installs again** from the latest release, over the files that are Vibeflow's. It also takes out, one by one, the files that only 1.x had. A file of yours in the same folder stays, except in OpenCode, where a skill of yours with one of the ten names is written over. See [OpenCode](#opencode).
- **In `AGENTS.md`, it only touches its own block**, between `<!-- vibeflow:start -->` and `<!-- vibeflow:end -->`. The rest of the file stays as it was.
- **It keeps itself out of git**, with a block in your `.gitignore`. If you take a line out of that block, it stays out. With `--team`, it does the opposite. See [What goes into git](#what-goes-into-git).
- **It never writes outside your project.** If a file or a folder on the way is a link that leads out, or a file has more than one name (a hard link), it stops before writing anything and says which one. If your `AGENTS.md` is a link to a shared file, run the installer in the folder where the real file is.
- **It only edits text in UTF-8.** If your `AGENTS.md`, `.gitignore` or `.github/copilot-instructions.md` has another encoding, it stops before writing. Save the file as UTF-8 and run it again.
- **It exits with 0** when the edition is installed or was already there, and with 1 when it stopped, an unknown option included.

A known problem: if you quote the two Vibeflow markers in a code block that starts on the line of a list item, the installer takes them for real ones and replaces your example ([#44](https://github.com/pe-menezes/vibeflow/issues/44)).

## What goes into git

`index.md` and `rules.md` are worth sharing: they say how to work in this project and what the product promises. The documents of each feature (`prds/`, `specs/`, `audits/`, `prompt-packs/`) are up to you.

**The repository is yours, or your team uses Vibeflow.** With the plugin, commit `.vibeflow/index.md`, `.vibeflow/rules.md` when there is one, and the line in `CLAUDE.md` or `AGENTS.md`, if `analyze` added one.

With Cursor, Copilot or OpenCode, install with `--team`, or `--team --force` if it is already installed. The installer then writes no block in `.gitignore`, takes its own lines out of a block that is there, writes a `.vibeflow/.gitignore` that keeps the documents of each feature out, and tells you what to `git add`.

**Your team does not use Vibeflow.** Keep the whole folder out without changing a shared file:

```bash
echo '.vibeflow/' >> .git/info/exclude
```

Two changes still show up in files that your team shares. Leave them out of your commits:

- the line that `analyze` may add to `CLAUDE.md` or `AGENTS.md`. You can also ask it not to touch them, since `implement` and `gen-spec` read the page anyway
- the blocks that the installer adds to `AGENTS.md` and `.gitignore`, in Cursor, Copilot and OpenCode

A new `git worktree` has only what is in git. If `.vibeflow/` is out, copy the folder there before you start.
