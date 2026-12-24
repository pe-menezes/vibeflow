# Re-audit mode: `--reaudit <round-commit>`

The steps and sections named here are the audit workflow's. `<kit>` is the loop kit's folder, the parent of the folder that holds this file.

Here `<n>` is the fix round (the briefing's number; standalone, one more than
the re-audit reports already there).

1. Read the audit report, its open findings and, when there is one, the fix
   round's section of the progress file.
2. Build the package from the round commit, so it holds the fix diff only:
   `node <kit>/scripts/review-package.mjs <project root> <round-commit> <out>`,
   into `.vibeflow/reviews/<feature>-<part>-round-<n>.md`. When the script cannot run, `git diff --no-textconv --no-ext-diff <round-commit>` stands in for it. The empty-package rule of
   step 1 applies.
3. The Critical Gate runs on the fix diff first, with its stop of step 4;
   then run the suite and the audit's probes. A failing test runs again on
   the first audit's `Base:`, never a round commit (step 4).
4. The re-audit closes or keeps each open finding with its proof (the test,
   the sabotage that now dies, the line), and looks for new defects in the fix
   diff only, with cause `fix` when the fix introduced them. A probe still under its skip or expected-failure marker is no proof that its finding closed: run it without the marker, and the finding closes only when it passes. It appends its
   new probes to the audit's probe file (a new file after the pruning). A standalone re-audit follows the
   `--probes` rule of a standalone audit. Before the first sabotage or probe,
   read `<kit>/audit/sabotage-and-probes.md` whole.
5. Do a full audit only when the fix left the findings' scope, saying why
   (it changed code no finding pointed at).

Save the report as `<feature>-<part>-reaudit-<n>.md` in `.vibeflow/audits/`
(a standalone audit: `<feature-slug>-reaudit-<n>.md`), with `Round: reaudit <n>`,
the same header, its read receipt listing what this re-audit itself read by
the receipt rule of step 2, the stage
rule with five stages (`1/5 package`, `2/5 critical-gate`, `3/5 tests`,
`4/5 findings`, `5/5 new defects`) and the same verdict table. Carry the previous report's
`### Rules` and `### Probes` lines into the new one, updated for what you re-checked.
When a test other than the probe catches its defect, the probe's line becomes `catch: none`.
