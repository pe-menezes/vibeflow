# Spec: Optional due date on tasks

> Source: feature description given by the user on 2026-12-21 ("the request" below)
> Budget: 4 files (project limit: ≤ 4)

## Objective

A task can be created with an optional due date, a calendar day such as `2026-03-10`, and a day that does not exist is refused with nothing saved.

## Context

A task is `{ id, title, notes, done }` today; nothing in the project handles dates. `createTask` ignores fields it does not know, so a `dueDate` passed now is dropped while the call returns `ok`.

`Date` alone cannot do the check. On this project's Node (v22), `new Date('2026-02-30')` returns 2 March instead of an invalid date.

## Definition of Done

1. `createTask` accepts an existing day and refuses anything else — new tests in `test/createTask.test.js` pass.
   Scenarios:
   WHEN `dueDate` is `'2026-03-10'` THE SYSTEM SHALL return `ok` with `data.dueDate` equal to `'2026-03-10'`
   WHEN `dueDate` is `'2026-02-30'` THE SYSTEM SHALL return `INVALID_INPUT`
   WHEN `dueDate` is present and is not a string THE SYSTEM SHALL return `INVALID_INPUT`
   Rules:
   - R1 For every string given as `dueDate`, `createTask` accepts it if and only if the whole string is four digits, a hyphen, two digits, a hyphen and two digits, and it names a year, month and day that exist in the Gregorian calendar. The edges are the empty string, month 00 and 13, day 00, the last day of each month and the day after it, 29 February in leap and non-leap years (century years included), and spaces or a time around a valid day.
     Source: the request, "a calendar day, written like 2026-03-10" and "A day that does not exist, such as 2026-02-30, has to be refused"
     Limits: does not compare the day with today, so a past day is accepted; says nothing about whether year 0000 exists, or about calendars used before the Gregorian one
2. A refused due date saves nothing — a new test in `test/createTask.test.js` passes, comparing `listTasks()` before and after the call.
   Rules:
   - R2 For every `createTask` call refused because of its `dueDate`, the stored tasks are the same before and after the call, whether the store was empty or already held tasks.
     Source: the request, "nothing is saved in that case"
     Limits: covers `createTask` only; says nothing about calls refused for another reason
3. The due date is optional — a new test in `test/createTask.test.js` passes, and the three existing `createTask` tests pass unchanged.
   Scenarios:
   WHEN `dueDate` is absent or `undefined` THE SYSTEM SHALL create the task with `data.dueDate` equal to `null`
4. Updating a task keeps its due date — a new test in `test/updateTask.test.js` passes, with no change to `src/services/updateTask.js`.
   Scenarios:
   WHEN a task with a due date has its title or `done` updated THE SYSTEM SHALL return it with the same `dueDate`
5. The full suite passes with `npm test`.
6. Craftsmanship: no violation of the Don'ts in `.vibeflow/conventions.md`. In particular, no validation in `src/store.js`, no schema type that `assertShape` does not implement, `reset()` first in every new test, and no new dependency.

## Scope

- `src/validate.js`: a new named export, `isCalendarDay(value)`, that returns a boolean.
- `src/services/createTask.js`: accept, check and store `dueDate`.
- `test/createTask.test.js`: tests for checks 1 to 3.
- `test/updateTask.test.js`: test for check 4.

## Anti-scope

- Setting, changing or clearing the due date in `updateTask`. This is the natural next spec: it takes two more changes (service and tests) that do not fit this budget, and the request does not say how a date would be cleared.
- Filtering or sorting by due date in `listTasks`; overdue status, reminders and recurrence.
- Refusing past days.
- Time of day, time zones, and any other written form (`10/03/2026`, `2026-3-10`).
- Existing debt: blank titles in `updateTask`, the repeated `try/catch`, stored objects returned without a copy.

## Technical Decisions

- **Store the string as given, not a `Date`.** A `Date` is an instant, so its day changes with the time zone. The string is already the calendar day and sorts correctly as text. The cost is that callers convert it if they need date arithmetic.
- **Check the form first, then the day.** A regular expression anchored at both ends checks the form. The day is then built in UTC and must read back as the same string, which rejects the rollover shown in Context. `Date` also has an invalid result, for example for month 13: `toISOString()` throws on it, so test validity before reading it back. Do not use local-time getters or `Date.UTC(year, ...)`, which maps years 0 to 99 to 1900 to 1999.
- **Split type and value.** `dueDate: 'string?'` goes in the `assertShape` schema. The calendar check is a value rule in the service, after the guard, returning `fail('INVALID_INPUT', ...)`. A new `'date?'` schema type would also work, but the project keeps value rules out of the shape guard.
- **Put the helper in `src/validate.js`.** The later `updateTask` spec needs the same rule, and copying it would repeat the blank-title divergence. A separate file would exceed the budget.
- **No due date is stored as `null`.** Every record keeps the same fields. As input, `null` is refused, as `'string?'` already does for `notes`.
- **Check before `nextId()`**, so a refused call touches neither the tasks nor the id counter.

## Applicable Patterns

- `patterns/input-validation.md`: the guard, and shape versus value rules.
- `patterns/service-operation.md`: order of steps, envelope, message style.
- `patterns/store-access.md`: complete records in `put`; the record becomes `{ id, title, notes, done, dueDate }`.
- `patterns/service-tests.md`: test structure and names.

No new pattern is introduced.

Documents to read: 5 (388 lines): .vibeflow/conventions.md and the pattern docs listed above

## Risks

- **A nonexistent day rolls over and is accepted.** Mitigation: the read-back comparison, and the month-end and leap-year edges in R1.
- **The result depends on the machine's time zone.** Mitigation: UTC only, and the stored value is the original string.
- **`updateTask({ id, done, dueDate })` returns `ok` and ignores the date**, as it does with any unknown field. Accepted until the follow-up spec; report it when delivering.
- **The test oracle repeats the implementation's bug.** Mitigation: the tests for R1 take the expected answer from a table of month lengths and the leap-year rule, not from `Date`.

Risk code:
- `src/validate.js`, `isCalendarDay`: date and time boundaries
- `src/services/createTask.js`, `createTask`: the due date check that comes before `nextId()` and `put()`
