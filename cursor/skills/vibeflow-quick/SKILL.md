---
name: vibeflow-quick
description: "Fast-tracks small tasks into a prompt pack in one command. Skips discover, generates an ephemeral spec in memory. Use for well-defined planned tasks that fit in ≤4 files — not for an observed defect with reproducible evidence (that's the vibeflow-hotfix skill)."
---

# Vibeflow: Quick

Fast-track: generate a prompt pack for small tasks in one command.
Skips discover, generates ephemeral spec, outputs ready-to-use prompt pack.

**Usage:** Provide the task description as input.

---

## Language

Detect the language of the user's input.
Write ALL output in that same language.
Technical terms in English are acceptable regardless of the detected language.

## When to use

Small planned tasks and features with clear requirements, fitting in ≤4
files, when you want a prompt pack now rather than a paper trail. Not for:

- An observed defect with reproducible evidence → use the vibeflow-hotfix skill.
- The idea is vague → use the vibeflow-discover skill first.
- You need full documentation for the team → use the full pipeline.
- The task is large or architecturally significant → use the vibeflow-gen-spec skill.

## Knowledge base

The knowledge base is what the analyze workflow writes under `.vibeflow/`:
`index.md`, `conventions.md`, `decisions.md` and `patterns/`. Its signal is
`.vibeflow/index.md`, checked by its path, because search tools respect
`.gitignore` and miss it. Before writing anything, settle its state:

- `present`: `.vibeflow/index.md` exists at the root of this checkout.
- `missing here`: it does not, and this checkout is a linked worktree whose
  main checkout, the path on the first `worktree` line of
  `git worktree list --porcelain`, has it. Stop: write nothing, use no file of
  the main checkout in its place, and start the reply with this line, nothing
  before it, in English in any output language:
  `Knowledge base missing in this worktree: <main>/.vibeflow/index.md exists in the main checkout.`
  The rest of the reply, the copy command included, is in the kit file named
  below.
- `none`: neither here nor in the main checkout.

When it is not `present`, read
`.cursor/skills/vibeflow-implement/loop/knowledge-base.md` whole before you
settle it: it holds the worktree of a submodule, a host without a shell, the
command that brings the base here and what the person's word changes. Without
that file, settle it by the lines above, and say that the loop kit is not
installed and that `npx setup-vibeflow@latest --cursor --force` (setup-vibeflow
0.17.0 or newer) installs it.

## Rule book

Whatever the state of the knowledge base, look for the line
`<!-- vibeflow:rules -->` in `.vibeflow/rules.md`, by its path and without
reading the file whole, and, in a linked worktree with no such file, in the
one of the main checkout, when git does not track it there. When it is there,
read `.cursor/skills/vibeflow-implement/loop/keep-rules.md` whole and follow
its "In quick and prompt-pack" before the pack is written: the promises the task
may reach go in it, and a task that breaks one gets no pack. Without that
page, the loop kit is not installed: say so with the install hint above, say
that the rule book was left out, and go on. Without `.vibeflow/rules.md` or
the line, nothing here changes.

## Phase 0: Check context

Knowledge base `present` → skip to Phase 2 and use it. `none` → Phase 1.

## Phase 1: Lightweight scan (only in the `none` state)

Enough to understand the project, and no more — this doesn't generate
`.vibeflow/` and writes nothing to disk:

1. The project's config files, for the stack.
2. The top 2 directory levels, for the structural units.
3. Three or four key files: the entry point, one route or handler, one
   model or type definition, one test (if present).
4. `.cursorrules`, `CLAUDE.md`, `.github/copilot-instructions.md`, or
   `.cursor/rules/`, if present, for conventions.

Findings stay in memory. At the end, suggest: "For deeper analysis, run
the vibeflow-analyze skill."

## Phase 2: Generate the ephemeral spec

From `.vibeflow/` or the Phase 1 context, build a spec **in memory only** —
never saved to a file — containing:

- **Objective** — 1 sentence. What changes for the user.
- **Definition of Done** — 3-5 binary checks (fewer than a standard spec).
- **Scope** — What's in. Keep it tight.
- **Anti-scope** — What's explicitly out. Be aggressive.
- **Budget** — ≤4 files, tighter than the standard ≤6. A task that clearly
  needs more gets a warning in the user's language: "This task may be too
  large for quick. Consider using the vibeflow-gen-spec skill."
- **Applicable Patterns** — from `.vibeflow/patterns/`, when the base is `present`.

No Technical Decisions and no Risks sections — this is the fast track. A task
that changes code covered by a spec rule preserves the rule and keeps its
proof green (the oracle test or, without a property-testing library, the
example tests that cite its id). List this as an item in Anti-scope so it
reaches the pack.

When the base is `present`, the documents the pack draws on are
`.vibeflow/conventions.md` and each pattern doc the ephemeral spec lists. Read
each of these documents whole, one file per read: open it with your
file-reading tool, without an offset or a limit, and never several files in one
shell command. When a read comes back cut (a preview, a notice that the output
was saved to a file, a line or size limit), keep reading from where it stopped
to the last line. A list of headings or a keyword search is not a read.

When the base is `present`, the reply ends with the read receipt, its labels in English
in any language; in the "After saving" report only the suggestion comes after
it:

```
Read in full: <n> of <m>
- <path> (<lines> lines)
Not read whole: none
```

One `- <path> (<lines> lines)` line per document read whole, its path relative
to the project root. When a document was not read whole, `Not read whole:`
stands alone and each such document follows on its own line, `- <path>: <why>`,
and the reply says so. The receipt is what this session actually read: a
document not read to its last line goes under `Not read whole`, and a document
read to its last line over more than one read, each read starting from where the previous read stopped, counts as read whole.

## Phase 3: Generate the prompt pack

Same structure the vibeflow-prompt-pack skill produces, from the ephemeral spec and
whatever knowledge you have. It opens with the line

> You are only seeing this prompt; there is no context outside it.

then, in order:

1. **Objective and Definition of Done** — from the ephemeral spec.
2. **Anti-scope** — what not to do.
3. **Budget** — the ≤4 files from Phase 2.
4. **Patterns to follow** — when the base is `present`, embed real code examples
   from the pattern docs and conventions.md; in the `none` state, what the Phase 1
   scan observed.
5. **Where to work** — real file paths, verified, with the relevant snippets.
6. **Directional guidance** — architectural direction, not step-by-step.
7. **How to run and test** — required. Detect the runner and include the
   command; none detected → "No test runner detected. Add manual tests to
   validate."

Save it to `.vibeflow/prompt-packs/<feature-slug>.md` (create the directory if
it doesn't exist).

## After saving, report to the user:

- Path of the generated prompt pack
- Objective and DoD in 2-3 lines
- The read receipt from Phase 2, when the base is `present`
- In the `none` state: remind them the vibeflow-analyze skill makes the next
  run richer
- Suggest: "After implementing, run the vibeflow-audit skill to verify."

