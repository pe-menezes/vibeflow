# Vibeflow

> Spec-driven development for AI agents. Define what to build, let the agent build it right.

Vibeflow is a shared plugin for Codex, Claude Code, Claude Desktop and Hermes
Agent, and OpenCode runs its skills unchanged from the project. It analyzes
your codebase, generates grounded specs with a binary
Definition of Done, implements within explicit scope and budget guardrails, and
audits the result against your project's real patterns.

## Install

### Codex

Add the main repository as a marketplace and install the plugin:

```bash
codex plugin marketplace add pe-menezes/vibeflow
codex plugin add vibeflow@vibeflow-marketplace
```

Start a new Codex task after installation so the skills are loaded. Vibeflow
skills are selected automatically from natural-language requests; for example,
ask Codex to “analyze this project with Vibeflow” or “generate a Vibeflow spec
for this feature.”

### Hermes Agent

Install the package from this repository's path and enable it:

```bash
hermes plugins install pe-menezes/vibeflow/plugins/vibeflow
hermes plugins enable vibeflow
```

The install scan flags lines of the skills as risks, among them the kit
README's description of the secret detector, and it holds a plugin from a
community source on such findings. In a terminal it asks whether to install
anyway. Without a terminal it refuses, and `--force` installs:

```bash
hermes plugins install --force pe-menezes/vibeflow/plugins/vibeflow
```

Start a new Hermes session after installation so the skills are loaded. As in
Codex, the skills are selected from natural-language requests; Hermes has no
slash commands for them.

### Claude Desktop

1. Open **Customize** in the sidebar.
2. Click **+** next to “Personal plugins”, then **Add marketplace**.
3. Paste `pe-menezes/vibeflow`.
4. Click **Sync**.
5. Choose **Browse plugins** and install **Vibeflow**.

### Claude Code CLI

```bash
claude plugin install vibeflow --marketplace pe-menezes/vibeflow
```

`--marketplace` adds the marketplace first when it is not there yet. If
`claude plugin install --help` does not list `--marketplace`, run these two
inside a Claude Code session in the terminal:

```text
/plugin marketplace add pe-menezes/vibeflow
/plugin install vibeflow@vibeflow-marketplace
```

Updating and removing: [docs/install.md](https://github.com/pe-menezes/vibeflow/blob/main/docs/install.md#claude-code).

Existing installations that use `pe-menezes/vibeflow-claude` remain
supported. That repository is a compatibility mirror generated from this
package.

### OpenCode

OpenCode does not read this package as a plugin. The installer copies its ten
skills, unchanged, into the project, with three agents and ten commands of the
OpenCode edition:

```bash
npx setup-vibeflow@latest --opencode
```

The skills land in `.opencode/skills/<name>/`, keeping their names, because
OpenCode loads a skill only when its name matches its folder; the agents in
`.opencode/agents/` and the commands in `.opencode/commands/`. The Claude Code
agent files in `agents/` do not load there: a comma-separated `tools:` field
makes OpenCode drop the file without a word. See
[`opencode/README.md`](https://github.com/pe-menezes/vibeflow/blob/main/opencode/README.md).

### Local development

From a checkout of the main repository:

```bash
# Codex
codex plugin marketplace add /absolute/path/to/vibeflow
codex plugin add vibeflow@vibeflow-marketplace
```

```text
# Claude Code
/plugin marketplace add /absolute/path/to/vibeflow
/plugin install vibeflow@vibeflow-marketplace
```

## Quick start

The core workflow is the same on every host:

```text
analyze              → scan the codebase and build .vibeflow/ knowledge
gen-spec "feature"   → define DoD, scope, anti-scope, and patterns
implement <spec>     → implement within the agreed guardrails
audit <spec>         → verify the result with evidence
```

In Claude, invoke the namespaced commands such as `/vibeflow:analyze`. In
Codex and Hermes, describe the same goal naturally and the matching skill is
discovered from its description. OpenCode does both: it can load the skill by
its description, and its interactive terminal has the `/vibeflow-<name>`
commands, with a hyphen (`/vibeflow-analyze`); `opencode run` does not expand
them, and the expansion in that terminal was not checked for this edition.

## Workflows

| Skill | What it does |
|-------|--------------|
| `analyze` | Deep-analyzes the codebase and builds `.vibeflow/` project knowledge |
| `discover` | Turns a vague idea into a focused PRD through a short dialogue |
| `gen-spec` | Produces an implementation contract with binary DoD (including optional `Rules:` with source and limits) and anti-scope |
| `implement` | Implements an approved spec within its budget and patterns, proving `Rules:` with oracle tests (or example tests citing the rule id without a property-testing library); `--loop` runs the execution loop |
| `audit` | Checks DoD, patterns, tests, `Rules:` proofs with a mutation check on rule-covered code, and the destructive-operation Critical Gate from a review package; `--reaudit` checks a fix round |
| `hotfix` | Fixes an evidenced defect with a trace document and regression test |
| `prompt-pack` | Creates a self-contained handoff for another agent or task (carries `Rules:` and their proof instructions) |
| `quick` | Fast-tracks a clear task that fits in four files or fewer |
| `teach` | Adds corrections, conventions, or decisions; `--from` imports another repository's rules and docs, which `gen-spec` selects per feature |
| `stats` | Aggregates audit verdicts, gaps, and quality trends, plus the loop's numbers |

## The execution loop

`implement --loop` is off by default: without it, `implement` runs its
pipeline (phases 0 to 8) as before. With it (or `loop: true` in
`.vibeflow/loop/config.md`; `--no-loop` turns it off for one run), the session
becomes the orchestrator: an executor implements each part in a fresh session,
the orchestrator checks the work from outside, an independent audit reads it
from a review package, and one fix round closes what it left open, a second only
with your OK. The fix is audited again only when it touched money, permissions,
sending, deletion or another person's data. With your OK, asked once per feature,
every round is committed on the feature branch, and the loop ends with a pull
request carrying the evidence. The agent never merges, deploys, migrates a shared environment or
reads production.

In Claude Code the rounds run in the `vibeflow:executor` and `vibeflow:auditor`
agents; in Codex, in a native subagent or a new task given the briefing's path;
in Hermes, in a `delegate_task` task whose `goal` points at the briefing and
whose `context` names the role file, its result arriving as a new turn at the
end of the round, or in the `delegate_task` call itself in a session with no
later-result consumer, such as a one-shot CLI run or cron, where the
orchestrator reads it and goes on; in OpenCode, in a foreground call of its
`subagent` tool to the `executor` or `auditor` agent of the OpenCode edition
(the host's `general` when the edition is not installed), the round ending
when the call returns. In OpenCode the orchestrator is Build: the `architect`
agent cannot open a subagent. Not checked for this edition: a whole
`implement --loop` run on OpenCode, whether a foreground `subagent` call has a
time ceiling, and how a subagent's permission question reaches you.
The loop kit (principles, briefing templates, the orchestrator's flow, the PR
body template, the role files, the scripts, and the text that only one mode or
a rare state of a skill reads: `knowledge-base.md`, `audit/`, `analyze/` and
`teach/`) lives in
`skills/implement/loop/` and ships with the plugin; the OpenCode installer
copies it to `.opencode/skills/implement/loop/`, beside the `implement` skill.
Its scripts need Node.js 18
or later and exit 64 below it; `preflight.mjs --power` is macOS only. In
Claude Code the loop needs version 2.1.69 or newer, the one that substitutes
`${CLAUDE_SKILL_DIR}` in a skill's body. An `audit` run by hand needs it too,
to build its review package: on an older version it does not find the kit,
records `Review package: none (kit not installed)` and computes the diff as
before, and updating Claude Code, not the plugin, fixes it. On that version,
`audit --reaudit`, `audit --consolidate-hotfixes`, `teach --from`,
`analyze --scope`, `analyze --satellite` and `analyze --rules` stop and say to
update Claude Code. In OpenCode, Codex
and Hermes the variable is never substituted, and the skills resolve the kit
path from their own folder.

The pull request at the end is opened with `gh`, so it needs a remote on GitHub
(or GitHub Enterprise) and `gh auth status` ok for its host; the `pr ending`
line of `preflight.mjs` tells you before the first dispatch. Without it, the
loop pushes the branch and writes the body to
`.vibeflow/reviews/<feature>-pr-body.md`, for you to open the pull request or
merge request by hand. On GitHub Enterprise, the watch of the checks takes the
`origin` host in `--repo`; that host form was checked only against a fake
`gh`, not against a real GitHub Enterprise.

The audit leaves no test in the project: its probes are deleted when it ends,
and the report keeps, as code, the one that shows each open finding. What holds
a defect from then on is the one test its fix brings.

A standalone `audit` runs probes, sabotages risk code and runs the
mutation check on code covered by `Rules:` only with `--probes`; without it,
the report records
`Sabotage: skipped (standalone audit; --probes runs it)`. The copy each
sabotage is undone from goes to a temporary folder outside the project, never
to `.vibeflow/`; each copy is deleted once its file is restored and its hash
checked, and the folder after the last restore.

`implement --loop` freezes the whole spec during each part: `rules-lock.mjs`
records the sha256 of the spec's bytes at the part's dispatch and checks it on
every outside check, so any change to the spec, its rules included, stops the
round. Each part of a split feature locks its own spec in the feature's one
ledger; recording a new part's spec waits until every other locked spec still
holds or has a `Decision:`. A change to the spec requires a ledger line starting with `Decision:`
that cites the spec's new hash; it accepts only the change in front of it, and
`rules-lock.mjs record` runs again right after it. In `--loop` this lock freezes the
spec whether or not it has `Rules:`. Outside `--loop`, specs without `Rules:`,
including older specs with property lines, run as before.

## Project knowledge

Vibeflow stores its durable project context in one directory:

```text
.vibeflow/
├── .gitignore     # written by analyze: versions the knowledge base, not each feature's papers
├── index.md
├── conventions.md
├── decisions.md
├── rules.md       # optional: what the product promises, approved by you
├── patterns/
├── prds/
├── specs/
├── prompt-packs/
├── hotfixes/
├── audits/
├── loop/          # implement --loop: ledgers and config.md
├── briefings/     # one briefing per round
├── progress/      # executor and fix rounds' progress files
└── reviews/       # review packages and the PR body (working copies, not versioned)
```

In your own repository, or one whose team uses Vibeflow, the knowledge base
goes to git and the papers of each feature stay out: every `analyze` run writes
a missing `.vibeflow/.gitignore`, which versions `index.md`, `conventions.md`,
`decisions.md`, `rules.md`, `patterns/`, `hotfixes/`, `loop/config.md` and
`install.json` and leaves out PRDs, specs, prompt packs, audits, ledgers,
briefings, progress files and `reviews/` (the review packages, rewritten on every
audit, and the PR body). It is not written when a paper of a feature is already versioned or a
rule such as `.vibeflow/*` already keeps the base out, and the close of
`analyze` says which. In a repository whose team has not adopted Vibeflow,
keep the whole folder out with a `.vibeflow/` line in `.git/info/exclude`.

`rules.md` is the rule book: an optional file with the rules the product
promises, on only with the line `<!-- vibeflow:rules -->` in it. The loop kit has
its format (`rule-book.md`) and a script that finds the rules a change reaches and
checks the file against the code (`rule-book.mjs`). `gen-spec` asks you to approve
what a feature changes in it, in one list before the spec is saved, and `implement`
writes what was approved and proven when the work ends. From then on every change
keeps the rules it reaches: `implement` and `hotfix` look for them before and after
the code, `quick` and `prompt-pack` carry them in the pack, and `audit` says of each
one whether it was kept or broken. A broken one is no PASS, and only you change a
promise. In a project that already exists, `analyze --rules <area>` writes what one
area does today as rules that stop nothing until you promise them, and brings you
what only you can decide; with no area it lists them with their size and maps nothing.

The knowledge base is what `analyze` writes (`index.md`, `conventions.md`,
`decisions.md`, `patterns/`), signed by `.vibeflow/index.md`. When
`.vibeflow/` stays out of git, a new `git worktree` starts without it while
the main checkout keeps it. In that worktree, `gen-spec`, `implement`,
`quick`, `prompt-pack` and `audit` stop before writing anything: the reply
opens with `Knowledge base missing in this worktree: <main>/.vibeflow/index.md exists in the main checkout.`
and gives the command that copies the base, run from the worktree's root:

```text
mkdir -p .vibeflow && cp -RL '<main>/.vibeflow/index.md' '<main>/.vibeflow/conventions.md' '<main>/.vibeflow/decisions.md' '<main>/.vibeflow/patterns' .vibeflow/
```

It lists only what the main checkout has, last a rule book that is on (`rules.md`)
and that git does not carry, when the worktree has none, and `cp -RL` writes over a
`conventions.md` or `decisions.md` already in the worktree. A workflow goes on
without the base only when you say so in the conversation; `implement --loop`
does not, even then: the `[stop] knowledge base:` line of `preflight.mjs`
stops it before any dispatch, and `--no-loop` runs without the base. With no
base here or in the main checkout, the workflows go on with a warning, as
before. The audit report, right after its `Base:` line, and the pull request
body carry a `Knowledge base:` line that says which, and the review package
and the perimeter check leave a copied, untracked base out with a
`Knowledge base left out:` line.

The knowledge is adaptive: it is grounded in code that actually exists in the
project, and it compounds as specs, decisions, fixes, and audits are added.

## Package structure

```text
plugins/vibeflow/
├── .claude-plugin/plugin.json
├── .codex-plugin/plugin.json
├── plugin.json              # Hermes Agent manifest (Agent Plugins v1)
├── skills/
│   ├── <workflow>/SKILL.md
│   └── implement/loop/      # the loop kit: README.md, manifest.json, scripts/, roles/, knowledge-base.md, audit/, analyze/, teach/
└── agents/
    ├── architect.md
    ├── executor.md
    └── auditor.md
```

The ten skills are the shared source of truth. The Claude manifest exposes the
Claude-specific architect sub-agent with project-scoped persistent memory, and
the executor and auditor agents whose bodies are byte-identical to
`skills/implement/loop/roles/`;
Codex exposes only the shared skills and uses `.vibeflow/` as durable project
context through its native task/agent model. Hermes, reading `plugin.json`,
exposes only the shared skills as well: it ignores `agents/` and accepts
`allowed-tools` in a skill's frontmatter without applying it. OpenCode gets the
skills from the installer, not from a manifest, and its own three agents, which
restrict by denial: an allow-list restricts nothing on that host, so each
agent opens by denying everything and then names what its role uses.

## Philosophy

- **No DoD, no work.** Every planned task needs binary pass/fail checks.
- **Patterns first.** Specs and implementations follow evidence from the repo.
- **Directional, not prescriptive.** Context and constraints beat scripted code.
- **Minimum viable change.** Close the DoD and stop outside the agreed scope.
- **Anti-scope is a guardrail.** What will not change is part of the contract.
- **Knowledge compounds.** Each cycle leaves the project easier to understand.

## Distribution

The source of truth is this directory in
[`pe-menezes/vibeflow`](https://github.com/pe-menezes/vibeflow). The repository
root carries separate Claude and Codex marketplace catalogs that both resolve
to this package, Hermes installs it from the package's path in the
repository, and the `setup-vibeflow` installer copies its skills and loop kit
into a project for OpenCode. GitHub Actions publishes a Claude-only
compatibility view to
[`pe-menezes/vibeflow-claude`](https://github.com/pe-menezes/vibeflow-claude),
only after the checks a pull request runs pass on the same commit.

## Documentation

- [vibeflow.run](https://vibeflow.run) — command reference and examples
- [MANUAL.md](https://github.com/pe-menezes/vibeflow/blob/main/MANUAL.md) — complete guide in Portuguese
- [CHANGELOG.md](https://github.com/pe-menezes/vibeflow/blob/main/CHANGELOG.md) — version history

## License

MIT
