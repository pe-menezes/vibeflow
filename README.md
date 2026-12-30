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
  <a href="docs/example/">A real run</a> ·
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

## What happens next

These are words from [a real run](docs/example/) of `implement`, and `[...]` marks a cut. It took eight and a half minutes and three messages from Nina, who is played by a second model.

**You ask.**

> I share a flat with Theo and Mia. We take turns paying for things, and nobody remembers who owes what. I want a page where we write down who paid for what, and it tells us how to settle up.

**The agent asks what is missing, then shows how it will work, what stays out and what it decided for you.** It builds nothing before your ok. Two pieces of that, from two messages:

> [...] The top of the page shows the fewest payments that make everyone even. For example, if Nina pays 60 for groceries and Theo pays 30 for internet, each share is 30, so it says "Mia pays Nina 30". If nobody owes anything, it says you're all settled. [...]
>
> [...] If the payer wasn't part of the expense, there's nobody obvious to take an odd cent. It goes to the first person who shares it, in the order Nina, Theo, Mia. [...]

**You correct it while it still costs one sentence.**

> One change: whoever paid always takes the extra cent, even if the expense wasn't for them. The rest is ok, go ahead and build it.

**That goes into the spec, as a rule with an example that anyone can try.**

> 8. Cents that do not divide stay with who paid, even if the expense was not for them. *Nina pays 10 → Theo and Mia pay Nina €3.33 each.* [...]

**The agent builds all of it, uses it in a browser and hands it to a second agent, which has not seen the conversation.** The second one found this, among other things, and it was fixed:

> [...] A correction or a date left half done stayed for the next person, who could save over an old entry. The form now clears after five minutes without use. [...]

**You get it working,** with how to try it, what was decided and what was left out.

<p align="center">
  <a href="docs/example/">
    <img src="docs/example/page.png" width="640" alt="The finished page. The top says, in big letters, that Theo pays Nina €7.56 and Mia pays Nina €1.68, each with a button to mark it as paid. Below are the form to add an expense and the list of what was paid.">
  </a>
</p>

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

`rules.md` is the part that lasts. When you decide something that every future change has to respect, it goes there in one sentence, with the date and the reason. Nina's did:

> - Whoever paid always takes the extra cent, even if the expense wasn't for them. (2026-12-30; an amount that does not divide evenly has to land on someone, and the page had proposed another person when the payer was not sharing)

From then on, when a request goes against a rule, the agent has to stop before the code, quote the rule and ask. Only you can change it. No program enforces this: like the rest of Vibeflow, it is text that the agent follows.

## Evaluation

Before the release we built three features in two existing codebases, a private web application and [Healthchecks](https://github.com/healthchecks/healthchecks), once with Vibeflow and once with the agent alone. The request and the model (Claude Opus 5.6, in Claude Code) were the same. Reviewers that did not know which was which, also models, used each result and read its code.

With Vibeflow, the work scored 46 of 48 on the acceptance checks, against 42.5 for the agent alone, and its code was rated higher. It took about a sixth longer and cost about a quarter more. That leaves out `analyze`, which runs once per project and cost $2.61 to $3.80.

This is our own test, with one run of each. The requests and the checks are not published, so nobody else can repeat it yet, and the other five programs were not measured. Read it as a direction, not a proof, and try it on your own code. The [changelog](CHANGELOG.md) has the numbers and the limits.

## When to skip it

If you can describe the change in two sentences, ask your agent directly or use `quick`. Vibeflow takes longer and costs more than the agent alone. It is for work where building the wrong thing is expensive.

## Documentation

- [vibeflow.run](https://vibeflow.run): the commands and examples, in English and Portuguese
- [docs/install.md](docs/install.md): installing, updating and removing, for each agent
- [docs/example/](docs/example/): one run, from the request to the audit
- [MANUAL.md](MANUAL.md): how to use it well, in Portuguese
- [CHANGELOG.md](CHANGELOG.md): what changed in each version

## Contributing

Bug reports, questions and ideas are welcome in the [issues](https://github.com/pe-menezes/vibeflow/issues). [CONTRIBUTING.md](CONTRIBUTING.md) says how to send a change. For a vulnerability, follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
