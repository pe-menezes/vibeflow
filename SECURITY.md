# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Vibeflow, please report it responsibly.

**Do not open a public issue.**

Instead, email **pedromenezesrs@gmail.com** with:
- A description of the vulnerability
- Steps to reproduce
- Potential impact

We will acknowledge your report within 48 hours and work on a fix.

## Scope

Vibeflow has no server: everything runs where the user's agent runs, usually the user's machine. The main security-relevant areas are:

- **CLI (`setup-vibeflow`)**: downloads files from GitHub and writes them into the project.
- **Prompts / Commands**: Markdown files an AI agent reads. Nothing executes them, but they tell the agent to run commands, such as git, the project's test suite and the scripts of the loop kit.
- **The loop kit's scripts**: Node.js scripts under `plugins/vibeflow/skills/implement/loop/scripts/`, run locally by the agent. They read the repository, write the loop's own files (such as the ledger and the review package), and some call `git`; `preflight.mjs` and `watch-pr.mjs` also call `gh`.

## Supported Versions

We only support the latest version. Please ensure you're using the most recent release before reporting.
