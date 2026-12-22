# Consolidation mode: `--consolidate-hotfixes`

Scan `.vibeflow/hotfixes/*.md`. No directory or no docs → report "No hotfix
docs to consolidate." and stop.

For each doc, re-execute only what the doc itself carries — its 2–4 binary `DoD` checks and the regression test at the
`Regression` section's `test:` path — against the current code, and classify
from those results:

- `regressed` — a `DoD` check or the regression test broke. Each regressed
  doc is a gap that feeds the incremental prompt pack.
- `promote` — everything green plus a signal not every doc carries: a
  `Deviations` entry pointing at structural follow-up (named debt that asks
  for a spec), or evidence in the doc itself that the fix introduced
  permanent new behavior deserving a first-class contract — a `Preservation`
  property describing behavior that did not exist before the fix, for
  example, not the mere presence of the section. The output is a gen-spec
  entry stub, not a spec: the user decides.
- `still-holds` — everything green, no promote signals: the fix stands.

Classification silences nothing: docs with `reproduction` below `real` or
`status: partial` enter the priority-debt list even when green; docs with
`status: halted(...)` have no fix to re-execute and enter the same list
with their resume instruction — a filled `test:` path names the red oracle
the HALT left in the suite, and the entry records its current state.
`Deviations` entries, deferred findings included, go to the report as listed
debt.

Per-doc classification, no PASS/PARTIAL/FAIL verdict. Save the report to
`.vibeflow/audits/<YYYY-MM-DD>-hotfix-consolidation.md`:

```
## Hotfix Consolidation

- <file> — still-holds | promote | regressed — <half-line evidence>

### Priority debt
- <file> — <reproduction below real | status: partial | halted(<condition>)> — <next step>

### Deviations / deferred
- <file> — <the entry>

### Promote stubs
- <file> → gen-spec entry stub: <the permanent behavior, in 1–2 lines>

### Incremental Prompt Pack
A focused pack covering only the regressed docs.
```

Sections with nothing to list are omitted.
