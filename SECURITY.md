# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Vibeflow, please report it responsibly.

**Do not open a public issue.**

Instead, use GitHub's [private report](https://github.com/pe-menezes/vibeflow/security/advisories/new), which only the maintainers can read, with:
- A description of the vulnerability
- Steps to reproduce
- Potential impact

We will acknowledge your report within 48 hours and work on a fix.

## Scope

Vibeflow has no server. Everything runs where your agent runs, usually your own machine. Two parts matter for security:

- **The installer (`setup-vibeflow`)** downloads files from the latest release on GitHub and writes them into your project.
- **The ten commands** are text that an agent reads. The text runs nothing by itself, but it leads the agent to run commands, such as git and your project's tests, with the permissions you gave it.

## Supported Versions

We only support the latest version. Please ensure you're using the most recent release before reporting.
