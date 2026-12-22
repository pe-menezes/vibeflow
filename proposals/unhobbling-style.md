# Proposal: Unhobbling Style Guide (Claude 5 generation)

> Status: normative for the unhobbling series — specs `part-2` through `part-9`
> in `.vibeflow/specs/unhobbling-geracao-5-part-*.md` reference this document
> instead of restating its rules.
> PRD: `.vibeflow/prds/unhobbling-geracao-5.md`
> Sources: "The new rules of context engineering for Claude 5 generation models"
> (Anthropic blog, 2026-07-24) · "Prompting Claude Opus 5" (platform.claude.com)
> · local reference spec `spec-context-engineering-claude-5.md`.

## Why

Vibeflow's prompt surfaces were written in the pre-Claude-5 dialect: caps
emphasis, absolute rules, repeated instructions, restated knowledge. On the
2026 frontier generation every instruction costs twice — input tokens plus
thinking tokens to reconcile it with the other layers — and emphasis written
to overcome old-model reluctance now causes over-triggering. This guide
defines, once, what the rewrite deletes, what it keeps, and how the series
measures itself.

## Delete-list

A line matching any category below is removed or rewritten. Grep signals are
given so the check is mechanical.

- **D1 — Redundant verification.** Instructions to re-check work the model
  already verifies by default ("double-check", "verify again", "re-verify
  before", mentally re-confirm steps). Verification that produces a required
  artifact (the self-verification report, the audit verdict) is a contract,
  not redundancy — it stays. Signals: `double-check`, `re-verify`,
  `verify again`, `mentally verify`.
- **D2 — Emphasis and absolute framing.** Caps used as volume
  (`MANDATORY`, `NEVER`, `ALWAYS`, `CRITICAL`, `IMPORTANT`), warning emoji,
  bold entire sentences, "no exceptions" framing. The rule survives; the
  shouting goes. Caps stay only in acronyms and literals (DoD, PASS/FAIL,
  YAML, file names). Signals: `grep -E "MANDATORY|NEVER|ALWAYS|CRITICAL|DO NOT|Do NOT"`,
  `⚠️`, `**Never`.
- **D3 — Restated knowledge and persona theater.** Facts any frontier model
  knows (per-stack test-runner tables, what git does, what a PRD is) and
  persona beyond one role-setting line. Signals: enumerations of common
  tools, "You are a/an …" followed by elaboration.
- **D4 — Repetition across layers of the same request.** The same rule stated
  in a phase, again in a summary table, again in an error table of the same
  file — or in two files the same host loads together. Each instruction lives
  once, in the place it applies. Cross-host copies are isolation, not
  repetition. Signal: grep the rule's keyword and count hits per file.
- **D5 — Prescriptive scripts where judgment belongs.** Numbered steps and
  verbatim wording for decisions the model makes well (what to ask, how to
  phrase a summary). State the goal and constraints; keep exact scripts only
  where exactly one sequence is safe (see keep-list). Signal: scripted
  dialogue lines, step lists with no ordering requirement.

## Keep-list

These survive every rewrite, traceable line by line. The operating rule:
keep the rule, drop the shout — and carry the reason where one exists.

- Budget values and the stop-and-ask contract on exceeding them.
- DoD limits (3–7 binary checks, ≥1 craftsmanship check).
- Anti-scope as hard stop.
- The Critical Gate catalog: rule tables (ID/Sev/Scope/Trigger), overrides
  (`vibeflow:allow`), verdict mapping — byte-preserved.
- Marker contracts: `<!-- vibeflow:auto -->`, `<!-- vibeflow:patterns -->`,
  `<!-- vibeflow:start/end -->` placement rules.
- The `.vibeflow/` direct-path access rule (gotcha: search tools respect
  `.gitignore` — regression fixed in v0.12.1).
- Artifact paths and output templates (spec/PRD/pack/report formats,
  frontmatter fields, `$ARGUMENTS` in the claude-code edition).
- The Language section and the Maintenance footer.
- Numeric limits: 5 discovery rounds, 2 test-fix attempts, ≤4 files in
  quick, sampling scales, phase counts.
- Per-edition dialect differences (invocation style, frontmatter shape).
- One-line role statements ("You are a coding agent.") — role-setting is
  fine; elaboration is D3.

## Retention test

A line the lists above don't settle survives only if it is at least one of:

1. A hard constraint (business, security, methodology contract).
2. A surprising project fact — a gotcha the model cannot infer.
3. A decision with a declared threshold, not a vibe.
4. A named integration (file, path, command, env var).
5. A deliberate opinion of this project the model would not infer.

Everything else is deleted or converted into a shorter, reasoned form.

## Before / after — real pairs from this repo

**Pair 1 — audit, test detection (D2 + D3).**
Before (`plugins/vibeflow/skills/audit/SKILL.md`):

> **MANDATORY: Detect and run tests.**
> — Based on stack, detect test runners:
> — Node.js / npm: `npm test` · Python / pip: `pytest` or `python -m pytest`
> · Rust / cargo: `cargo test` · Go: `go test ./...` · Ruby / bundler:
> `rake test` or `bundle exec rspec` · Java / Maven: `mvn test` …

After:

> Run the project's test suite — prefer commands listed in the spec,
> otherwise detect the runner from the stack. If tests fail, the verdict is
> FAIL and auditing stops.

The business rule (fail = FAIL) is intact; the runner enumeration is
knowledge the model already has.

**Pair 2 — analyze, `.vibeflow/` access (keep-list rewrite).**
Before (`plugins/vibeflow/skills/analyze/SKILL.md`):

> **⚠️ .vibeflow/ access rule:** … To check if `.vibeflow/` exists, **read
> `.vibeflow/index.md` directly by its file path**. Do NOT use file search,
> grep, or glob to check for its existence — these will return empty results
> and cause a false "does not exist" conclusion.

After:

> Read `.vibeflow/index.md` directly by path. Search, grep, and glob respect
> `.gitignore`, so they miss the directory and report it as absent.

The rule and its reason stay; the warning apparatus goes.

**Pair 3 — implement, budget (D4).**
Before: the budget contract appears seven times in
`plugins/vibeflow/skills/implement/SKILL.md` — definition (§1.4), planning check
(§3.1), implementation rule 5 ("**Budget is a hard limit.** … STOP"),
mid-phase reminder, refine boundary, self-verification field, and a
"Guardrails Summary" table row ("Do NOT exceed the file budget").
After: the contract is stated once at extraction —

> The budget (from the spec, else `index.md`, else ≤6 files) caps every file
> you create or modify. Exceeding it means stopping and asking.

— later sections reference it, and the summary/error tables that only
restated phase rules are removed.

**Pair 4 — discover, scripted rounds (D5).**
Before (`plugins/vibeflow/skills/discover/SKILL.md`):

> Start with: **"Describe what you want to do — the more context the better
> (problem, audience, scope). If you already have clarity, I can generate
> the PRD faster."**

After:

> Round 1 goal: understand the problem — the pain, who has it, why now.
> Open by asking for the idea with as much context as the user has; offer
> the fast track when clarity is already high.

The round's goal and limits are the contract; the verbatim line becomes the
model's judgment.

## Standard snippets (paste-ready)

Add these where the destination column says, adapted only for surrounding
prose. They come from Anthropic's Opus 5 prompting guidance.

**S1 — Generated-document length.**

> Match the length of generated documents to what the task needs: cover the
> substance, but do not pad with filler sections, redundant summaries, or
> boilerplate.

**S2 — Scope discipline.**

> Deliver what the spec asks, at the scope it defines. Make routine judgment
> calls yourself; check in only when different readings would lead to
> materially different work. If the spec seems mistaken, say so in a sentence
> and continue as specified. Finish the whole task, and stop short of changes
> clearly beyond it.

**S3 — Delegation cap.**

> Delegate to parallel agents only for large, genuinely independent tracks of
> work. Do not delegate what a handful of tool calls finishes, and do not use
> agents to verify or double-check your own work. If one agent suffices, use
> one.

| Snippet | Destination |
|---|---|
| S1 | Commands that write artifacts: discover (PRD), gen-spec (spec), prompt-pack (pack), audit (report), analyze (docs) |
| S2 | implement; embedded by prompt-pack into generated packs |
| S3 | implement (host-neutral phrasing — applies where the host supports parallel agents) |

## Measurement

Method: `wc -c` per file; tokens ≈ chars/4. Rewrites in parts 2–8 fill the
"after" column and record the delta in their audit. Baseline command:

```sh
wc -c plugins/vibeflow/skills/*/SKILL.md copilot/github/prompts/*.prompt.md \
  cursor/skills/*/SKILL.md plugins/vibeflow/agents/architect.md \
  copilot/github/agents/vibeflow-architect.agent.md \
  cursor/rules/vibeflow-architect.mdc cursor/rules/vibeflow.mdc \
  copilot/github/instructions/vibeflow/vibeflow.instructions.md \
  copilot/copilot-instructions.md copilot/AGENTS.md cursor/AGENTS.md
```

Baseline (2026-08-08):

| Part | File | Chars | ~Tokens | After |
|---|---|---:|---:|---|
| 2 | plugins/vibeflow/skills/implement/SKILL.md | 15737 | 3934 | 8920 |
| 2 | plugins/vibeflow/skills/audit/SKILL.md | 10768 | 2692 | 10039 |
| 2 | copilot/github/prompts/vibeflow-implement.prompt.md | 14957 | 3739 | 8123 |
| 2 | copilot/github/prompts/vibeflow-audit.prompt.md | 10196 | 2549 | 9479 |
| 2 | cursor/skills/vibeflow-implement/SKILL.md | 15077 | 3769 | 8243 |
| 2 | cursor/skills/vibeflow-audit/SKILL.md | 10270 | 2568 | 9552 |
| 3 | plugins/vibeflow/skills/gen-spec/SKILL.md | 7454 | 1864 | 6604 |
| 3 | plugins/vibeflow/skills/prompt-pack/SKILL.md | 5173 | 1293 | 4928 |
| 3 | copilot/github/prompts/vibeflow-gen-spec.prompt.md | 6296 | 1574 | 5603 |
| 3 | copilot/github/prompts/vibeflow-prompt-pack.prompt.md | 4688 | 1172 | 4336 |
| 3 | cursor/skills/vibeflow-gen-spec/SKILL.md | 6387 | 1597 | 5694 |
| 3 | cursor/skills/vibeflow-prompt-pack/SKILL.md | 4744 | 1186 | 4381 |
| 4 | plugins/vibeflow/skills/analyze/SKILL.md | 33955 | 8489 | 26275 |
| 4 | plugins/vibeflow/skills/teach/SKILL.md | 10297 | 2574 | 8946 |
| 4 | copilot/github/prompts/vibeflow-analyze.prompt.md | 31599 | 7900 | 24509 |
| 4 | copilot/github/prompts/vibeflow-teach.prompt.md | 9249 | 2312 | 7914 |
| 4 | cursor/skills/vibeflow-analyze/SKILL.md | 31643 | 7911 | 24546 |
| 4 | cursor/skills/vibeflow-teach/SKILL.md | 9289 | 2322 | 7954 |
| 5 | plugins/vibeflow/skills/discover/SKILL.md | 7080 | 1770 | 5492 |
| 5 | plugins/vibeflow/skills/quick/SKILL.md | 5227 | 1307 | 4460 |
| 5 | copilot/github/prompts/vibeflow-discover.prompt.md | 6114 | 1529 | 4677 |
| 5 | copilot/github/prompts/vibeflow-quick.prompt.md | 4059 | 1015 | 3770 |
| 5 | cursor/skills/vibeflow-discover/SKILL.md | 6155 | 1539 | 4718 |
| 5 | cursor/skills/vibeflow-quick/SKILL.md | 4044 | 1011 | 3753 |
| 6 | plugins/vibeflow/skills/stats/SKILL.md | 2989 | 747 | 2490 |
| 6 | copilot/github/prompts/vibeflow-stats.prompt.md | 2568 | 642 | 2073 |
| 6 | cursor/skills/vibeflow-stats/SKILL.md | 2597 | 649 | 2102 |
| 6 | plugins/vibeflow/agents/architect.md | 4290 | 1073 | 3364 |
| 6 | copilot/github/agents/vibeflow-architect.agent.md | 3996 | 999 | 3096 |
| 6 | cursor/rules/vibeflow-architect.mdc | 3281 | 820 | 2450 |
| 7 | cursor/rules/vibeflow.mdc | 2884 | 721 | 3061 |
| 7 | copilot/github/instructions/vibeflow/vibeflow.instructions.md | 2931 | 733 | 3126 |
| 7 | copilot/copilot-instructions.md | 863 | 216 | 805 |
| 7 | copilot/AGENTS.md | 2794 | 699 | 806 |
| 7 | cursor/AGENTS.md | 2758 | 690 | 725 |
| | **Total** | **302409** | **~75602** | **237014** |

Per-part subtotals: part 2 — 77,005 · part 3 — 34,742 · part 4 — 126,032 ·
part 5 — 32,679 · part 6 — 19,721 · part 7 — 12,230.

The "after" column is each file's current state, so the six part 3 rows carry
part 8's additions on top of part 3's cuts. Part 3 itself closed at −21.2% on
those files (27,394 chars, audited); part 8 then **added** the References
section in `gen-spec` and its propagation in `prompt-pack`, taking them to
31,105 (+3,711). Part 8 is the series' only functional change and its only part
with no reduction floor. The post-review fixes (2026-08-16) then added the
literal `## References` heading rule to the three gen-spec files, +441 in
total, taking the six part 3 rows to 31,546.

Reconciled at part 9: the column summed to 237,024 against a 302,409 baseline —
**−21.6%**, above the committed ≥20%, with every baseline checked against `main`
and every "after" against the file on disk. Re-measured 2026-08-16 after the
post-review fixes: 17 files changed, and the column now sums to 237,014 —
still **−21.6%** (65,395 / 302,409 = 21.62%).

## Second cut (2026-12-22)

The August series cut repetition and emphasis, and every skill still carried
every mode it has. The second cut adds one criterion: text that only one mode
or a rare state reads (a re-audit, a hotfix consolidation, an import, a scoped
or satellite analysis, the sabotage and probe steps, a missing knowledge base)
moves to a loop kit file, under `plugins/vibeflow/skills/implement/loop/`, that
the skill reads whole when that mode or state comes up. The skill keeps the
trigger, the path and what to do when the file is not there.

Words per skill (`wc -w`), v1.24.0 and after the cut:

| Skill | Shared, before | Shared, after | Cursor, before | Cursor, after | Copilot, before | Copilot, after |
|---|---:|---:|---:|---:|---:|---:|
| `audit` | 8,660 | 6,038 | 8,349 | 5,854 | 8,332 | 5,837 |
| `analyze` | 5,240 | 4,284 | 4,976 | 4,113 | 4,965 | 4,102 |
| `teach` | 3,111 | 880 | 2,985 | 693 | 2,975 | 683 |
| `gen-spec` | 2,866 | 2,706 | 2,760 | 2,547 | 2,742 | 2,529 |
| `implement` | 2,687 | 2,538 | 2,580 | 2,381 | 2,551 | 2,352 |
| `hotfix` | 1,832 | 1,832 | 1,719 | 1,719 | 1,681 | 1,681 |
| `prompt-pack` | 1,636 | 1,480 | 1,572 | 1,363 | 1,561 | 1,352 |
| `quick` | 1,442 | 1,282 | 1,347 | 1,134 | 1,330 | 1,117 |
| `discover` | 946 | 946 | 836 | 836 | 826 | 826 |
| `stats` | 920 | 920 | 738 | 738 | 730 | 730 |
| **Total** | **29,340** | **22,906** | **27,862** | **21,378** | **27,693** | **21,209** |

The first version of this cut also took out, in all ten skills, sentences that
repeat a rule said elsewhere. Outside `audit` they went back, because the runs
could not show that the shorter text does as well. With Claude Haiku 5.5,
`implement` told the reader to run the audit in 21 of 25 replies without "Audit
is always the next step." and in 40 of 40 with it, and `hotfix` closed a
reproduced defect as `verified` in 21 of 40 runs with the shorter text and in
32 of 40 with the v1.24.0 text. A third difference was chance: 2 of 10 runs of
the shorter `analyze` wrote a pattern doc with a marker out of place, against 0
of 6 on v1.24.0, and then v1.24.0 itself did it in 8 of 30. A check at the end
of `analyze` now fixes them: 0 of 30. `audit` keeps its cut: the 21 runs of its
battery held on both models, and so did the sections of its report. So seven
skills are shorter, and `hotfix`, `discover` and `stats` are the same as in
v1.24.0.

For the next cut: what only one mode reads can move to the kit, because the run
that needs it still reads it whole. A repeated sentence comes out only after the
behavior it names is measured, with the two versions running at the same time
and 40 runs of each on the smaller model: 10 to 20 runs missed a drop of 28
points, and two batches run two hours apart moved the same v1.24.0 text from 7
of 10 to 12 of 12 `gen-spec` replies with the read receipt.

From here on, `test/skill-size.test.mjs` holds a word ceiling for every skill
in every edition and for every kit file a skill reads in place of its own
text.

## Series target

Aggregate reduction target: **≥20%** of baseline chars (≈60,500 chars,
~15,100 tokens), with 25% reported as stretch.

Adjustment from the PRD's opening figure (≥25%), as its open question
anticipated: 67% of the mass (203,037 chars — parts 2 and 4) sits in files
dominated by mechanical contract that the keep-list preserves — the Critical
Gate catalog in audit, the output templates and mode trees in analyze —
which is why those parts carry a 15% floor. The floors alone guarantee only
~16.6% aggregate; 20% is reachable by outperforming floors where prose
dominates (implement's repeated tables, discover's scripts), while 25% would
pressure the rewrite to cut contract, which the keep-list forbids. Per-part
floors in the specs (15% for parts 2, 4 and 5, 20% for parts 3, 6, 7) remain
the operative gates; part 9 confirms the aggregate against this table.

**Part 7 consolidates instead of trimming (2026-08-15).** Its two source files
grow — `cursor/rules/vibeflow.mdc` +6.1% and
`copilot/github/instructions/vibeflow/vibeflow.instructions.md` +5.9% — because
the Roles section moves into them from `AGENTS.md`, and the analyze flags merge
into Cursor's skill table. The two `AGENTS.md` files fall ~73% to pointers, so
the part still closes at −31.2%. Read the per-file column for that part as a
map of where an instruction now lives, not as a per-file reduction score: the
gate is the per-host count, and after the rewrite every guardrail appears
exactly once per host.

**Part 5 floor adjusted 20% → 15% (2026-08-15),** after its rewrite landed at
−18.1% with three cutting rounds and its audit found the remainder to be
contract. Two structural reasons, both measurable: `quick` is the densest file
per char in the repo — the pack's 7 sections, the ephemeral spec's field list,
the ≤4 budget with its warning, and the lightweight-scan steps leave almost no
prose to remove — and the copilot/cursor editions of it start ~1,170 chars
below claude-code's (no `## Description and examples` block), so an identical
absolute cut yields a smaller percentage: they close at −8.4% and −8.5%
carrying exactly the same content. Closing the remaining 612 chars would mean
cutting discover's challenge triggers, which that part's spec names as a risk
to avoid. Same reasoning as the 15% floors on parts 2 and 4; the series
aggregate target is unchanged.
