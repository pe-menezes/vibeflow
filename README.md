# Vibeflow

[![npm version](https://img.shields.io/npm/v/setup-vibeflow)](https://www.npmjs.com/package/setup-vibeflow)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Website](https://img.shields.io/badge/vibeflow.run-docs%20%26%20examples-8A2BE2)](https://vibeflow.run)

### Stop vibe-coding blind. Spec it, then ship it.

AI agents write code fast. Without a spec, they write the **wrong** code fast, and then they grade their own work. Vibeflow gives the agent you already use three things: a spec you read before any code exists, limits while it writes, and an audit that checks the result against that spec.

It is a set of prompts and a few Node.js scripts. There is no service and no account. It runs inside Claude Code, Codex, Cursor, GitHub Copilot, OpenCode and Hermes Agent.

## Install

| Agent | Command |
|---|---|
| **Claude Code** | `claude plugin install vibeflow --marketplace pe-menezes/vibeflow` |
| **Codex** | `codex plugin marketplace add pe-menezes/vibeflow`<br>`codex plugin add vibeflow@vibeflow-marketplace` |
| **Cursor** | `npx setup-vibeflow@latest --cursor` |
| **GitHub Copilot** | `npx setup-vibeflow@latest --copilot` |
| **OpenCode** | `npx setup-vibeflow@latest --opencode` |
| **Hermes Agent** | `hermes plugins install pe-menezes/vibeflow/plugins/vibeflow`<br>`hermes plugins enable vibeflow` |

Claude Desktop, older Claude Code, the Hermes scan, updates and removal: [docs/install.md](docs/install.md).

`npx setup-vibeflow` downloads every file from the latest release, all of it before the first write, so a failed download leaves the project as it was, and records the version in `.vibeflow/install.json`. Rerun without `--force`, it says what is installed; [what the installer does](docs/install.md#what-the-installer-does).

## Your first feature

```
/vibeflow:analyze                             reads the codebase into .vibeflow/, once per project
/vibeflow:gen-spec "due dates on tasks"       writes the spec: what done means, what stays out
/vibeflow:implement .vibeflow/specs/<name>.md writes the code and tests within the spec's limits
/vibeflow:audit .vibeflow/specs/<name>.md     checks the diff against the spec: PASS, PARTIAL or FAIL
```

That is Claude Code's spelling. Cursor, Copilot and OpenCode use `/vibeflow-analyze`; in Codex and Hermes, ask in plain words: "analyze this project with Vibeflow".

Read the spec before you run `implement`. It is the cheapest place to catch a wrong assumption.

On PARTIAL or FAIL, the audit report ends with an incremental prompt pack that covers only the gaps: have your agent apply it, then run `audit` again.

A spec can carry `Rules:`, promises the code keeps in every case. `implement` proves them with oracle tests, which check the code's results against a simple model of the answer, or, when the project has no property-testing library, with example tests that cite the rule's id. Inside the loop, or run by hand with `--probes`, `audit` also runs a mutation check: small wrong changes to that code, each one a test must catch. [More on rules](https://vibeflow.run/en/oracle-rules).

## What you get

One real run, kept whole in [docs/example/](docs/example/). The request: tasks get an optional due date, and a day that does not exist, such as 2026-02-30, is refused. Part of the spec that `gen-spec` wrote, with `...` where lines are left out:

```
## Objective

A task can be created with an optional due date, a calendar day such as `2026-03-10`, and a day that does not exist is refused with nothing saved.
...
1. `createTask` accepts an existing day and refuses anything else — new tests in `test/createTask.test.js` pass.
   Scenarios:
   WHEN `dueDate` is `'2026-03-10'` THE SYSTEM SHALL return `ok` with `data.dueDate` equal to `'2026-03-10'`
   WHEN `dueDate` is `'2026-02-30'` THE SYSTEM SHALL return `INVALID_INPUT`
...
2. A refused due date saves nothing — a new test in `test/createTask.test.js` passes, comparing `listTasks()` before and after the call.
   Rules:
   - R2 For every `createTask` call refused because of its `dueDate`, the stored tasks are the same before and after the call, whether the store was empty or already held tasks.
     Source: the request, "nothing is saved in that case"
     Limits: covers `createTask` only; says nothing about calls refused for another reason
...
## Anti-scope

- Setting, changing or clearing the due date in `updateTask`. This is the natural next spec: it takes two more changes (service and tests) that do not fit this budget, and the request does not say how a date would be cleared.
- Filtering or sorting by due date in `listTasks`; overdue status, reminders and recurrence.
```

Part of the first audit, which found the code right and two guards without a test:

```
**Verdict: PARTIAL**
Rows applied: an open `defect` or `risk-gap` (F1, F2)
...
- [F2] risk-gap · proof · confidence high — no test sets a time zone, so the UTC guard is only proven on machines east of UTC. Without the `Z`, the suite still passes in UTC and on this machine (UTC-3), and fails in Asia/Tokyo, where valid days would be refused — evidence: src/validate.js:36 — probe: report only
```

A session applied the report's prompt pack to the tests, and the second audit gave PASS.

## Commands

| Command | Use it when |
|---|---|
| `analyze` | first run in a project, or after a big change |
| `discover` | the idea is vague: it asks, cuts scope, writes a PRD |
| `gen-spec` | you know what you want |
| `implement` | the spec is approved |
| `audit` | the code is written |
| `hotfix` | something is broken and you can reproduce it |
| `quick` | the change fits in four files |
| `prompt-pack` | another agent or session will write the code |
| `teach` | the knowledge base is wrong or incomplete |
| `stats` | you want the trends of past audits |

Flags and details: [command reference](https://vibeflow.run/en/commands).

## When to skip it

A change you can describe in two sentences needs no spec: ask your agent, or use `quick`. The pipeline costs more time and tokens than a direct request. It is for work where a wrong assumption is expensive.

## What goes into git

`analyze` writes `.vibeflow/.gitignore`, which versions the knowledge base and leaves out each feature's PRDs, specs, audits and review packages.

* **The repository is yours, or your team uses Vibeflow:** `git add .vibeflow`. Install Cursor, Copilot or OpenCode with `--team`, so the installer does not ignore the folder.
* **Your team has not adopted Vibeflow:** `echo '.vibeflow/' >> .git/info/exclude` keeps the folder out, and no shared file changes.

[More on git](docs/install.md#what-goes-into-git).

## The execution loop

`implement --loop` splits the work between sessions that cannot grade themselves: one orchestrates, a fresh one writes each part, another audits it, with up to two rounds of fixes, and a third only with your OK. It ends in a pull request carrying the evidence (off GitHub, a pushed branch and a body file) and never merges or deploys. Off by default; requirements and setup in [docs/loop.md](docs/loop.md).

## Tested on

macOS and Linux (the kit's scripts and the test suite); Windows has not been measured. Node.js 18 or newer.

The prompts are written for current frontier models ([style guide](proposals/unhobbling-style.md)). A command that misbehaves on an older model is worth an issue.

## Documentation

[vibeflow.run](https://vibeflow.run) (command reference and examples), [MANUAL.md](MANUAL.md) (in Portuguese), [docs/](docs/), [CHANGELOG.md](CHANGELOG.md), [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
