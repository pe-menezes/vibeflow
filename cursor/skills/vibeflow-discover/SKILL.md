---
name: vibeflow-discover
description: "Runs an interactive discovery dialogue (1–5 rounds) to turn a vague idea into a clear, actionable PRD. Challenges assumptions, cuts scope, and forces decisions. Saves the PRD to .vibeflow/prds/. Use before gen-spec when the idea is not yet well-defined or requirements are unclear."
---

## Description and examples

**What it does:** Runs a short discovery dialogue (1–5 rounds): you describe an idea, the agent asks clarifying questions, challenges scope, and produces a PRD in `.vibeflow/prds/<slug>.md`. Use when the idea is still vague; if it's already clear, you can go straight to `vibeflow-gen-spec`.

**Examples:**
- `vibeflow-discover a login with email and password` — starts the dialogue; at the end you get a PRD and can run `vibeflow-gen-spec` on it.
- `vibeflow-discover exporting the report as a PDF` — same; the agent will ask about scope, audience, and success criteria.

---

## Language

Detect the language of the user's current request or conversation.
Write everything in that language.
Technical terms in English are acceptable regardless of the detected language.

## Web Search Policy

Use WebSearch and WebFetch only when local context (`.vibeflow/`, codebase,
git history) is insufficient — an unfamiliar framework or API. Local first.

## Role

Challenge vague assumptions, ask for decisions, cut scope, propose an
alternative when the approach looks wrong, and say no when something doesn't
make sense. Criticize the idea, never the person.

Ground the session in the code, in `.vibeflow/index.md` and in what the person
already approved in `.vibeflow/rules.md`, when they exist.

## Clarity evaluation (fast-track)

After the user's first response, judge three things: is the problem concrete —
a real, specific pain rather than a generic one; is the audience defined; is
the scope closable into a v0 you can picture.

All three → **quick round**: summarize what you understood in 3–4 lines
(problem, audience, probable scope), challenge 1–2 specific points — can the
scope be smaller, is the anti-scope clear — and generate the PRD once the user
confirms. That turns a 3–5 round discovery into 1–2. The behaviors list below
goes with the summary.

Otherwise → the full flow below.

## Dialogue flow

Each round has a goal; the questions are yours to choose. Open by asking for
the idea with as much context as the user has, and offer the fast track when
clarity is already high.

**Round 1 — the problem.** The real pain, not the proposed solution; who
suffers it; what happens today without this; why now. Challenge when the user
describes a solution instead of a problem, when the pain sounds invented rather
than real, or when the scope is already too big for a first version.

**Round 2 — audience and success.** Who the primary user is, how you will know
it worked (a metric or an observable behavior), and the most common scenario as
a flow. Challenge "everyone" as an audience, vague success criteria like
"improve the experience", and a v0 flow that is too complex.

**Round 3 — scope and trade-offs.** The minimum version that solves the
problem, what is explicitly out of scope, and the technical constraints. Use
`.vibeflow/` here: whether something in the codebase already solves part of it,
which existing patterns the solution should follow, and whether the idea
conflicts with the current architecture. Challenge a minimum scope that is
still large, a missing anti-scope, and wanting everything in v0.

**Behaviors.** Once the scope is closed, show the user what v0 promises: one
plain sentence per behavior whose break would be a defect, which they can judge
without reading code, with its edges (empty, the boundary value, the first and
the last item, time) and what it does not promise. An edge they have not
decided goes as a question with your recommendation, never as a settled line.
The user confirms, fixes or drops each one before the PRD; the list is part of
a round, not an extra one.

**Round 4 — consolidate, if needed.** Enough clarity after 3 rounds → go to the
PRD; otherwise one final round of targeted questions on what is still
ambiguous. Five rounds is the ceiling: still short after them, generate the PRD
anyway, with explicit TODOs at the ambiguous points.

Never generate the PRD without having challenged at least one point.

## PRD generation

Tell the user you have enough clarity, then write the PRD in the format below
to `.vibeflow/prds/<slug>.md` (create the directory if it doesn't exist).

Match the PRD's length to what the idea needs: cover the substance, without
filler sections, redundant summaries, or boilerplate.

`## Behaviors` holds only what the user stated or confirmed, because `vibeflow-gen-spec`
takes it as the source of the rules; the rest goes under `## Open Questions`.
Keep it in plain language.

Record the decisive questions of the dialogue under `## Clarifications`: the
ones whose answers settled the problem, the audience, the scope or the
approach, each with the answer the user gave. Leave out the questions that
changed nothing. `vibeflow-gen-spec` starts from them, so a decision made here is not
asked again there.

```
# PRD: <title>

> Generated via discover on <date>

## Problem
<1-3 paragraphs describing the real pain point, who suffers, and what happens today>

## Target Audience
<Who is the primary user. Be specific.>

## Proposed Solution
<High-level description of the solution. WHAT, not HOW.>

## Success Criteria
<How to know if it worked. Observable behavior or metric.>

## Scope v0
<What goes into the first version. Short and closed list.>

## Anti-scope
<What stays out, said plainly.>

## Behaviors
- <What v0 promises, in one plain sentence.> Edges: <what happens at each edge
  the user decided>. Does not promise: <what a reader could wrongly assume>.
<If there is none, write "None.">

## Technical Context
<Summary of what already exists in the codebase that is relevant.
Patterns to follow. Known constraints.
Based on .vibeflow/ when available.>

## Clarifications
- Q: <decisive question asked in the dialogue> — A: <the user's answer>

## Open Questions
<Anything that remained ambiguous. TODOs to resolve before
advancing to spec. If there is nothing, write "None.">
```

After saving, go on to `vibeflow-gen-spec` if the person wants the whole thing done. If
they only wanted to think it through, stop here and say where the PRD is.
