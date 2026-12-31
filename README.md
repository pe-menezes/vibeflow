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
  You say how the product has to behave. The agent builds all of it and checks it once, by using it.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#your-first-feature">Your first feature</a> ·
  <a href="docs/example/">With and without it</a> ·
  <a href="https://vibeflow.run">Website</a>
</p>

<p align="center">
  <a href="https://github.com/pe-menezes/vibeflow/actions/workflows/validate-distributions.yml"><img src="https://img.shields.io/github/actions/workflow/status/pe-menezes/vibeflow/validate-distributions.yml?branch=main&amp;label=tests" alt="Tests on main"></a>
  <a href="https://github.com/pe-menezes/vibeflow/releases/latest"><img src="https://img.shields.io/github/v/release/pe-menezes/vibeflow?label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
</p>

An AI agent builds what it understood. When it misunderstood, you find out after the code is written. With Vibeflow, the agent first asks what is missing and shows you, in short sentences, how the thing will behave. It builds after your ok, uses what it built, and has a second agent read the change before calling it done.

Vibeflow is open source, under the MIT license. It is ten commands, each one a short text that your agent reads. They add up to about 2,900 words, and you can [read them all](plugins/vibeflow/skills/) in fifteen minutes. There is no service, no account and no telemetry. It runs inside Claude Code, Codex, Cursor, GitHub Copilot, OpenCode and Hermes Agent.

## Install

| Agent | Command |
|---|---|
| **Claude Code** | `claude plugin install vibeflow --marketplace pe-menezes/vibeflow` |
| **Codex** | `codex plugin marketplace add pe-menezes/vibeflow`<br>`codex plugin add vibeflow@vibeflow-marketplace` |
| **Cursor** | `npx setup-vibeflow@latest --cursor` |
| **GitHub Copilot** | `npx setup-vibeflow@latest --copilot` |
| **OpenCode** | `npx setup-vibeflow@latest --opencode` |
| **Hermes Agent** | `hermes plugins install pe-menezes/vibeflow/plugins/vibeflow`<br>`hermes plugins enable vibeflow` |

Run the `npx` ones at the root of your project, with Node.js 18 or newer. They write the ten commands there, add a block to your `AGENTS.md` and another to `.gitignore`, and [touch nothing outside the project](docs/install.md#what-the-installer-does). After installing, open a new session.

Claude Desktop, updating and removing are in [docs/install.md](docs/install.md). If you come from 1.x, read [what changes for you](docs/install.md#coming-from-1x).

## Your first feature

Once, if the project already has code:

```
/vibeflow:analyze
```

It writes one page about how to change that code the way it is already done there. Then, for each thing you want:

```
/vibeflow:implement due dates on tasks
```

It goes from the request to the finished work. That is how Claude Code spells them. In Cursor, Copilot and OpenCode it is `/vibeflow-implement`. In Codex and Hermes, ask in plain words: "use Vibeflow to implement due dates on tasks".

## The bug is in what you didn't say

We gave the same request to Claude Code twice, once alone and once with Vibeflow. The project was [Healthchecks](https://github.com/healthchecks/healthchecks), an open source service that sends an alert when a scheduled job does not run. The request, shortened:

> Once a month, on a Saturday night, Marek shuts down the stock server to update it, from ten to two in the morning. [...] I wanted to set it beforehand [...] and in that time nobody gets anything.

**Alone, the agent built it without a question.** It works, and the tests pass. But a job that does not come back after the maintenance shows as healthy, and the alert waits for its next run. For a weekly job, that is a week.

**With Vibeflow, the agent first showed how it would work and asked one thing:** when should you hear that a job did not come back? The answer was not in the request:

> [...] at two o'clock sharp, without waiting for the grace time. There are jobs that only run once a week [...]

Reading the plan, she also remembered that the hours of maintenance cannot lower the uptime number that she takes to the board, and that a job added on Friday has to be in on Saturday by itself. All of it was built that way.

[Both conversations](docs/example/) are there to read, with what each one cost. It is one run of each, and a second model plays the person who asks.

For a small change, the plan is three lines. It waits for your ok all the same. To check a screen, the agent needs a browser within reach.

## Commands

| Command | Use it when |
|---|---|
| `implement` | you want something done, from the request to the finished work |
| `analyze` | it is the first time in a project that already has code, or a lot of it moved |
| `quick` | the change is small: three lines of agreement, then it is done |
| `hotfix` | something is broken and someone saw it |
| `discover` | you want to think the idea through, and nothing else yet |
| `gen-spec` | you want the spec, and nothing built yet |
| `audit` | you want to know if finished work can go live. It fixes what would hurt someone, unless you ask only for an opinion |
| `prompt-pack` | another agent or another tool will build it |
| `teach` | you want the project to remember something |
| `stats` | you want to know what the audits have been finding |

There are no options to learn. Say what you want in your own words, in your own language.

## What it keeps in your project

```
.vibeflow/
├── index.md        how to change this code the way it is done here
├── rules.md        what the product promises, in your words
├── prds/           ideas thought through
├── specs/          what was agreed, one file for each delivery
├── audits/         what each audit answered, fixed and left open
└── prompt-packs/   work written for another agent
```

`rules.md` is the part that lasts. When you decide something that every future change has to respect, it goes there in one sentence, with the date and the reason. For example:

> - Pausing a job never hides that it was already broken: the screen still says since when. (2026-11-14: they paused one to stop the noise, and the backup was stopped for a week without anyone seeing it.)

From then on, when a request goes against a rule, the agent has to stop before the code, quote the rule and ask, as [it did here](docs/example/rule.md). Only you can change it. No program enforces this: like the rest of Vibeflow, it is text that the agent follows.

## Evaluation

Before the release we built three features in two existing codebases, a private web application and [Healthchecks](https://github.com/healthchecks/healthchecks), once with Vibeflow and once with the agent alone. The request and the model (Claude Opus 5.6, in Claude Code) were the same. Reviewers that did not know which was which, also models, used each result and read its code.

With Vibeflow, the work scored 46 of 48 on the acceptance checks, against 42.5 for the agent alone, and its code was rated higher. It took about a sixth longer and cost about a quarter more. That leaves out `analyze`, which runs once per project and cost $2.61 to $3.80.

This is our own test, with one run of each. One of the requests is in [docs/example/](docs/example/). The other two and the checks are not published, so nobody else can repeat it yet, and the other five programs were not measured. Read it as a direction, not a proof, and try it on your own code. The [changelog](CHANGELOG.md) has the numbers and the limits.

## When to skip it

If you can describe the change in two sentences, ask your agent directly or use `quick`. Vibeflow takes longer and costs more than the agent alone. It is for work where building the wrong thing is expensive.

## Documentation

- [vibeflow.run](https://vibeflow.run): the commands and examples, in English and Portuguese
- [docs/install.md](docs/install.md): installing, updating and removing, for each agent
- [docs/example/](docs/example/): the same request, with and without Vibeflow
- [MANUAL.md](MANUAL.md): how to use it well, in Portuguese
- [CHANGELOG.md](CHANGELOG.md): what changed in each version

## Contributing

Bug reports, questions and ideas are welcome in the [issues](https://github.com/pe-menezes/vibeflow/issues). [CONTRIBUTING.md](CONTRIBUTING.md) says how to send a change. For a vulnerability, follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
