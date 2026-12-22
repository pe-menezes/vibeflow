---
name: teach
description: >
  Updates the project knowledge base (.vibeflow/) with corrections, new conventions,
  architectural decisions, or new patterns based on natural language feedback. Also
  imports patterns from external repos through the --from option. Edits are placed outside
  auto-generated markers to survive incremental analyze runs. Use to keep .vibeflow/
  accurate as the project evolves.
allowed-tools: Read, Grep, Glob, Bash, Edit, Write
---

## Description and examples

**What it does:** Updates `.vibeflow/` from natural language: corrects a pattern doc, adds a convention, records a decision, or documents a new pattern. Also imports patterns and conventions from an external reference repo via `--from`. Prefer corrections outside the auto-generated markers so they survive the next analyze.

**Examples:**
- `teach sempre usar camelCase para variáveis de estado` — Adds or updates a convention.
- `teach o padrão de API mudou, agora validamos com zod` — Updates the relevant pattern or conventions.
- `teach decidimos usar Redis para cache, não in-memory` — Logs the decision (e.g. in decisions.md or conventions).
- `teach --from https://github.com/org/platform-patterns` — Imports patterns from an external repo.
- `teach --from ./my-patterns --name platform` — Imports from a local path with a custom alias.

---

## Language

Detect the language of the user's current request or conversation.
Write ALL output in that same language.
Technical terms in English are acceptable regardless of the detected language.

Process the user's current feedback and update project knowledge.

## The one rule that governs every edit

When editing an existing generated region, everything you write goes
**outside** the `<!-- vibeflow:auto:start/end -->` markers — that is what makes
a correction survive the next incremental analyze. Read the target file before
editing it, and never rewrite what is inside the markers; analyze owns that
region. One explicit exception: a new pattern doc created in category (d) is
born with its own markers and its initial content inside them, so analyze owns
that region from the start.

## Before starting

`.vibeflow/` has to exist: read `.vibeflow/index.md` directly by path for
orientation. If it isn't there, stop with "`.vibeflow/` does not exist. Run
`analyze` first to create the knowledge base." — don't create it by hand.

Then branch on the input: `--from` in the user's current request goes to **Import from external
repo**; anything else goes to **Classify the feedback**.

---

## Import from external repo

The loop kit lives at `${CLAUDE_SKILL_DIR}/../implement/loop/` (in OpenCode,
Codex and Hermes, the same path relative to the directory of this SKILL.md).
When the folder is missing, the kit is not installed: updating the Vibeflow
plugin installs it, and where this SKILL.md sits in `.opencode/skills/`,
`npx setup-vibeflow@latest --opencode --force` (setup-vibeflow 0.18.0 or
newer) installs it. In Claude Code, a path that still shows
`${CLAUDE_SKILL_DIR}` means a version older than 2.1.69, and the install hint
is to update Claude Code, not the plugin.

With `--from`, read `${CLAUDE_SKILL_DIR}/../implement/loop/teach/import.md`
whole and follow it: it imports a reference repo's patterns, conventions and
team workflows as documents under `.vibeflow/patterns/external-<repo-name>/`. The import never deletes a local
pattern and never writes to `.vibeflow/conventions.md`; the only write it can
make there is removing the `## External Conventions: <repo-name>` section an
earlier import left, when the person approves it.

Without the file, the loop kit is not installed: say so with the install hint
and stop, writing nothing.

---

## Classify the feedback

Read the user's current request and place it in one of four categories. Ambiguous feedback is
worth one clarifying question before you edit anything.

### (a) An existing pattern doc is wrong or outdated

Identify the affected `patterns/*.md`, read it, and apply the correction in a
`## Manual Corrections` section at the end — created if absent, appended to if
present.

### (b) A new convention

Add it to `conventions.md` in a `## Team Conventions` section at the end —
created if absent, appended to if present.

### (c) An architectural decision

Add an entry at the top of `decisions.md` (newest first):

```
### <date> — <title>
**Decision:** <what was decided>
**Context:** <why>
**Discarded alternatives:** <what was not chosen and why>
```

### (d) A pattern with no doc yet

Check for a name collision first. One in `patterns/` (local) → ask whether to
update the existing doc or create a separate one; updating makes it category (a).
An imported document in `patterns/external-*/` on the same subject is not a
collision: create the local pattern as the example, and tell the person both
will be used, the imported one as the rule and the local one as the example of
how the code does it today.

With no collision, create `.vibeflow/patterns/<name>.md`:

```
# Pattern: <Name>

<!-- vibeflow:auto:start -->
## What
<from user feedback>

## Where
<inferred from feedback, or "To be confirmed by analyze">

## The Pattern
<from user feedback — real code if provided, otherwise description>

## Rules
<from user feedback>
<!-- vibeflow:auto:end -->

## Anti-patterns
<from user feedback if mentioned, otherwise empty>
```

Then add it to "Pattern Docs Available" in `.vibeflow/index.md`, and to the
architect's MEMORY.md if that exists.

## After updating

Report which category you identified, which files changed, and a brief summary
of what was added. Then suggest: "Run `analyze` at the next opportunity
to sync auto-generated sections with your corrections."

---

## Maintenance

If this command is modified, update `MANUAL.md` to reflect the changes.
