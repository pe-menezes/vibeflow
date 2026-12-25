---
name: prompt-pack
description: >
  Generates a self-contained prompt pack from a spec. Embeds real code patterns
  from .vibeflow/ so any coding agent (Codex, Claude Code, Cursor, Copilot) follows the
  project's conventions without needing repo context. Use when handing off
  implementation to a separate session or agent.
allowed-tools: Read, Grep, Glob
---

## Description and examples

**What it does:** Reads a spec from `.vibeflow/specs/` (or path), builds a single prompt that includes objective, DoD, anti-scope, and real code patterns. Saves to `.vibeflow/prompt-packs/<slug>.md`. Give that file to the coding agent so it implements without needing the rest of the repo context.

**Examples:**
- `prompt-pack .vibeflow/specs/login-flow.md` — Generate prompt pack from the login-flow spec.
- `prompt-pack login-flow` — Same; agent finds the spec by name.

---

## Language

Write the whole pack — opening line, objective, DoD, anti-scope, guidance — in
the user's detected language. Code, paths, and technical names stay in English.

Generate a self-contained prompt pack for the spec in the user's current request.

## Knowledge base

The knowledge base is what the analyze workflow writes under `.vibeflow/`:
`index.md`, `conventions.md`, `decisions.md` and `patterns/`. Its signal is
`.vibeflow/index.md`, checked by its path, because search tools respect
`.gitignore` and miss it. Before step 0, and before any file is written,
settle its state:

- `present`: `.vibeflow/index.md` exists at the root of this checkout.
- `missing here`: it does not, and this checkout is a linked worktree whose
  main checkout, the path on the first `worktree` line of
  `git worktree list --porcelain`, has it. Stop: write nothing, use no file of
  the main checkout in its place, not even the spec, and start the reply with
  this line, nothing before it, in English in any output language:
  `Knowledge base missing in this worktree: <main>/.vibeflow/index.md exists in the main checkout.`
  The rest of the reply, the copy command included, is in the kit file named
  below.
- `none`: neither here nor in the main checkout.

When it is not `present`, read
`${CLAUDE_SKILL_DIR}/../implement/loop/knowledge-base.md` whole (in OpenCode,
Codex and Hermes, the same path relative to the directory of this SKILL.md)
before you settle it: it holds the worktree of a submodule, a host without a
shell, the command that brings the base here and what the person's word
changes. Without that file, settle it by the lines above, and say that the loop
kit is not installed and that updating the Vibeflow plugin installs it, and
where this SKILL.md sits in `.opencode/skills/`,
`npx setup-vibeflow@latest --opencode --force` (setup-vibeflow 0.18.0 or newer)
installs it. In Claude Code, a path that still shows `${CLAUDE_SKILL_DIR}`
means a version older than 2.1.69: say that updating Claude Code fixes it, not
the plugin.

## Rule book

Whatever the state of the knowledge base, look for the line
`<!-- vibeflow:rules -->` in `.vibeflow/rules.md`, by its path and without
reading the file whole, and, in a linked worktree with no such file, in the
one of the main checkout, when git does not track it there. When it is there,
read `${CLAUDE_SKILL_DIR}/../implement/loop/keep-rules.md` whole and follow
its "In quick and prompt-pack" before the pack is written: the promises the task
may reach go in it, and a task that breaks one gets no pack. Without that
page, the loop kit is not installed: say so with the install hint above, say
that the rule book was left out, and go on. Without `.vibeflow/rules.md` or
the line, nothing here changes.

## Steps

0. **Validate spec size.** Read the spec: more than 7 DoD checks, or over the
   budget (the spec's Budget field, else the `Suggested budget` line in
   `.vibeflow/index.md`, else ≤6 files), and you stop without generating the
   pack — tell the user it exceeds limits (N checks / N files) and to run
   `gen-spec` again to split it first.
1. Locate the spec: a file path is read directly; a feature description is
   matched against `.vibeflow/specs/`. No spec exists → generate one in the
   gen-spec format, save it, then continue.
2. Read `.vibeflow/conventions.md`, plus the pattern docs the spec lists under
   Applicable Patterns. If it lists none, resolve them: read the
   `## Pattern Registry` block in `index.md` (between
   `<!-- vibeflow:patterns:start/end -->` markers) and cross-reference its tags
   and modules against the spec's scope — top 3–5 matches; with no registry,
   infer which are relevant.
   The spec's `Documents to read:` line counts these documents; in a spec
   without that line, the list is found as before, and only the list: its
   documents are read whole all the same. Read each of these documents whole, one file
   per read: open it with your file-reading tool, without an offset or a limit,
   and never several files in one shell command. When a read comes back cut (a
   preview, a notice that the output was saved to a file, a line or size
   limit), keep reading from where it stopped to the last line. A list of
   headings or a keyword search is not a read.
   In the `none` state, skip this step: warn that the pack improves after
   `analyze`, and section 4 carries the conventions the codebase files of
   step 3 show.
3. Read the codebase files this task touches, plus anything the spec lists
   under References.
4. Generate the pack.

## The pack opens with

> You are only seeing this prompt; there is no context outside it.

## Then, in this order

### 1. Objective and Definition of Done
From the spec. Non-negotiable. When the spec carries a `Rules:` field under a
DoD check, include it verbatim together with the proof instruction, because the
receiving agent reads nothing outside this pack: where the project has a
property-testing library, prove each rule with an oracle test (generated action
sequences for stateful code or a single generated input for a pure function, a
driver over the public API, an independent model that neither imports
production code nor copies production output, a check after every step so the
library shrinks a failing sequence, a sabotage case that hands the check a
wrong observation and expects rejection, and the rule's id `R<n>` in the test's
name); without a property-testing library, prove it with example tests that
cite the id and cover the rule's edges. For a rule the code already keeps
(preservation), the oracle test's sabotage case is the proof that the check
rejects. Where the rule and the code disagree, the rule decides: the failing
check is a finding, never a reason to fit the model to production.

### 2. Anti-scope
What not to do, from the spec.

### 3. Budget
Max files to change — the budget resolved in step 0.

### 4. Project patterns to follow
What decides whether the pack works. Copy the relevant sections of
`.vibeflow/patterns/*.md` and `.vibeflow/conventions.md` in full, with their
real code examples — the receiving agent cannot open files you reference.
Format:

```markdown
## Patterns to Follow

### <Pattern Name>
<description>
<real code example from this project showing the pattern>

### Coding Conventions
<relevant conventions for this task>
```

### 5. References from the spec
Only when the spec lists References. Same self-containment rule as the
patterns: embed the mockup, the test file, or the snippet the implementation
has to match, in full. Too large to embed → give the verified path and say what
the agent should take from it. A reference that is neither embedded nor
reachable by the receiving agent doesn't belong in the pack.

### 6. Where to work
Real file paths from the codebase, with the code snippets that give them
context.

### 7. Directional guidance
Architectural direction and constraints to respect, not step-by-step
instructions. The pack carries this contract, adapted to the task:

> Deliver what the spec asks, at the scope it defines. Make routine judgment
> calls yourself; check in only when different readings would lead to
> materially different work. If the spec seems mistaken, say so in a sentence
> and continue as specified. Finish the whole task, and stop short of changes
> clearly beyond it. Match what you write — code, docs, comments — to what the
> task needs, without filler or boilerplate.

### 8. How to run and test
Required. Detect the runner from `.vibeflow/index.md` or the project's config
files and include the command, plus any the spec lists. None detected → "No
test runner detected. Add manual tests to validate." Format:

```
## How to validate
1. Run tests: <detected command>
2. Verify manually: [description]
```

### 9. Docs to update
Which docs need changes after implementation.

Flag any path you could not verify with `<!-- TODO: verify this path -->`.

Save the prompt pack to `.vibeflow/prompt-packs/<feature-slug>.md` (create the
directory if it doesn't exist).

The reply ends with the read receipt, its labels in English in any language;
only the next-step suggestion below comes after it:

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

After saving, suggest: "Prompt pack saved. Hand it off to the coding agent.
After implementation, run `audit` with the spec to verify."

---

## Maintenance

If this command is modified, update `MANUAL.md` to reflect the changes.
