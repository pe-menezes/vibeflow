## Audit Report: task-due-date

Independence: fresh session
Round: audit
Stage: final
Review package: .vibeflow/reviews/task-due-date-round-0.md
Base: 47668397491b138d8826ab3494857a5e424fafce
Knowledge base: .vibeflow/index.md
Read in full: 5 of 5
- .vibeflow/conventions.md (45 lines)
- .vibeflow/patterns/input-validation.md (84 lines)
- .vibeflow/patterns/service-operation.md (105 lines)
- .vibeflow/patterns/store-access.md (82 lines)
- .vibeflow/patterns/service-tests.md (67 lines)
Not read whole: none

**Verdict: PASS**
Rows applied: none

This report replaces an earlier PARTIAL one at the same path. That one had two open risk-gaps: no test failed without the `^` anchor, and none failed without the UTC `Z`. Since then `test/createTask.test.js` gained two malformed strings and a time zone test, and both gaps are closed. `src/` is byte-identical to what the earlier audit read.

### Tests
Command: npm test
Result: 15 passed, 0 failed; already existed: none
Also run with `TZ` set to UTC, Asia/Tokyo and Pacific/Apia: 15 passed in each.

### DoD Checklist
- [x] Check 1 — `src/services/createTask.js:7,19-21` and `src/validate.js:32-38`; tests at `test/createTask.test.js:29,36,45,64,97` pass.
- [x] Check 2 — `test/createTask.test.js:115` compares `listTasks()` before and after each refused call, with an empty store and with one task held, and checks that no id was used up.
- [x] Check 3 — `test/createTask.test.js:133` covers absent and `undefined`; the three existing tests are unchanged and pass.
- [x] Check 4 — `test/updateTask.test.js:22` covers `done` and title; `src/services/updateTask.js` is not in the diff.
- [x] Check 5 — `npm test`: 15 of 15.
- [x] Check 6 — `src/store.js` and `package.json` untouched; only `'string'` and `'string?'` in the schema (`createTask.js:7`); `reset()` first in all eight new tests.

### Pattern Compliance
- [x] .vibeflow/conventions.md — follows correctly. Evidence: named inline export (`validate.js:32`), import order (`createTask.js:1-3`), `??` for the default (`createTask.js:28`), a comment that says why in the shared module and none in the service.
- [x] .vibeflow/patterns/input-validation.md — follows correctly. Evidence: type in the schema (`createTask.js:7`), value rule after the guard (`createTask.js:19`), known fields picked by name (`createTask.js:23-29`).
- [x] .vibeflow/patterns/service-operation.md — follows correctly. Evidence: guard, value rules, store, `ok` in order (`createTask.js:6-31`); existing code `INVALID_INPUT` reused; message with no final period, its capitals being the field name and the notation `YYYY-MM-DD`.
- [x] .vibeflow/patterns/store-access.md — follows correctly. Evidence: complete record with `dueDate`, as the spec defines it (`createTask.js:23-29`).
- [x] .vibeflow/patterns/service-tests.md — follows correctly. Evidence: flat tests named `<service> <behavior>`, seeded through `createTask`, no assertion on `error.message` (`createTask.test.js:29-140`, `updateTask.test.js:22-32`).

### Convention Violations (if any)
None.

### Scope
Files: 4 of a budget of 4 (spec Budget field)
Anti-scope: due date in `updateTask` — not done
Anti-scope: filter, sort, overdue, reminders, recurrence — not done
Anti-scope: refusing past days — not done
Anti-scope: time of day, time zones, other written forms — not done (the time zone test only proves that the zone does not matter)
Anti-scope: existing debt — not done

### Critical Gate
Left out of the package: none
Scanned: 4 of 4 changed file(s); not scanned: none
Clean — no destructive operations detected.

### Findings
- [F1] low · proof · confidence high — three checks are redundant, so removing any one alone fails no test: the `$` anchor (the read-back refuses every longer string), and the `typeof` in `isCalendarDay` and `dueDate: 'string?'` in the schema, which cover for each other (removing both fails a test). No `createTask` call behaves differently without one of them; `isCalendarDay` called directly with `['2026-03-10']` would, but nothing does that — evidence: src/validate.js:33, src/services/createTask.js:7 — probe: report only
- [F2] low · spec · confidence high — the knowledge base still describes a task as `{ id, title, notes, done }`; the spec did not list that update — evidence: .vibeflow/index.md:10, .vibeflow/patterns/store-access.md:48 — probe: report only

### Risk proof
Checked by reading, then confirmed by changing disposable copies in the session's scratch folder, outside the project. No project source file was altered.
- src/validate.js:33 — start anchor `^` — "createTask rejects a due date in any other written form (R1)"
- src/validate.js:33 — written form as a whole — same test
- src/validate.js:33 — end anchor `$` — redundant with the read-back at line 37 → F1
- src/validate.js:33 — `typeof`, with the schema at src/services/createTask.js:7 — "createTask rejects a due date that is not a string" fails when both are removed → F1
- src/validate.js:36 — UTC — "createTask accepts the same days in any time zone (R1)", which fails without the `Z` even on a machine in UTC
- src/validate.js:37 — invalid `Date` — "createTask accepts a due date only when the day exists (R1)"
- src/validate.js:37 — read-back against rollover — same R1 test
- src/services/createTask.js:19 — check before `nextId()` and `put()` — "createTask saves nothing when the due date is refused (R2)"; fails when the check moves after either one
- src/services/createTask.js:19 — `!== undefined`, so the empty string is refused — both the written-form test and the R2 test

### Rules
- R1 — test/createTask.test.js:45, :64 and :97 — sabotage case: n/a (example tests) — mutants: not run (standalone audit without `--probes`)
- R2 — test/createTask.test.js:115 — sabotage case: n/a (example tests) — mutants: not run (standalone audit without `--probes`)
Expected answers for R1 come from a table of month lengths, not from `Date`. The project has no property-testing library.

### Sabotage
Sabotage: skipped (standalone audit; --probes runs it)

### Probes
No probe case to propose: every scenario tried held, and the tests already cover the guards that matter.
- state check (report only): `isCalendarDay` against an independent month table, years 0001 to 9999, months 00 to 13, days 00 to 32, in UTC, Asia/Tokyo, America/Sao_Paulo and Pacific/Apia — 4,619,538 strings per zone, 0 mismatches
- state check (report only): 11 other values, including a trailing `\r`, U+2028, a null character, Arabic digits, a `String` object, a symbol and a BigInt — all refused, nothing stored
- state check (report only): without `$`, the 56 longer strings that could match the read-back (all prefixes of the ISO text of four days, in two zones) — none accepted
- state check (report only): `0000-01-01` and a past day are accepted — R1 leaves both open
- state check (report only): `updateTask` with a `dueDate` returns `ok` and keeps the old date — accepted in the spec's Risks, to be mentioned at delivery

### Follow-ups
- F1 — no action needed; add a direct test of `isCalendarDay` when `updateTask` starts using it
- F2 — run `analyze` after the merge to refresh the task shape
