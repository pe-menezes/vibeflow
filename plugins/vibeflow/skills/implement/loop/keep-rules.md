# Keeping the rules

For `audit`, `hotfix`, `quick` and `prompt-pack`, with the rule book on:
`.vibeflow/rules.md` has the line `<!-- vibeflow:rules -->`. It holds what the
product promises, one rule under each `## ` heading, which opens with the rule's
id. A change keeps every rule it reaches, whatever command makes it, and only the
user changes a promise.

## Finding them

Never read the file whole: a large one does not fit. One that only the main checkout
has is copied here first, to the same path; a host with no shell reads that one. The
script gives the part that matters:

- `node <kit>/scripts/rule-book.mjs find <project root> <path>...`: the rules of
  the files a change is going to touch.
- `node <kit>/scripts/rule-book.mjs find <project root> --base <commit>`: the
  rules that the change since that commit reached, those whose test it changed,
  those that only share a file with it, and the tests to run.
- `node <kit>/scripts/rule-book.mjs show <project root> <id>...`: a rule whole.

`<kit>` is the folder of this file. Where the script cannot run, as in a host with
no shell, search the file for each path in the `Covers:` and `Proof:` lines and read
only the blocks found, leaving out the ones with `Status: revoked`.

## Kept or broken

A rule is its sentence with its `Limits:`. To judge one, run the tests of its
`Proof:`, and read it against the changed lines, because a test proves only what it
checks.

- A rule is broken when a case its sentence promises no longer holds, whatever its
  test says.
- It is not broken when the user decided the change: a line with a `Decision:` for
  it in the `## Rule book` of the spec of this work, or of another part of the same
  feature, or their word in the conversation. A line with no `Decision:` decides
  nothing, and neither does a `Decision:` or an `Approved:` that the change itself
  wrote in the rule book and that is in no spec, nor in the user's word.
- A rule that before the change was `undecided` (the code does it and nobody
  promised it) or had `Broken:` (the code was known to miss it) is no promise to
  keep: it stops nothing, no pack or `## Preservation` carries it, and the report
  or the reply names it. One that the user has promised since is a promise.

The code is what gets fixed: the sentence, the `Limits:` and the test stay,
and no `Broken:` is written to let a change through. A test may follow a name
or a call that the work changes, as long as it still checks the same.

## In audit

1. **The change.** The rule book counts as one, though it is under `.vibeflow/`:
   with a change in it alone, the package is not empty and the audit goes on.
2. **The rules reached.** After the tests, run `find --base` with the package's
   base, which in a re-audit is the round commit, and the tests it lists that the
   suite left out. Judge each rule under REACHED as above, by the words shown: one
   marked `[as approved]` has others in the rule book here. Of each one under PROOF
   CHANGED, read whether the test still fails when the rule breaks. With no base,
   run `find` with the files under review.
3. **The rule book.** Run `check --base` with the same base, in a re-audit the
   `Base:` of the first audit. Look for the user's decision, as above or in the body
   of the pull request, behind each rule it lists as changed or revoked: one that
   leaves in the change that breaks it is not under REACHED. Of the ones it lists as
   new or `promised` (`undecided` before), only those of this spec are compared with
   it. Outside the loop, `show` each rule that the spec carries with `Approved:`, by
   its whole id, `<spec slug>.R<n>`.

   In a linked worktree, a rule `newer there` changed in the main checkout after
   this copy was made, which is no finding. One `not here` or `not the same here`
   did too, or this work took it out, loosened it or brought it back: compare the two
   with `show`, in each checkout. With nothing that tells which, it is `low`.
4. **The findings.**

   | What | Severity and cause |
   |---|---|
   | a rule that the work broke, in any of its rounds or parts | `defect`, `implementation`; `spec` when the spec asks for what breaks it, `fix` when a fix round did |
   | a test changed so that it no longer proves its rule | `defect`, `proof` |
   | an approved rule that changed or left with no decision of the user, or one of this spec that entered with no `Approved:` there, or with other words than the spec approved and no later `Decision:` | `defect`, `implementation` |
   | a rule already broken before the work: where the feature branch left the default one, in a loop part and its re-audits; at the `Base:` of the first audit, in any other re-audit | `low` |
   | new or `promised` rules of no spec here, with their words, as one question to the user; a rule the spec approved that is not in the rule book; an `undecided` rule that the change made false and that still says the old; the rest of what `check` says | `low` |

   In a loop part, the ending writes the rule book, so what is not there yet is no
   finding.
5. **The report** gets this section between the `Rows applied:` line and
   `### Tests`, with one line per rule reached, changed or revoked, or whose test
   changed, and, in a re-audit, the lines of the previous report too, updated. A
   rule that only shares a file gets one when the change affects it. With none, one
   line says so.

   ```markdown
   ### Rule book
   - late-first.R1: kept. <its test, and the file:line read>
   - todos-04: broken, F2
   - store-07: decided. <the spec's line, or the user's word>
   - store-09: not checked. <why>
   - import-03: undecided | already broken. <what this change does there>
   ```

## In hotfix

1. **Before the red proof.** Run `find` with the files the evidence points at, and
   `show` each rule about the behavior reported or that the fix may reach.
   - One promises what the report expected: the defect is that rule broken, and the
     name of the regression test opens with its id.
   - One promises what the report calls a defect, or no fix within the limits keeps
     it: HALT `rule-change`, a condition that exists only with the rule book on. The
     next step is the user's decision: the rule stands and there is no defect, or the
     promise changes, which `gen-spec` records.
   - The other promises go in `## Preservation`, by id.
2. **After the fix.** Run `find --base` with the commit the call started from, and
   the tests it lists, and judge each rule under REACHED by the lines of the fix. A
   broken one is a failed attempt, as any broken `Preservation` property.
3. **The rule book.** Take out a `Broken:` that the fix made false, or leave in it
   only the case that is still broken, and add the regression test to the rule's
   `Proof:`. In an `undecided` rule that the fix made false, write what the code does
   now, without its old `Question:`. A rule whose words change here, `Broken:`
   included, loses its `Checked:`. Nothing else in the file changes. Run `check --base`
   on it. The commit instruction takes the file with the fix; where git ignores it, the
   report passes on what the note of `check` says to do.
4. **The report** names each rule reached, and how it ended.

## In quick and prompt-pack

1. **Find** the rules of the files the task changes. A task that cannot keep a
   promise of theirs, with no decision of the user for it, gets no pack: say which
   rule, what it promises and what the task asks, and that `gen-spec` is where the
   user decides.
2. **Carry them.** The pack's Anti-scope has, because its agent does not see the
   rule book, each promise about what the task changes, word for word: its id, its
   sentence, its `Limits:` and its test. It then tells the agent to keep each one,
   run its test, change neither what that test checks nor `.vibeflow/rules.md`, and
   stop and say so when the task cannot be done without breaking one.
3. The other rules of the same files give only their tests, in the section on how to
   run and test. A rule that the spec changes or takes out goes as that line of the
   spec. The reply names the rules the pack carries, and each one that is
   `undecided` or has `Broken:`.
