<p align="center">
  <a href="https://vibeflow.run">
    <picture>
      <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/assets/logo-dark-still.svg">
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/logo-light-still.svg">
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
      <img src="docs/assets/logo-light.svg" width="838" alt="Vibeflow">
    </picture>
  </a>
</p>

<p align="center">
  <strong>Spec-driven development for AI agents</strong><br>
  You write the spec, the agent builds inside it, and an audit checks the result.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#your-first-feature">Your first feature</a> ·
  <a href="docs/example/">A real run</a> ·
  <a href="https://vibeflow.run">Website</a>
</p>

<p align="center">
  <a href="https://github.com/pe-menezes/vibeflow/actions/workflows/validate-distributions.yml"><img src="https://img.shields.io/github/actions/workflow/status/pe-menezes/vibeflow/validate-distributions.yml?branch=main&amp;label=tests" alt="Tests on main"></a>
  <a href="https://github.com/pe-menezes/vibeflow/releases/latest"><img src="https://img.shields.io/github/v/release/pe-menezes/vibeflow?label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
</p>

AI agents write code fast. Without a spec, they write the **wrong** code fast, and then they grade their own work. Vibeflow gives the agent you already use three things: a spec you read before any code exists, limits while it writes, and an audit that checks the result against that spec.

It is a set of prompts and a few Node.js scripts. There is no service and no account. It runs inside Claude Code, Codex, Cursor, GitHub Copilot, OpenCode and Hermes Agent.

**What the audit caught in [a real run](docs/example/).** The task was a due date. The code was right, its 14 tests passed, and the verdict was still PARTIAL: take one letter out of the date check and every test still passes in São Paulo, while in Tokyo valid dates are refused. The report wrote the missing test, and with its gaps closed the second audit gave PASS.

## Install

| Agent | Command |
|---|---|
| **Claude Code** | `claude plugin install vibeflow --marketplace pe-menezes/vibeflow` |
| **Codex** | `codex plugin marketplace add pe-menezes/vibeflow`<br>`codex plugin add vibeflow@vibeflow-marketplace` |
| **Cursor** | `npx setup-vibeflow@latest --cursor` |
| **GitHub Copilot** | `npx setup-vibeflow@latest --copilot` |
| **OpenCode** | `npx setup-vibeflow@latest --opencode` |
| **Hermes Agent** | `hermes plugins install pe-menezes/vibeflow/plugins/vibeflow`<br>`hermes plugins enable vibeflow` |

Claude Desktop, older Claude Code, the Hermes scan, updates and removal are in [docs/install.md](docs/install.md), with [what the `npx` installer writes](docs/install.md#what-the-installer-does) into a project.

## Your first feature

```
/vibeflow:analyze                              # reads the codebase, once per project
/vibeflow:gen-spec "due dates on tasks"        # writes the spec: what done means, what stays out
/vibeflow:implement .vibeflow/specs/<name>.md  # writes code and tests within the spec's limits
/vibeflow:audit .vibeflow/specs/<name>.md      # checks the diff: PASS, PARTIAL or FAIL
```

That is Claude Code's spelling. Cursor, Copilot and OpenCode use `/vibeflow-analyze`; in Codex and Hermes, ask in plain words: "analyze this project with Vibeflow".

Read the spec before you run `implement`. It is the cheapest place to catch a wrong assumption. Run `audit` in a new session, one that did not write the code. The report's `Independence` line records it.

On PARTIAL or FAIL, the report ends with a prompt pack that covers only the gaps: have your agent apply it once, each fix with one test that fails without it. With the suite green, you are done. Run `audit` again only when the fix touched money, permissions, sending, deletion or another person's data.

## What you get

The spec and the first audit of one real run, cut to fit. The words are the run's; the highlight is ours. The whole run, from the request to the second audit, is in [docs/example/](docs/example/).

<p align="center">
  <a href="docs/example/">
    <picture>
      <source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="docs/assets/example-dark-narrow.png">
      <source media="(max-width: 600px)" srcset="docs/assets/example-light-narrow.png">
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/example-dark.png">
      <img src="docs/assets/example-light.png" width="838" alt="Two documents side by side. The spec, written before any code, says which dates are accepted, which are refused and what stays out. The audit, written after the code, reports 14 tests passing and the verdict PARTIAL, because no test sets a time zone.">
    </picture>
  </a>
</p>

<details>
<summary>Read more of both as text</summary>

From the spec, with `...` where lines are left out:

```
## Objective

A task can be created with an optional due date, a calendar day such as `2026-03-10`, and a day that does not exist is refused with nothing saved.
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

From the first audit:

```
**Verdict: PARTIAL**
Rows applied: an open `defect` or `risk-gap` (F1, F2)

The code is correct in every scenario tried. Two guards in the date check have no test that would fail if they were removed.
...
- [F2] risk-gap · proof · confidence high — no test sets a time zone, so the UTC guard is only proven on machines east of UTC. Without the `Z`, the suite still passes in UTC and on this machine (UTC-3), and fails in Asia/Tokyo, where valid days would be refused — evidence: src/validate.js:36 — probe: report only
```

</details>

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

## Going further

**Rules.** A spec can carry `Rules:`, promises the code keeps in every case. `implement` proves them with oracle tests, which check the code's results against a simple model of the answer, or, when the project has no property-testing library, with example tests that cite the rule's id. Inside the loop, or run by hand with `--probes`, `audit` also runs a mutation check: small wrong changes to that code, each one a test must catch. [More on rules](https://vibeflow.run/en/oracle-rules).

**The rule book.** What the product promises lives in one file, `.vibeflow/rules.md`. You approve each rule once, before the code, and from then on a change that breaks one is named before it goes in, whatever command made it. In a project that already exists, `analyze --rules` maps one area at a time and brings you only what you have to decide. It is off until the file is there. [More on the rule book](plugins/vibeflow/README.md#project-knowledge).

**The execution loop.** `implement --loop` splits the work between sessions that cannot grade themselves: one orchestrates, a fresh one writes each part, another audits it, and one round of fixes closes what it left open, a second only with your OK. It ends in a pull request carrying the evidence (off GitHub, a pushed branch and a body file) and never merges or deploys. It is off by default. [More on the loop](docs/loop.md).

**What goes into git.** If the repository is yours, or your team uses Vibeflow, `git add .vibeflow` commits the knowledge base and leaves each feature's specs and audits out; install Cursor, Copilot or OpenCode with `--team`. If your team has not adopted it, `echo '.vibeflow/' >> .git/info/exclude` keeps the whole folder out and changes no shared file. [More on git](docs/install.md#what-goes-into-git).

## How it is tested

Every pull request runs more than 2,400 tests, with no dependencies, over the scripts, the installer, the site and the rules each prompt has to keep. A test marked `todo` describes a known gap.

The prompts are measured with real models too, on projects with planted defects. On 15 planted cases, v1.25.0's `audit` gave the expected verdict in 21 of 21 runs with Claude Opus 5.6 and in 20 of 21 with Claude Haiku 5.5. The [changelog](CHANGELOG.md) has the other measurements, and says when a version was not measured.

Vibeflow runs on macOS and Linux with Node.js 18 or newer; Windows has not been measured. The prompts are written for current frontier models ([style guide](proposals/unhobbling-style.md)), and a command that misbehaves on an older one is worth an issue.

## Documentation

- [vibeflow.run](https://vibeflow.run): command reference and examples, in English and Portuguese
- [docs/install.md](docs/install.md): installing, updating and removing, per agent
- [docs/loop.md](docs/loop.md): the execution loop
- [docs/example/](docs/example/): one run, from the request to the second audit
- [MANUAL.md](MANUAL.md): the whole method, in Portuguese
- [CHANGELOG.md](CHANGELOG.md): what changed in each version

## Contributing

Bug reports, questions and ideas are welcome in the [issues](https://github.com/pe-menezes/vibeflow/issues). [CONTRIBUTING.md](CONTRIBUTING.md) has the project map, how to run the tests and how a change reaches the six agents. For a vulnerability, follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
