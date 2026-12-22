# The architect's persistent memory

Read by the analyze workflow in Phase 5, when the host exposes an architect
persistent-memory directory.

Run this phase only when the host exposes an architect persistent-memory
directory, as Claude Code does for the architect sub-agent. Create or update
`MEMORY.md` inside that exact host-provided directory. Never create it at the
project root or guess a memory path. On Codex or any host that does not expose
an architect memory directory, skip this phase.

When the file is available, save this compact index to it:

```
# Vibeflow Index
> Project: <name> | Stack: <stack> | Analyzed: <date>

## .vibeflow/ docs available
- index.md — project overview and structure
- conventions.md — coding conventions
- patterns/<name>.md — <1-line desc>
- patterns/<name>.md — <1-line desc>
- ... (list all)
- decisions.md — architectural decision log

## Quick Reference
<top 5 most important conventions/rules to remember>

## Instructions
Before generating ANY spec, prompt pack, or audit:
1. Read .vibeflow/index.md for project context
2. Read .vibeflow/conventions.md for coding standards
3. Read the relevant pattern docs from .vibeflow/patterns/
4. Embed applicable patterns in your output

When you learn something new about this project, update:
- .vibeflow/decisions.md for architectural decisions
- .vibeflow/conventions.md if new conventions are discovered
- .vibeflow/patterns/*.md if patterns evolve
- This MEMORY.md index if new docs are added
```
