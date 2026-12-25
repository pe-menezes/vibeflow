# PR body

The body of the pull request that ends a loop in company mode (`orchestrator.md`, "Ending: company mode"). The reviewer reads the proof before the diff, so every section is filled from a file the loop wrote, never from memory: the ledger (`.vibeflow/loop/<feature>.md`), the audit and re-audit reports (`.vibeflow/audits/`) and the progress files (`.vibeflow/progress/`). Each section's comment names its source and is deleted when the section is filled. A section with nothing to list says so in one line (`None.`), so the reviewer can tell an empty section from a forgotten one. Findings and `Decision:` lines are copied in their own format, word for word. The Critical Gate lines of each part's last report are copied word for word as well, and so is every `ALLOWED` line of the part's earlier reports (its audit report and the re-audits before the last) that the last report does not repeat, because an `ALLOWED` line carries the `vibeflow:allow <RULE_ID>: <reason>` marker, and that marker in the PR body is what an audit of the PR reads to resolve the finding without the author's spec. The `Knowledge base:` line under "Verdict per part" is copied from the audit reports, word for word. In the `none` state the `Knowledge base:` line is required, because a PASS without patterns and conventions reads like any other PASS.

```markdown
## Summary

<!-- from: the spec and the ledger's state -->
<one paragraph: what the feature does, the spec it implements, the number of parts>

## Verdict per part

<!-- from: the ledger's rounds table and the last audit or re-audit report of each part, its verdict as it came: a part that ended with accepted findings is not a PASS; the Knowledge base line from the header of those reports -->
Knowledge base: .vibeflow/index.md | none (no .vibeflow/index.md); patterns and conventions were not checked

| Part | Verdict | Rounds | Last report | Round commit |
|---|---|---|---|---|
| <n> | <PASS, or PARTIAL or FAIL with <k> accepted findings> | <audit, fix 1, reaudit 1> | <path> | <sha> |

## Definition of Done

<!-- from: each part's last audit or re-audit report, its DoD Checklist -->
- [x] <part>.<check>: <the check> — evidence: <a test in the PR at its current path, file:line, or command and its result; never a removed probe>

## Findings

<!-- from: the Findings sections of every audit and re-audit report, and the ledger's `Triage:` lines and follow-ups; a finding under Accepted is not repeated under Open -->
**Open**
- [<id>] <severity> · <cause> · confidence <level> — <what> — evidence: <...> — probe: <...> (or "None.")

**Accepted**
- [<id>] <severity> · <cause> — <what> — <limit | follow-up> — <the reason of its `Triage:` line>

**Closed**
- [<id>] <severity> · <cause> — <what> — closed by <fix round and commit, or closed-by-probe>

**Follow-ups**
- [<id>] low · <cause> — <what> — in the ledger's follow-ups

## Rules

<!-- from: the ### Rules section of each part's last audit or re-audit report: one table row per rule line with its mutant counts; a rule line whose mutants were not run and the line of a property written before Rules: are copied below the table as they are, each led by its part, as the table rows are -->
| Rule | Test | Sabotage case | Mutants killed | Mutants survived |
|---|---|---|---|---|
| <part>.R<n> | <test> | <case, missing, or n/a (example tests)> | <killed> | <survived> (<finding ids>) |

- <part>.R<n> — <test> — sabotage case: <case | missing | n/a (example tests)> — mutants: not run (<why>)
- <part>.property (written before `Rules:`, no id) — <test> — checked as a DoD criterion

("The spec has no rules." when the spec has no rules, or "No rules in scope." when it has rules and none are in scope across the parts.)

## Rule book

<!-- only with the rule book on; without it, this section leaves the body. from: the reply that "In implement" of rule-book.md asks for at the ending, and the ### Rule book section of each part's last report -->
- entered: <id> <title>
- changed or left: <id> — <its `Decision:`, word for word>
- stayed out: <id> — <no approval, no proof yet, or the finding that says the code breaks it>
- old rules reached and kept: <n>; <id> — <undecided, already broken, or not checked and why>

## Probes

<!-- from: the Probes sections of the reports, and check-probes.mjs before the PR; only probes in the PR, each at its current path -->
- <path::case> — contract: <...> — regression: <...> — missed by the implementer's tests because: <...> — catch: <...>
- removed before the PR: <n> of this feature (no catch, state, or duplicate)
- removed, already on the default branch: <path::case> — <pins state | duplicates <test>>

## Sabotage

<!-- from: the Sabotage sections of the reports -->
- <file:line> — <the wrong change> — killed by <test> | survived → <finding id and how it was closed>

## Critical Gate

<!-- from: the Critical Gate section of each part's last report, and every ALLOWED line of the part's earlier audit and re-audit reports that the last report does not repeat -->
- <part>: each line of the last report's Critical Gate section and each ALLOWED line of the part's earlier reports that it does not repeat, word for word, or Critical Gate clean when there is no finding line to copy

## Commands

<!-- from: Suite, Types and Perimeter: the ledger's `Check:` lines, written by each outside check as it ran; CI-environment suite: the ledger's line from step 2 of the ending; PR checks: watch-pr.mjs's output in `-pr-checks.txt` next to this body in `.vibeflow/reviews/`, added with `gh pr edit` after the watch ends with exit 0, 1, 2 or 3; `not watched: opened by hand`: the ledger's `Ending: by hand` line, written with or without an `origin` remote, and nothing edits the PR afterwards; `not watched: watch-pr.mjs exit` and the code: the ledger's `Ending: checks not watched` line, with the code and the error line it carries -->
| Check | Command | Result |
|---|---|---|
| Suite | <command> | <passed / failed / skipped, counts> |
| Types | <command, or "no type checker"> | <result> |
| Perimeter | <perimeter.mjs command> | <exit and files outside> |
| CI-environment suite | <image, network off, clone depth, command> | <result, or not possible: why, or no CI in this repository> |
| PR checks | watch-pr.mjs | <result, or skipped: no CI, or skipped: the CI does not run on this PR, or not watched: watch-pr.mjs exit <code> (<its error line>), or not watched: opened by hand> |

## Decisions

<!-- from: the ledger's Decision: lines, copied word for word -->
- Decision: <what> — why: <reason> — cost if wrong: <cost>

## Follow-ups

<!-- from: the ledger's follow-ups and the reports' Follow-ups sections -->
- <the follow-up work this feature leaves, one item per line>
```
