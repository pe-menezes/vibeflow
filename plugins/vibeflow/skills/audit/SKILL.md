---
name: audit
description: >
  Audits recent work against its Definition of Done and project patterns, from
  a review package of the diff. Runs the test suite, compares code against the
  spec, tests scenarios, sabotages risk code, runs a mutation check on code
  covered by Rules: when the spec carries them, and reports PASS / PARTIAL /
  FAIL with a severity and a cause on every finding. Also runs the Critical
  Gate — a safety scan of the diff for destructive or dangerous operations.
  Generates an incremental prompt pack for any gaps found. With --reaudit,
  checks a fix round against its own diff; with --consolidate-hotfixes,
  reclassifies hotfix trace docs against the current code. Use after
  implementation to verify quality before shipping.
allowed-tools: Read, Grep, Glob, Bash, Edit, Write
---

## Description and examples

- `audit .vibeflow/specs/login-flow.md`: audit the work against that spec.
- `audit login-flow --package .vibeflow/reviews/login-flow-round-0.md`: audit from a package already written.
- `audit login-flow --reaudit <round-commit>`: check the fix made after the round commit.
- `audit login-flow --probes`: by hand, also run probes and sabotage; neither stays in the project.

---

## Language

Detect the language of the user's current request or conversation.
Write ALL output in that same language.
Technical terms in English are acceptable regardless of the detected language.
The report's machine-read labels stay literally in English in any output
language, because `watch-round.mjs`, `stats` and the smoke harness match them:
the header labels and their fixed values (`Independence`, `Round`, `Stage`,
`final`, `Review package`, `Base`, `Knowledge base`, `Verdict` with `pending`, PASS, PARTIAL and
FAIL), the read receipt's labels (`Read in full`, `Not read whole`, `none`),
the `###` headings of the report, and the severity and cause tokens of a
finding line.

Audit the implementation identified in the user's current request.

## Verdict table

| Finding | Verdict |
|---|---|
| nothing to audit where a change is expected | FAIL |
| an unresolved CRITICAL or HIGH gate finding | FAIL |
| a test failing now, not shown with the same failure on the base | FAIL |
| a DoD check not met, or a DoD check or pattern that cannot be verified ("insufficient context to verify") | FAIL |
| an unresolved WARNING gate finding | PARTIAL |
| more changed files than the budget, with no recorded approval | PARTIAL |
| an anti-scope item done, with no recorded approval | PARTIAL |
| a pattern or convention deviation with no justification | PARTIAL |
| an open `defect` or `risk-gap` | PARTIAL |
| none of the rows above | PASS |

These never lower the verdict: `limit`, `low`, INFO, a valid override, a test
with the same failure on the base (a DoD check asking for a green suite is met
when only those fail, with that caveat written), a missing knowledge base. A
DoD check that only `limit` findings fail is met, each one written beside it. A
recorded approval is a `Decision:` line in the ledger, the spec's text, the PR
body, or the person's word in the conversation. The verdict is the most severe row that
applies, and nothing outside this table changes it.

## Independence and the loop kit

Record `Independence: fresh session` when this session did not do the work,
and `Independence: same session` when it did or the host has no fresh session to offer: the audit
runs the same way, never refused.

The loop kit lives at `${CLAUDE_SKILL_DIR}/../implement/loop/` (in OpenCode,
Codex and Hermes, the same path relative to the directory of this SKILL.md). When the folder is missing, the kit is not installed:
updating the Vibeflow plugin installs it, and where this SKILL.md sits in
`.opencode/skills/`, `npx setup-vibeflow@latest --opencode --force`
(setup-vibeflow 0.18.0 or newer) installs it. In Claude Code, a path that still
shows `${CLAUDE_SKILL_DIR}` means a version older than 2.1.69, and the install
hint is to update Claude Code, not the plugin.

## Knowledge base

The knowledge base is what the analyze workflow writes under `.vibeflow/`:
`index.md`, `conventions.md`, `decisions.md` and `patterns/`. Its signal is
`.vibeflow/index.md`, checked by its path, because search tools respect
`.gitignore` and miss it. Before writing the review package or the report, in
every mode, settle its state:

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
`${CLAUDE_SKILL_DIR}/../implement/loop/knowledge-base.md` whole before you
settle it: it holds the worktree of a submodule, a host without a shell, the
command that brings the base here and what the person's word changes. Without
that file, settle it by the lines above, and say that the kit is not installed,
with the install hint.

## Rule book

Whatever the state of the knowledge base, look for the line
`<!-- vibeflow:rules -->` in `.vibeflow/rules.md`, by its path and without
reading the file whole, and, in a linked worktree with no such file, in the
one of the main checkout, when git does not track it there. When it is there,
or the change took it out, read
`${CLAUDE_SKILL_DIR}/../implement/loop/keep-rules.md` whole and follow its "In
audit", in a re-audit too: which old rules the change reached, whether each
one is kept or broken, and the section the report gets. Without that page, the
kit is not installed: say so in the report with the install hint above, say
that the rule book was left out, and go on. Without `.vibeflow/rules.md` or
the line, nothing here changes.

## Steps

With `--consolidate-hotfixes`, read
`${CLAUDE_SKILL_DIR}/../implement/loop/audit/consolidate-hotfixes.md` whole and
follow it instead of the steps below. With `--reaudit <round-commit>`, read
`${CLAUDE_SKILL_DIR}/../implement/loop/audit/reaudit.md` whole and follow it.
Without the file, the kit is not installed: say so with the install hint and
stop.
Nothing that runs the project's code (test, build, script) runs before the Critical Gate ends.
A standalone audit (no loop briefing) writes the probe file and sabotages only
with `--probes`; a loop part (briefing present) runs both.

Save the report to `.vibeflow/audits/<feature-slug>-audit.md` (in a loop part, the path its
briefing names, `<feature>-<part>-audit.md`).
Write it at the first stage and rewrite the report at the end of every stage
with `Stage: <k>/7 <name>` and `**Verdict: pending**` until the last write, so
a partial report never reads as finished. The last write sets `Stage: final` and the verdict; when the
audit stops early, that stop is the last write. When a report that a dead
attempt left is already at that path and records a sabotage as in progress,
read `${CLAUDE_SKILL_DIR}/../implement/loop/audit/sabotage-and-probes.md` whole and, as it says,
restore every file whose sabotage the report still records as in progress before anything else;
without that reference, stop and tell the user which files those are and
which changes to undo.

1. **Review package** (`1/7 package`). The Critical Gate and the review
   read the change from one file. Build or read it before the report's first
   write, so the report is never part of the change.
   - `--package <path>` given: read that file; `Base:` is the base it names.
   - Otherwise build it into `.vibeflow/reviews/<feature-slug>-round-0.md`
     (in a loop part, the path its briefing names), after checking
     `node --version` (18 or newer):
     `node ${CLAUDE_SKILL_DIR}/../implement/loop/scripts/review-package.mjs <project root> <base> <out>`,
     with the base `--base <ref>` when given, otherwise the merge-base with
     the default branch (`main`/`master`), or `HEAD` for uncommitted work on
     the default branch. Nothing under `.vibeflow/` counts as a change: a
     change only there is an EMPTY PACKAGE, so work committed on the default
     branch plus a new spec left untracked takes the committed-work case
     below. Step 2 reads on disk a knowledge base that the
     package's `Knowledge base left out:` line counts. Exit 1 reads as empty
     only when the file it wrote carries the EMPTY PACKAGE marker; any other
     failure (exit 2, exit 1 without the marker, 127 when `node` is missing) is an error, not a verdict: quote it and fix the base, the
     path or the install, except for the unsubstituted variable of the next case.
   - A command that still shows `${CLAUDE_SKILL_DIR}` literally, or a kit
     path that starts at `/../`, means the variable was not substituted.
     In OpenCode, Codex and Hermes it never is: resolve the kit path relative
     to the directory of this SKILL.md and run the command again. The kit
     counts as not installed in Claude Code before 2.1.69 (the hint is to
     update it), in a host that does not know the variable, and when `node`
     answers "Cannot find module" for the script at the resolved path.
   - Kit not installed, or `node --version` shows no Node 18 or newer:
     compute the diff by hand, `git diff --no-textconv --no-ext-diff HEAD` for uncommitted work,
     `git diff --no-textconv --no-ext-diff <base>...HEAD` for a branch, with
     nothing under `.vibeflow/` counted as a change, and record
     `Review package: none (kit not installed)` with the
     install hint above, or `Review package: none (Node.js 18+ not found)`
     with the hint to install Node.js 18 or newer.
   - A standalone audit (no loop part, no `--package`, no `--base`) whose
     default diff is empty because the work is already committed on the
     default branch first takes as base the parent of the work's first
     commit, from `git log -- <files the spec names>`, as if `--base` named
     it, saying which base and why: the oldest commit whose message and diff
     do the spec's work, never one older than the work. When the history
     does not show it or cannot tell them apart, the audit records
     `Review package: none (no uncommitted or branch change; --base <ref> audits committed work)`
     and reviews the files the spec names, which the Critical Gate reads
     whole as added lines, its removed-line rules unchecked. With no file
     named, it runs over the code as before.
   - An empty package — the script exits 1 and the file says EMPTY PACKAGE,
     or the given package or the computed diff shows no change — in every
     other case, where a change is expected (a loop part, a given
     `--package`, a given `--base <ref>`, a re-audit), ends the audit with
     `**Verdict: FAIL**` and the reason "nothing to audit", never PASS: an
     audit over no change has proven nothing.
2. **Spec** (`2/7 spec`). Find the spec, in `.vibeflow/specs/` or at the
   given path, and extract its Definition of Done and the `Risk code:` line
   under `## Risks`. Read `.vibeflow/conventions.md` and the pattern docs the
   spec lists under Applicable Patterns. If it lists none, take the top 3 to 5
   matches for the spec's scope in the `## Pattern Registry` block of
   `index.md` (between `<!-- vibeflow:patterns:start/end -->` markers); with no
   registry, infer which are relevant. The spec's `Documents to read:` line
   counts `.vibeflow/conventions.md` and these pattern docs; in a spec
   without that line, the list is found as before, and only the list: its
   documents are read whole all the same. Read each of these documents whole, one file
   per read: open it with your file-reading tool, without an offset or a limit,
   and never several files in one shell command. When a read comes back cut (a
   preview, a notice that the output was saved to a file, a line or size
   limit), keep reading from where it stopped to the last line. A list of
   headings or a keyword search is not a read. Record them in the report's read
   receipt, its labels in English in any language, right after its `Knowledge base:`
   line. One `- <path> (<lines> lines)` line
   per document read whole, its path relative to the project root. When a
   document was not read whole, `Not read whole:` stands alone and each such
   document follows on its own line, `- <path>: <why>`, and the report says so.
   The receipt is what this session actually read: a document not read to its
   last line goes under `Not read whole`, and a document read to its last line
   over more than one read, each read starting from where the previous read stopped, counts as read whole. Read the files the package
   changes and the ones the spec says should change.
   In the `none` state the receipt reads `Read in full: 0 of 0` and step 5's
   pattern compliance is skipped, its section saying so in one line: that is
   not the "insufficient context" FAIL of the verdict table.
3. **Critical Gate — destructive-op safety scan** (`3/7 critical-gate`).
   It catches security regressions and destructive side effects the DoD never
   mentions; it is not a style check.

   a. **Read the diff from the review package** (step 1) — added and removed
      lines are both required, because the highest-value rules detect
      *removed* protections. A `TRUNCATED` or `WITHHELD` list at the
      package's top names the file diffs it left out (over its size cap, or
      with a line that looks like a secret): read each listed file
      with git before matching the catalog — `git diff --no-textconv --no-ext-diff <base> -- <path>`
      (`<base>` is the package's base) for a tracked file, the file itself
      for an untracked one (the package's `## New files` names those) — and
      match its lines as if they were in the package. The `### Critical Gate`
      section then carries
      `Left out of the package: <n> file(s), read with git`, or
      `Left out of the package: none` when the package has no such list.
      What the package held back is cited, never quoted, in the report and
      its prompt pack, which the project may commit: a `WITHHELD` file's line
      by its path, line number and the rule it matched, never by its text; a
      commit shown without a subject by its short hash, never by its subject;
      a path the package took out by the package section where its note
      appears, never by its name, and a line of that file by that section and
      its line number, never by its path.
   b. **Match each changed line against the Rules Catalog below.** A rule fires
      when the diff line's direction matches its `scope` (a=added, r=removed,
      b=both) and the line does what the rule describes, in whatever language
      or format the file is written. The catalog describes behaviours. The
      names in parentheses are examples from a few ecosystems, never the list
      of what counts: the same behaviour under another name, in another
      language, fires the same rule.
      - **Every changed file is scanned.** A file's type tells which
        behaviours it can hold; it never takes the file out of the scan
        because its language is not named here. Leave out only what cannot
        hold a rule: binary and media files. A file a tool
        generated is scanned like any other: a generated migration can drop
        a table, and a lockfile can carry a credential in a package address.
      - **A word is not the behaviour.** A rule fires on a line that does the
        thing, not on a line that mentions it: a comment, a string shown to a
        person that only names the thing (a label, an error or help text), a
        test name or description and documentation prose do not fire. A
        string the program runs or sends (SQL, a shell command) is the
        behaviour, and so is a text that carries the data or the secret
        itself. When you cannot tell, treat the line as doing it.
      - **Say what was scanned.** The `### Critical Gate` section carries a
        `Scanned:` line: how many of the changed files were scanned and, by
        path, each file left out and why. A path the package took out is
        cited as item a says, by the package section where its note appears.
        When step 1 ran over the code, the `No diff scanned` line stands in
        place of the `Scanned:` line, and the section does not say "Clean":
        nothing was scanned.
   c. **Honor overrides.** Skip a finding if the spec, the PR body, or a comment
      near the line contains `vibeflow:allow <RULE_ID>: <reason>`. CRITICAL/HIGH
      require a non-empty justification; WARNING/INFO may be overridden without one.
   d. **Map findings to the verdict:**
      | Unresolved finding | Effect |
      |---|---|
      | CRITICAL / HIGH | **FAIL** — listed first in the incremental prompt pack |
      | WARNING | caps the verdict at **PARTIAL** |
      | INFO | a note |

4. **Tests** (`4/7 tests`). With an unresolved CRITICAL or HIGH finding from
   step 3, nothing that runs the change runs from here on (suite, sabotage,
   probe); `### Tests` says the tests did not run and why, and step 5 goes
   on by reading. Otherwise run the tests. Prefer commands listed in the
   spec; otherwise detect the project's runner from the stack (`.vibeflow/index.md`,
   then the test command that the project's manifest or build file declares or implies, such as package.json, pyproject.toml, Cargo.toml, go.mod, a `.csproj`, `build.gradle` or `Package.swift`, or the equivalent in the project's stack).
   - A test that fails runs again on the package's base, in a temporary
     folder outside the project
     (`git -c core.hooksPath=/dev/null worktree add --detach <folder> <base>`,
     then `git worktree remove --force <folder>`), without installing
     dependencies; the already installed ones are linked in. The person's
     checkout is never touched. One that fails on the base too, with the same
     failure (same test and assertion or error), goes under `### Tests`
     as a failure that already existed, and the audit goes on; one not shown
     failing on the base is a failure of the change. A base that cannot run
     the test (a module or build artifact missing) has not shown it: link
     what is installed and run it again.
   - No runner found → warn "No test runner detected. Verify that tests
     were run manually." and continue.
5. **Review** (`5/7 review`). Audit each item:

   **A. DoD compliance** — each DoD check is PASS or FAIL, with evidence.

   **B. Pattern compliance** — go through `.vibeflow/conventions.md` and each
   document the spec lists, one by one, and check each of its rules that the
   changed files touch: the package's files, those of the diff computed by
   hand, or, for committed work with no diff at all, the files the spec names.
   Is the rule followed (evidence), and is a deviation justified or a mistake?
   The Pattern Compliance section has one line per document, in the receipt's
   order: `[x]` with the evidence, `[ ]` with the deviation, or
   `[x] <path>: no rule touches the changed files`. A deviation from an
   imported document (`patterns/external-<repo-name>/<entry-name>.md`) is a
   finding that names the document and the `source_file` from its frontmatter.

   **C. Scenarios** — read the code and test the scenarios whose failure would
   be a `defect` (Findings below): the error paths, inputs and edge cases the
   DoD implies. Do not hunt for what could only be a `limit`, even when a
   briefing lists it.

   **D. Rules** — a standalone audit checks every rule in the spec's `Rules:`
   fields. In the loop, check only the rule ids the auditor briefing names for
   the part. Check for a test that cites the rule's id `R<n>` and, in an oracle
   test, its sabotage case and a model that neither imports the production
   code that runs the behavior nor copies expected values from production
   output. A rule proven by example
   tests, in a project without a property-testing library, owes tests that
   cite its id and cover the edges the rule names, and no model. Three patterns of the
   model and the check are banned: a check whose only assertion is "does not
   throw", "exists" or "settles", unless the rule itself promises only that;
   the same expression on both sides of a comparison; a model that branches
   on the name of a generated case. Each miss is a `defect` finding with
   cause `proof`. The independence of the model is a judgment from reading
   it, not a guarantee. Skip this item when the audit has no rules in scope
   and say so in one line under `### Rules` as shown in the report template.
   A property line in the form "for any <input space>, <invariant>"
   (specs written before `Rules:`) is checked as a criterion of its DoD check
   under A, and never reported for lacking `Source:`, an id or a sabotage
   case.

   **E. Scope** — count the files the package changes outside `.vibeflow/`
   against the spec's budget: its Budget field, else the `Suggested budget`
   line in `.vibeflow/index.md`, else 6; a hotfix doc counts only code files,
   against 2. Go through the anti-scope item by item: did the change do it?
   `### Scope` carries both, with any recorded approval.

   **F. Risk proof** — for each guard the change adds or alters in risk code
   (step 6), name by reading the test that would fail without it, in every
   audit, standalone too, with or without `--probes`. A guard with no such test
   is a `risk-gap`, or `low` when it would let no `defect` through.

   Report every finding as a finding line (Findings below). The review ends when
   each item above has its answer. One run gives it, the cheapest that can: no
   repeat, no second way to confirm it, and none for what reading settles.

6. **Sabotage, only in risk code**, and the mutation check on the code a
   rule covers (`6/7 sabotage`). Risk code is money and
   totals, credentials and permissions, deleting or overwriting data, date and
   time boundaries: the paths on the spec's `Risk code:` line or, with no such
   line, the changed code you classify under these four, saying so in the
   report. A `Risk code: none` line is accepted but checked: when the diff
   touches one of the four, report a `spec`-cause finding for the missed risk
   code and treat it as risk code. A standalone audit
   without `--probes` records `Sabotage: skipped (standalone audit; --probes runs it)`
   under `### Sabotage` and skips the stage. Each line of `### Rules` then
   says `mutants: not run (<why>)`. Otherwise read
   `${CLAUDE_SKILL_DIR}/../implement/loop/audit/sabotage-and-probes.md` whole and
   follow it for this step and the next. Without that file, record
   `Sabotage: not run (kit not installed)` with the install hint.

7. **Probes** (`7/7 probes`). An audit leaves no test in the project: the
   probe file, which a standalone audit without `--probes` never writes, is
   deleted before the last write. `### Probes` keeps, as code, one test per open
   `defect` or `risk-gap`, for its fix to start from.

8. When `.vibeflow/hotfixes/` holds hotfix docs, close the report with one
   line — `N hotfix docs not yet consolidated` — and point at
   `audit --consolidate-hotfixes`. No consolidation state is
   tracked: every doc present counts. Directory absent or empty → no line.

## Findings

Every finding is one line:

`- [<id>] <severity> · <cause> · confidence <high|medium|low> — <what> — evidence: <file:line or failing test>`

- Severity, by what whoever uses this gets if it ships as it is:
  - `defect`: wrong behavior someone meets in ordinary use, or that, however
    rare, loses or exposes data, moves money, gives access, sends something or
    stops someone's work. A broken rule is one, and so are a rule without the
    proof that item D of step 5 asks for and a finding under the verdict
    table's budget, anti-scope or deviation row.
  - `limit`: wrong behavior that is rare or needs an odd setup, and does none
    of that harm. It gets one line saying how it is reached, and no fix, test or
    new round. In doubt about the harm, it is a `defect`.
  - `risk-gap`: code right, in risk code or code a rule covers (step 6), with
    no test to stop what would be a `defect`.
  - `low`: anything else.
- Cause: `spec` (the spec did not foresee it or foresaw it wrong),
  `implementation` (the spec asked, the code did not do it), `proof` (code
  right, test missing or weak), `fix` (introduced by an earlier fix round of
  the same part).

## Output format

```
## Audit Report: <feature>

Independence: fresh session | same session
Round: audit | reaudit <n>
Stage: <k>/<total> <name> | final
Review package: <path> | none (<reason>)
Base: <sha>
Knowledge base: .vibeflow/index.md | none (no .vibeflow/index.md); patterns and conventions were not checked
Read in full: <n> of <m>
- <path> (<lines> lines)
Not read whole: none

**Verdict: PASS | PARTIAL | FAIL**
Rows applied: <verdict table row> (<finding ids>); ... | none

### Tests
Command: <command> | not run (<why>)
Result: <n> passed, <n> failed; already existed: <test> | none

### DoD Checklist
- [x] Check 1 — evidence of compliance
- [ ] Check 2 — what's missing and why it fails

### Pattern Compliance
- [x] <path> — follows correctly. Evidence: <file:line>
- [x] <path>: no rule touches the changed files
- [ ] <path> — DEVIATION: <what's wrong, what it should be>
- [ ] patterns/external-<repo-name>/<entry-name>.md — DEVIATION: <what's wrong, what it should be> — imported from <repo-name> (<source_file>)

### Convention Violations (if any)
- <file> — <violation> — <what the convention says>

### Scope
Files: <n> of a budget of <n> (<source>) | over, approved: <where>
Anti-scope: <item> — not done | done, approved: <where> | done

### Critical Gate
Left out of the package: <n> file(s), read with git | none
Scanned: <n> of <m> changed file(s); not scanned: <path> (<why>), <path> (<why>) | none
- 🔴 CRITICAL [DS102] db/migrate/003.sql:12 — DROP TABLE in migration (blocks)
- 🔴 CRITICAL [SEC101] api/auth.ts:1 — auth middleware removed (blocks)
- 🟠 HIGH [SEC106] api/client.ts:8 — certificate verification turned off (blocks)
- 🟡 WARNING [CFG102] config/app.yml:4 — debug mode enabled
- ✅ ALLOWED [DS104] db/migrate/004.sql:7 — DROP COLUMN — override: vibeflow:allow DS104: <reason>
(one finding per line: a rule that matches two lines is two findings, each with its own `path:line`)
(with no finding, "Clean — no destructive operations detected." takes the place of the finding lines, after the two lines above; when step 1 ran over the code, "No diff scanned — <why>." takes the place of the `Scanned:` line and no finding or "Clean" line follows: nothing was scanned)

### Findings
- [F1] defect · implementation · confidence high — total ignores the discount — evidence: src/cart.ts:42
(or "No findings.")

### Risk proof
- <file:line> — <the guard> — <test> | none → <finding id>

### Rules
- R<n> — <test> — sabotage case: <case | missing | n/a (example tests)> — mutants: not run (<why>)
- property (written before `Rules:`, no id) — <test> — checked as a DoD criterion
("The spec has no rules." when the spec has no rules, or "No rules in scope for this part." when the spec has rules and the part has none in scope.)

### Sabotage
Sabotage: skipped (standalone audit; --probes runs it)

### Probes
- <finding id> — <the test, as a code block>

### Follow-ups
- <low finding id> — <the follow-up item>

### Gaps (if PARTIAL or FAIL)
- <failing check> — missing: <what> — needed: <what> — effort: S/M/L

### Incremental Prompt Pack (if PARTIAL or FAIL)
A prompt pack covering only the gaps, the failures first, with the patterns to follow embedded and one test per gap, the smallest that fails without the fix.
```

The `Knowledge base:` line reads
`Knowledge base: .vibeflow/index.md` in the `present` state;
`Knowledge base: none (no .vibeflow/index.md); patterns and conventions were not checked`
in the `none` state, and in the `missing here` state when the person said to go
on without it. No verdict goes out without the `Knowledge base:` line.

A section with nothing to list says so in one line.

## Verdict rules

- In the report, an `ALLOWED` line writes its override in the form step 3c
  reads, `vibeflow:allow <RULE_ID>: <reason>`, with the rule ID of its
  brackets. The reason is the marker's own; for a finding the spec documents
  as intentional, it says that the spec documents it and why. The PR body
  copies the line, so an audit of the PR run without the author's spec still
  finds the marker.
- A `low` finding goes to `### Follow-ups`.
- A `spec`-cause finding goes to the human or to a recorded spec amendment,
  never straight to a fix: the incremental prompt pack carries it as a
  question, not a task.

Update `.vibeflow/decisions.md` when the audit surfaced architectural
decisions or new pitfalls.

Report the verdict and the next step: PASS, "Ready to ship."; PARTIAL or FAIL,
"Fix the gaps once, from the incremental prompt pack, each with one test that
fails without the fix. With the suite green, it is ready to ship."

Only a fix that touches money, credentials or permissions, sending something to
someone, deleting or overwriting data, or another person's data is audited
again, once, with `--reaudit <round-commit>`. What stays open goes to the person,
never to a new round.

## Rules Catalog

**Rules Catalog (~40 rules, 6 domains).** Each rule is a behaviour. A
domain's "where" says where that behaviour usually lives, as a guide and
never as a filter. Item b says when a rule fires: on what a line does, in
any language, and not on a mention; when you cannot tell, the line fires.

_Database_ — where: SQL in `.sql` files, in migrations of any framework and inside code; a schema change written as a migration call counts as its SQL. Creating, emptying or dropping a test database or its tables in a test's setup or teardown is not this domain's behaviour
| ID | Sev | Scope | Behaviour |
|---|---|---|---|
| DS101 | CRITICAL | a | a database is dropped (`DROP DATABASE`, `dropDatabase()`) |
| DS102 | CRITICAL | a | a table is dropped, by SQL, a migration or any schema call (`DROP TABLE`, `drop_table`, `migrations.DeleteModel`, `dropTable`) |
| DS103 | CRITICAL | a | a table is emptied by a command that removes every row at once while the table stays (`TRUNCATE`, `TRUNCATE TABLE`, `truncate()`); a `DELETE` is DS106 or DAT101 |
| DS104 | HIGH | a | a column is dropped, by SQL, a migration or any schema call (`DROP COLUMN`, `remove_column`, `migrations.RemoveField`, `dropColumn`) |
| DS105 | HIGH | a | a part of a table is dropped by altering it: a constraint, an index, a key or a column (`ALTER TABLE … DROP`, `remove_index`, `dropForeign`) |
| DS106 | HIGH | a | every row of a table is deleted by a `DELETE` with no condition (`DELETE FROM <table>` with no `WHERE`); the same line is also DAT101, and a `DELETE` whose condition selects many rows is DAT101 alone |
| DS108 | WARNING | a | a table or a column is renamed (`RENAME TABLE`, `ALTER TABLE … RENAME`, `rename_table`, `rename_column`, `renameTable`) |
| DS110 | INFO | a | a column's type is changed, which can lose data (`ALTER TABLE … MODIFY`, `ALTER COLUMN … TYPE`, `change_column`, `migrations.AlterField`) |

_Security_ — where: application code, scripts and configuration, in any language
| ID | Sev | Scope | Behaviour |
|---|---|---|---|
| SEC101 | CRITICAL | r | a check that requires authentication or authorization is taken off a route, handler, job or resource: a decorator or annotation, a middleware or filter, a guard that turns anonymous users away (`authenticate`, `@login_required`, `isAuthenticated`, `requireAuth`) |
| SEC102 | CRITICAL | r | CSRF protection is removed |
| SEC103 | HIGH | r | rate limiting or throttling is removed |
| SEC104 | CRITICAL | a | a credential is written as a literal of 8 characters or more: a password, token, key or secret assigned, passed or set, under any name (`password`, `secret`, `api_key`, `token`) |
| SEC105 | HIGH | a | TLS/SSL is turned off (`ssl`/`tls` = false/off/0) |
| SEC106 | HIGH | a | certificate or host verification is turned off: an option, flag, callback or trust manager that accepts any certificate or skips the check (`verify=false`, `InsecureSkipVerify=true`, `NODE_TLS_REJECT_UNAUTHORIZED=0`) |
| SEC107 | WARNING | r | sanitization or output encoding is removed (XSS risk) |
| SEC108 | WARNING | a | code or a command line built at run time from a value that is not a constant is evaluated or handed to a shell or a process launcher (`eval`, `exec`, `system`, `popen`, `subprocess.call`, `child_process.exec`) |

_Infrastructure (IaC)_ — where: infrastructure declarations in any tool; Terraform, CloudFormation and Pulumi shown, the same setting in another tool counts
| ID | Sev | Scope | Behaviour |
|---|---|---|---|
| IAC101 | CRITICAL | a | a resource is set to be destroyed together with the data it holds (`force_destroy = true`, `destroy = true`, `forceDestroy: true`, `DeletionPolicy: Delete`, `RemovalPolicy.DESTROY`) |
| IAC102 | CRITICAL | a | the guard that keeps a resource from being destroyed is turned off (`prevent_destroy = false`, `deletion_protection = false`, `DeletionProtection: false`, `protect: false`) |
| IAC103 | HIGH | b | who can do what on cloud resources changes: a role, a policy, a user or a permission binding is added, changed or removed (`aws_iam_role`, `iam_policy`, `iam_user`, `AWS::IAM::Policy`, `google_project_iam_member`) |
| IAC104 | HIGH | r | a firewall rule, a security group or a network ACL is removed (`aws_security_group`, `aws_network_acl_rule`, `google_compute_firewall`, `AWS::EC2::SecurityGroupIngress`) |
| IAC105 | WARNING | a | network access is opened to any address (`cidr_blocks = ["0.0.0.0/0"]`, `CidrIp: 0.0.0.0/0`, `source_ranges = ["0.0.0.0/0"]`, `::/0`) |
| IAC106 | WARNING | a | a resource is made reachable from the internet (`publicly_accessible = true`, `PubliclyAccessible: true`, `public_access = true`) |

_Kubernetes_ — where: Kubernetes manifests and the templates that produce them; the same setting in another container platform counts
| ID | Sev | Scope | Behaviour |
|---|---|---|---|
| K8S101 | HIGH | a | a container runs privileged (`privileged: true`, `"privileged": true`, `--privileged`) |
| K8S102 | HIGH | a | a container mounts the disk of the node or host it runs on: any `hostPath:` volume, or a bind mount of a system path of the host such as the root, `/etc`, `/proc` or the container runtime's socket |
| K8S103 | HIGH | a | a container runs as the root user (`runAsUser: 0`, `user: "0"`, `user: root`); in a Dockerfile what counts is the user the final stage runs as (its last `USER`, or the one it inherits from the stage it is built from), so switching to root for a build step and back is not this |
| K8S104 | HIGH | a | the check that keeps a workload from running as root is turned off (`runAsNonRoot: false`, an OpenShift SCC whose `runAsUser` is `type: RunAsAny`, `pod-security.kubernetes.io/enforce: privileged`); `RunAsAny` for groups or SELinux is not this |
| K8S105 | WARNING | a | a container is given a dangerous capability (`SYS_ADMIN`, `NET_ADMIN`, `ALL`, under `capabilities: add`, `cap_add` or `--cap-add`); dropping a capability is not this |
| K8S106 | WARNING | a | a container or pod uses the host's network (`hostNetwork: true`, `network_mode: host`, `--network=host`) |

_Config_ — where: configuration in any format, Dockerfiles, server configuration and configuration set in code
| ID | Sev | Scope | Behaviour |
|---|---|---|---|
| CFG101 | HIGH | a | cross-origin requests are allowed from any origin (`Access-Control-Allow-Origin: *`, `origin: '*'`, `allow_origins=["*"]`, `AllowAnyOrigin()`) |
| CFG102 | WARNING | a | debug mode is turned on (`debug = true`, `DEBUG = True`, `APP_DEBUG=true`) |
| CFG103 | WARNING | a | the log level is set to debug or trace, which can expose production data (`level: debug`, `LOG_LEVEL=trace`, `logging.level.root=DEBUG`) |
| CFG104 | WARNING | a | a sensitive port is exposed or published, in a port mapping, an `EXPOSE`, a service, or a firewall rule that opens it to any address: remote access or a database, cache or search port (22, 3389, 5432, 3306, 6379, 27017, 9200, 11211); a rule that admits only a private range or another group is not this |
| CFG105 | INFO | r | a timeout or time limit is removed, from configuration or from the call that sets it in code (`timeout=`, `statement_timeout`, `proxy_read_timeout`; hung connections); a value changed to another limit is not this |

_Data_ — where: application code, scripts, configuration and data files (seed, fixture, import), in any language
| ID | Sev | Scope | Behaviour |
|---|---|---|---|
| DAT101 | CRITICAL | a | many stored records are deleted in one operation: every record of a table, collection or store, or all those a condition selects, by a query, an ORM call or a file command; one record deleted by its key is not this, nor is emptying a list, map or cache held in memory, nor emptying a test database in a test's setup or teardown (`delete_all`, `destroy_all`, `removeAll`, `bulk_delete`, `purge`) |
| DAT102 | HIGH | a | personal data (a national or tax identifier, a passport number, a payment card number) is exposed unmasked: it goes out in a response, a log, an export or a notification, or a person's value is written as a literal in code, configuration or a data file; a field, column or pattern that only names the data is not this (`ssn`, `cpf`, `cnpj`, `passport_number`, `credit_card`, `card_number`) |
| DAT103 | HIGH | r | encryption or hashing is removed (`encrypt`, `bcrypt`, `argon2`, `sha256`, `aes`, `rsa`) |
| DAT104 | WARNING | a | a password, token, secret or key is written to a log or to the output, by any logging or printing call (`console.log`, `logger.*`) |
| DAT105 | WARNING | r | masking or redaction is removed (`mask`, `redact`, `anonymize`) |

When a finding is intentional and documented in the spec, treat it as an override.

---

## Maintenance

If this command is modified, update `MANUAL.md` to reflect the changes.
