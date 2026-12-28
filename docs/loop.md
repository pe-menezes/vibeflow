# The execution loop

`implement --loop` splits the work between sessions that cannot grade
themselves: the session you call becomes the orchestrator, an executor
implements each part in a fresh session, an independent audit checks it in
another one, and one fix round closes what it left open, a second only with your
OK. The fix is audited again, once, only when it touched money, credentials or
permissions, sending something to someone, deleting or overwriting data, or
another person's data. With your OK, asked once per feature, every round is
committed on the feature branch, and the loop ends in company mode: a pull
request whose body carries the evidence (verdicts, DoD, findings, commands run),
opened after the suite runs in the CI's environment when your machine differs
from it (when that run is not possible, the PR opens anyway and says why). The
agent never merges, deploys, migrates a shared environment or reads production.

The audit leaves no test in the project: its probes are deleted when it ends,
and the report keeps, as code, the one that shows each open finding. What holds
a defect from then on is the one test its fix brings.

## The spec lock

`implement --loop` freezes the whole spec during each part with `rules-lock.mjs` (the sha256 of the spec's bytes, rules included) and checks the lock on every round: changing the spec requires a ledger line starting with `Decision:` that cites the spec's new hash, accepting only that change, followed immediately by `rules-lock.mjs record` again. Each part of a split feature locks its own spec in the same ledger, and a new part records only while every other locked spec still holds. Outside `--loop`, specs without `Rules:`, including older specs with property lines, run as before; in `--loop`, the lock freezes the spec whether or not it has `Rules:`.

## Turning it on

The loop is off by default and runs only when you turn it on:
`implement --loop` for one run, or `loop: true` in `.vibeflow/loop/config.md`
for the project (`--no-loop` turns it off for one run).

In Claude Code, the plugin brings the `vibeflow:executor` and
`vibeflow:auditor` agents that `implement --loop` dispatches. In OpenCode,
`implement --loop` runs from Build, which sends each round to the `executor`
and `auditor` subagents.

## Requirements

- The loop kit, which ships inside the `implement` skill
  (`plugins/vibeflow/skills/implement/loop/`). Claude Code, Codex and Hermes
  get it with the plugin; the Cursor, Copilot and OpenCode installers copy it
  into the project: `.cursor/skills/vibeflow-implement/loop/`,
  `.github/vibeflow/loop/` and `.opencode/skills/implement/loop/`.
- Node.js 18 or later for the kit's scripts.
- In Claude Code, version 2.1.69 or newer, the one that substitutes
  `${CLAUDE_SKILL_DIR}` in a skill's body. An `audit` run by hand needs it
  too, to build its review package: on an older version it does not find the
  kit, records `Review package: none (kit not installed)` and computes the
  diff as before, and updating Claude Code, not the plugin, fixes it. On that
  version, `audit --reaudit`, `audit --consolidate-hotfixes`, `teach --from`,
  `analyze --scope`, `analyze --satellite` and `analyze --rules` stop and say to
  update Claude Code. In
  OpenCode, Codex and Hermes the variable is never substituted, and the skills
  resolve the kit path from their own folder.
- For the pull request at the end: a remote on GitHub (or GitHub Enterprise)
  and `gh auth status` ok for its host. The `pr ending` line of
  `preflight.mjs` tells you before the first dispatch. Without it, the loop
  pushes the branch and writes the body to
  `.vibeflow/reviews/<feature>-pr-body.md`, for you to open the pull request
  or merge request by hand. On GitHub Enterprise, the watch of the checks
  takes the `origin` host in `--repo`; that host form was checked only
  against a fake `gh`, not against a real GitHub Enterprise.
- In a new `git worktree`, the knowledge base `analyze` wrote in the main
  checkout is there only when `.vibeflow/` is in git. Without it, the loop's
  `preflight.mjs` stops before any dispatch and gives the command that copies
  it.

## Platforms

Tested on macOS and Linux (the kit's scripts and the repository's test suite);
Windows has not been measured. See [`MANUAL.md`](../MANUAL.md) for the roles,
the artifacts and the ceilings, and the kit's own
[README](../plugins/vibeflow/skills/implement/loop/README.md) for each script
and its exit codes.
