# Audit steps 6 and 7 in full: sabotage, the mutation check and the probes

For a loop part, a standalone audit with `--probes`, and a sabotage that a
dead attempt left in progress. The steps, items and sections named here are
the audit workflow's. `<kit>` is the loop kit's folder, the parent of the folder that holds this file.

## A sabotage left in progress

When a report that a dead
attempt left is already at the report's path, restore every sabotage it records as in
progress (step 6) before anything else, from its copy, comparing the hash.
When the copy is gone (a restart empties the temporary folder), read the
file's version in git with `git show HEAD:<path>` and compare its hash with
the hash the report recorded before writing anything: only when they match,
write that version over the file. When the hash does not match, leave the
file as it is, stop, and tell the user which file is still sabotaged and
which change to undo, as its in-progress line in the report names them.
Once a file is restored and its hash checked, from the copy or from git,
delete its copy; once every sabotage the dead attempt left in progress is
restored, delete its temporary folder, as step 6 does after its last
restore.

## The two steps

6. **Sabotage, only in risk code**, and the mutation check on the code a
   rule covers (`6/7 sabotage`). Sabotage the paths on the spec's `Risk code:` line; with
   no `Risk code:` line, classify the changed code under the four categories
   yourself and say so in the report. A `Risk code: none` line is accepted but
   checked: when the diff touches code in the four categories, report a
   `spec`-cause finding for the missed risk code and sabotage there anyway.
   Where the project has a mutation tool (such as Stryker, mutmut, cargo-mutants or PIT, or the equivalent in the project's stack), it
   runs first on the changed lines, and hand sabotage covers what it cannot
   express (SQL inside a string, a constant from another file, a domain rule).
   - The mutation check uses the rule scope of item D. For each rule in scope,
     the target also takes the functions the rule's oracle driver calls (or its
     example tests call), changed in the part or not, and the project's own
     functions those call,
     down to each decision the rule depends on (a comparison, a condition, a
     sort key); outside libraries stay out. The tool runs only on those
     functions, never on the whole project. With no mutation tool, the
     mutation check is done by hand there: small wrong changes to the rule's
     code, each under the same copy, hash and record rules as a sabotage
     below. At least one mutant targets each of those decisions, from the
     tool or by hand. The mutation check on the code a rule covers is the
     same technique as sabotage, with its own target. A spec without
     `Rules:` keeps this stage on risk code only. Real defects come from
     reading code and testing scenarios (step 5, item C); in code no rule
     covers, mutation mostly finds weak tests of correct code, while in code
     a rule covers a survivor is a gap in the rule's proof.
   - A survivor in code a rule covers has one of four outcomes, written next
     to it under `### Sabotage`: an action sequence that does not reach the
     change, or a check that does not look at it: a `risk-gap` finding; a
     rule is missing: a finding with cause `spec`, a question asked of the
     person; no legal action sequence observes the change: dead code, a `low`
     finding that recommends removing it, only after a missing sequence,
     observation and rule were ruled out; the rule allows both answers: an
     allowed alternative, reported with the rule's clause and no finding.
     The allowed alternative cites a clause of the rule's promise, never of its
     `Limits:`: a stated limit closes no survivor, and one that only the
     `Limits:` would explain is a `risk-gap`, or a finding with cause `spec`
     when the rule that would cover it is missing. A survivor is never
     labeled an equivalent mutant: one that fits none of
     the four is reported with the sequences tried and what they showed, as a
     `risk-gap`.
   - Each sabotage is a small wrong change that a sound suite should catch,
     undone from a copy verified by hash: copy the file, record its hash,
     restore from the copy and compare. The copy goes to a temporary folder
     created for this audit outside the project (`mktemp -d` on macOS and
     Linux, a new folder under the user's `TEMP` folder on Windows), never to
     `.vibeflow/` or any other folder of the project, so no `git add` reaches
     it. `git checkout`, `git restore`, `git stash` and `git reset` are
     forbidden while work is uncommitted, because they throw away the
     implementer's work.
   - Before applying a sabotage, write it into the report under
     `### Sabotage` as in progress: the file and line, the wrong change, the
     path of its copy in that temporary folder, and the copy's hash. Once the
     restored file matches the hash, mark it restored and delete its copy;
     after the last restore, delete the temporary folder, and the report says
     both were deleted.
     With `--probes`, a standalone audit
     sabotages only files without uncommitted changes and lists the others as
     not sabotaged, with the reason: for those, an interrupted sabotage would
     leave nothing in git to fall back on.
   - Each sabotage runs only the tests of that code; the full suite runs once
     at the end, after the last restore.
   - A survivor is a proof gap: a `risk-gap` finding, unless your probe closes
     it outside code a rule covers. In code a rule covers, your probe does not
     close it: only extending the rule's proof in a fix round does (an action
     sequence that reaches the change, an observation that sees it, or a new
     rule), so it is never `closed-by-probe` and holds the verdict below PASS;
     your example probe may enter as the probe of that open finding, marked
     and named as step 7 says. List every sabotage and every survivor under `### Sabotage`; with no
     risk code in the diff and no rule in scope, say so and skip the stage.

7. **Probes** (`7/7 probes`). Behavior probes go in one new test file for
   `<feature>-<part>` (a standalone audit uses its feature slug), written the
   way the project's own tests are: in the folder where they live, with the
   file name its test runner picks up and the same test framework, so the
   project's usual test command runs it; in a project with no test yet, the
   layout its language's default test runner expects. A comment on the file's
   first lines carries the marker `vibeflow-probe: <feature>-<part>`, by which
   the kit finds its probes. Probes are pinned by content: each asserts a
   behavior through the code's interface. A probe that reproduces an open finding carries the test framework's expected-failure marker naming the finding (for example `todo` in node:test, `xfail` in pytest, `test.failing` in Jest, `withKnownIssue` in Swift Testing); in a framework with no such marker, its skip marker naming the finding (`Skip` in xUnit, `@Disabled` in JUnit, `t.Skip` in Go); where the marker takes no reason (`expectedFailure` in unittest), a comment beside it names the finding. A probe under a skip marker never runs in the suite: run it once without the marker before you mark it, and quote that failure in the report. So an audit never turns the project's suite red, and the fix that closes the finding removes the marker. In the report, each probe answers the contract it protects, the
   plausible regression that breaks it and why the implementer's tests miss
   it; a probe without the three answers stays in the report. A state probe —
   one that pins the repository instead of a behavior: a diff against the
   base, today's version, a doc sentence, a line number, the real clock —
   stays in the report as a check you ran, never in the project's test suite.
   - Run the probe file, then
     `node <kit>/scripts/check-probes.mjs <project root> --base <base>`
     before the final stage; it finds the probe file by its marker. The report states how many probe files it read, from its
     summary line. Its exit 1 means suspects only when that summary lists
     them; any other exit is an error, quoted as such. Each suspect leaves the probe file or is rewritten to pin behavior. When the script cannot run,
     check the probe file against the state list above by reading it.
   - Old audit probes of the same module that duplicate implementer tests or
     pin state go under `### Probes`, recommended for removal with the reason.

## Report lines

In place of the lines the report template gives for a skipped stage:

```
### Rules
- R<n> — <test> — sabotage case: <case | missing | n/a (example tests)> — mutants: <killed> killed, <survived> survived (<finding ids>)

### Sabotage
- <file:line> — <the wrong change> — killed by <test> | survived → <finding id>
- <file:line> — mutant of R<n> — <the wrong change> — killed by <test> | survived → <finding id> | allowed alternative: <clause of R<n>>
- <file:line> — in progress — <the wrong change> — copy: <temporary folder>/<copy> — sha256 <hash> (until restored)
Copies: deleted, with their temporary folder
- <file> — not sabotaged — <reason>
(or "No risk code in the diff.", with how it was classified)

### Probes
- <path::case> — contract: <...> — regression: <...> — missed by the implementer's tests because: <...>
- state check (report only): <what was checked> — <result>
- old probe recommended for removal: <path::case> — <duplicates <test> | pins state>
```
