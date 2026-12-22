# Scoped analysis mode (`--scope <path>`)

Read by the analyze workflow with `--scope <path>`, once Phase 0 found
`.vibeflow/index.md`. The phases and sections named here are the analyze
workflow's.

A deep dive into one module or directory, complementing the general analysis.
Requires an existing `.vibeflow/index.md`.

## Step 1: Inherit global context

Read from the existing `.vibeflow/`: `index.md` for stack, domain type,
structural units, and budget; `conventions.md` for the global conventions; the
list of pattern docs in `patterns/`. Don't re-detect any of it.

## Step 2: Scoped discovery

Focus exclusively on `<path>`: internal structure, what it imports from other
modules, its own external dependencies, entry points and public APIs, and any
module-specific docs or config.

## Step 3: Dense sampling

Sample densely — the goal is depth, not coverage. A module with ≤30 source files
gets read in full; above that, sample ≥80%, prioritizing entry points, largest
files, most imported files, and files the rules mention. Apply the domain's
mandatory pattern priorities inherited in Step 1, and document the same
convention aspects as Phase 2.

## Step 4: Pattern enrichment

**A matching global pattern doc exists** (say `patterns/screen-composition.md`):
add this module's examples inside the `<!-- vibeflow:auto:start/end -->`
markers, preserving everything outside them (frontmatter included); add the
module as a location under `## Where`; add 1–2 examples under `## Examples from
this codebase`; and add the module's path to the frontmatter's `modules` field
if it isn't there, leaving `tags` and `applies_to` as they are. Only a doc at
the root of `patterns/` counts as a match: what sits under `patterns/satellite-*/`
or `patterns/external-*/` stays as it is.

**The pattern is specific to this module** — create a new doc in `patterns/`
with the standard structure, frontmatter, and markers, named descriptively and
prefixed with the module name when it's genuinely module-specific
(`payments-reconciliation.md`).

**For conventions.md** — conventions that extend or specialize the global ones
go inside the markers with attribution "(via --scope `<path>`)"; divergences are
flagged as "Module `<path>` diverges: <description>".

## Step 4.5: Review and enrich (interactive only)

With `--interactive`, present only the patterns found or enriched in this scoped
run, following Phase 3.5's format, questions, and incorporation rules.

## Step 5: Update index

Add or update a `## Scoped Analyses` section in `index.md`:

```markdown
## Scoped Analyses
- `<path>` — analyzed on <date>, N files sampled, M patterns enriched/created
```

Then regenerate the `## Pattern Registry` block from the frontmatters of the
`patterns/*.md` at the root and `patterns/satellite-*/*.md`, update
`## Pattern Docs Available` if new docs were created, and close with the disk
check against the index (its section follows Phase 5).

## Report

Module analyzed and how many of its source files you sampled; which pattern docs
were enriched and which were created; module-specific conventions; divergences
from the global ones; the result of the disk check. Then suggest: "Run the gen-spec workflow or the prompt-pack workflow — the
enriched patterns from `<path>` are now available."
