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

**Verdict: PARTIAL**
Rows applied: an open `defect` or `risk-gap` (F1, F2)

The code is correct in every scenario tried. Two guards in the date check have no test that would fail if they were removed.

### Tests
Command: npm test
Result: 14 passed, 0 failed; already existed: none

### DoD Checklist
- [x] Check 1 — `src/services/createTask.js:7,19-21` and `src/validate.js:32-38`; tests at `test/createTask.test.js:29,36,45,64` pass. The proof of R1 has two gaps (F1, F2); the behavior itself holds.
- [x] Check 2 — `test/createTask.test.js:95` compares `listTasks()` before and after each refused call, with an empty store and with one task held, and also checks that no id was used up.
- [x] Check 3 — `test/createTask.test.js:113` covers absent and `undefined`; the three existing tests are unchanged and pass.
- [x] Check 4 — `test/updateTask.test.js:22` covers `done` and title; `src/services/updateTask.js` is not in the diff.
- [x] Check 5 — `npm test`: 14 of 14.
- [x] Check 6 — `src/store.js` untouched; only `'string'` and `'string?'` in the schema (`createTask.js:7`); `reset()` first in all seven new tests; `package.json` untouched.

### Pattern Compliance
- [x] .vibeflow/conventions.md — follows correctly. Evidence: named inline export (`validate.js:32`), import order (`createTask.js:1-3`), `??` for the default (`createTask.js:28`), a comment that says why in the shared module and none in the service.
- [x] .vibeflow/patterns/input-validation.md — follows correctly. Evidence: type in the schema (`createTask.js:7`), value rule after the guard (`createTask.js:19`), known fields picked by name (`createTask.js:23-29`).
- [x] .vibeflow/patterns/service-operation.md — follows correctly. Evidence: guard, value rules, store, `ok` in order (`createTask.js:6-31`); existing code `INVALID_INPUT` reused; message with no final period, its capitals being the field name and the notation `YYYY-MM-DD`.
- [x] .vibeflow/patterns/store-access.md — follows correctly. Evidence: complete record with `dueDate`, as the spec defines it (`createTask.js:23-29`).
- [x] .vibeflow/patterns/service-tests.md — follows correctly. Evidence: flat tests named `<service> <behavior>`, seeded through `createTask`, no assertion on `error.message` (`createTask.test.js:29-120`, `updateTask.test.js:22-32`).

### Convention Violations (if any)
None.

### Scope
Files: 4 of a budget of 4 (spec Budget field)
Anti-scope: due date in `updateTask` — not done
Anti-scope: filter, sort, overdue, reminders, recurrence — not done
Anti-scope: refusing past days — not done
Anti-scope: time of day, time zones, other written forms — not done
Anti-scope: existing debt — not done

### Critical Gate
Left out of the package: none
Scanned: 4 of 4 changed file(s); not scanned: none
Clean — no destructive operations detected.

### Findings
- [F1] risk-gap · proof · confidence high — no test fails if the `^` anchor of the date regex is removed; `+012026-03-10` and `-002026-03-10`, which R1 refuses, would then be accepted. The current list only has `+002026-03-10`, which the read-back rejects anyway — evidence: src/validate.js:33, test/createTask.test.js:79 — probe: report only
- [F2] risk-gap · proof · confidence high — no test sets a time zone, so the UTC guard is only proven on machines east of UTC. Without the `Z`, the suite still passes in UTC and on this machine (UTC-3), and fails in Asia/Tokyo, where valid days would be refused — evidence: src/validate.js:36 — probe: report only
- [F3] low · proof · confidence high — the type check in `isCalendarDay` and `dueDate: 'string?'` in the schema cover for each other: removing either alone fails no test, removing both does. The refusal of non-strings is proven; the overlap is harmless and useful to the planned `updateTask` spec — evidence: src/validate.js:33, src/services/createTask.js:7 — probe: report only
- [F4] low · spec · confidence high — `.vibeflow/index.md` and `patterns/store-access.md` still describe a task as `{ id, title, notes, done }`; the spec did not list that update — evidence: .vibeflow/index.md, .vibeflow/patterns/store-access.md:48 — probe: report only

### Risk proof
How it was checked: by reading, then confirmed by changing disposable copies in the session's scratch folder, outside the project. No project source file was altered.
- src/validate.js:33 — start anchor `^` — none → F1
- src/validate.js:33 — written form (short values such as `2026-03`) — "createTask rejects a due date in any other written form (R1)"
- src/validate.js:33 — end anchor `$` — no effect of its own: the read-back at line 37 already refuses any longer string
- src/validate.js:33 — not a string — "createTask rejects a due date that is not a string", together with the schema (F3)
- src/validate.js:36 — UTC — none on a machine at or west of UTC → F2
- src/validate.js:37 — invalid `Date` — "createTask accepts a due date only when the day exists (R1)"
- src/validate.js:37 — read-back against rollover — same R1 test
- src/services/createTask.js:19 — check before `nextId()` and `put()` — "createTask saves nothing when the due date is refused (R2)"; the empty string is covered there too

### Rules
- R1 — test/createTask.test.js:45 and :64 — sabotage case: n/a (example tests) — mutants: not run (standalone audit without `--probes`); F1 and F2 are open against it
- R2 — test/createTask.test.js:95 — sabotage case: n/a (example tests) — mutants: not run (standalone audit without `--probes`)
Expected answers for R1 come from a table of month lengths, not from `Date`. The project has no property-testing library.

### Sabotage
Sabotage: skipped (standalone audit; --probes runs it)

### Probes
Both cases below pass on the current code, and each fails on a copy with its guard removed.
- would write (standalone, no `--probes`): test/createTask.test.js::createTask rejects a due date with a signed six-digit year (R1) — contract: R1, the whole string has the form — regression: `^` lost while editing the regex — missed by the implementer's tests because: the year in `+002026` reads back as `2026`, so another guard refuses it
- would write (standalone, no `--probes`): test/createTask.test.js::createTask accepts the same days in any time zone (R1) — contract: R1 holds on any machine — regression: `Z` dropped or local getters used — missed by the implementer's tests because: they run only in the machine's own zone

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTask } from '../src/services/createTask.js';
import { reset } from '../src/store.js';

test('createTask rejects a due date with a signed six-digit year (R1)', () => {
  reset();
  for (const dueDate of ['+012026-03-10', '-002026-03-10']) {
    const result = createTask({ title: 'ship it', dueDate });
    assert.equal(result.ok, false, dueDate);
    assert.equal(result.error.code, 'INVALID_INPUT');
  }
});

test('createTask accepts the same days in any time zone (R1)', () => {
  reset();
  const original = process.env.TZ;
  try {
    for (const zone of ['UTC', 'Asia/Tokyo', 'America/Sao_Paulo']) {
      process.env.TZ = zone;
      assert.equal(createTask({ title: 'ship it', dueDate: '2026-03-10' }).ok, true, zone);
      assert.equal(createTask({ title: 'ship it', dueDate: '2026-02-30' }).ok, false, zone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
```

- state check (report only): `isCalendarDay` against an independent month table, years 0001 to 9999, months 00 to 13, days 00 to 32, in UTC, Asia/Tokyo, America/Sao_Paulo and Pacific/Apia — 4,619,538 strings per zone, 0 mismatches
- state check (report only): 10 other values, including a trailing `\r`, U+2028, Arabic digits and a `String` object — all refused
- state check (report only): `0000-01-01` is accepted — R1 leaves year 0000 open
- state check (report only): `updateTask` with a `dueDate` returns `ok` and ignores it — accepted in the spec's Risks, to be mentioned at delivery

### Follow-ups
- F3 — no action needed now; add a direct test of `isCalendarDay` if a second caller appears
- F4 — run `analyze` after the merge to refresh the task shape

### Gaps (if PARTIAL or FAIL)
- F1 — missing: a case that only `^` refuses — needed: two strings in the malformed list — effort: S
- F2 — missing: a test in more than one time zone — needed: one test — effort: S

### Incremental Prompt Pack (if PARTIAL or FAIL)
Goal: close F1 and F2 in `test/createTask.test.js`. Do not change `src/`: the code is correct.

1. F1: in "createTask rejects a due date in any other written form (R1)", add `'+012026-03-10'` and `'-002026-03-10'` to `malformed`.
2. F2: add the test "createTask accepts the same days in any time zone (R1)" from Probes above. Restore `process.env.TZ` in `finally`.

Patterns: `node:test` and `node:assert/strict` only; `reset()` is the first line of every test; flat tests named `<service> <behavior in present tense>`; assert `result.ok` first, then `error.code`, never `error.message`; 2-space indent, single quotes, semicolons, trailing commas.

Done when: `npm test` passes; removing `^` at `src/validate.js:33` makes test 1 fail; removing `Z` at `src/validate.js:36` makes test 2 fail. Undo both changes afterwards. The four-file budget is unchanged.
