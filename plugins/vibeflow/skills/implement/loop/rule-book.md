# The rule book

`.vibeflow/rules.md` holds what the product promises: the rules the user approved,
which every later change keeps. A spec's `Rules:` serve one delivery;
the rule book outlives it.

It is optional, one per repository, at its root, and on only with the line
`<!-- vibeflow:rules -->` in it. Without the file or the line, everything runs as if
this page did not exist.

`gen-spec` shows the user what a feature changes in it, and `implement` keeps the old
rules while it works and writes the new ones when it ends. Each one reads this page
whole and follows its section below. `analyze --rules` writes what an area already
does, by its own page, `analyze/rules.md`. `audit`, `hotfix`, `quick` and `prompt-pack`
only keep the rules, and read `keep-rules.md` instead.

## A rule

```markdown
# Rules
<!-- vibeflow:rules -->

# Tasks

## late-first.R1 Overdue tasks come first

For every set of pending tasks, the overdue ones come before all the others,
oldest date first and, on the same date, in the order they were created.

- Source: the PRD late-first, section "Behaviors"
- Limits: does not warn anyone while the list is closed
- Covers: src/store.js «list(now = new Date())»
- Proof: test/store.test.js «late-first.R1 lists the overdue tasks first»
- Status: active
- Approved: maintainer, 2026-12-24, in discover
```

The heading opens with the id: the slug of the spec and the rule's number in it,
so two branches never take the same one. In a rule book that already exists, any
word with a letter that ends in a digit stays as it is (`R12`, `todos-04`). An id
is never used again. The sentence follows, in the project's language, and then one
field per line, with the label in English. A rule goes under the `# ` heading of
its area, next to the rules it resembles and not at the end of the file, so two
branches that add rules rarely touch the same lines.

| Field | What it says |
|---|---|
| `Source:` | Where the promise is written: a document, a decision, an issue. Only an `undecided` rule may have no source but the code. |
| `Limits:` | What the rule does not promise, when a reader would take it for granted. |
| `Covers:` | The places that keep the promise. |
| `Proof:` | The tests that prove it, as places; or `reading`, when only a reader can tell, as in a rule about a prompt; or both. With `none: <why>`, a reason with no `;` in it, or with no `Proof:`, the rule counts as having no test. |
| `Status:` | `active`: promised. `undecided`: the code does it, or a document says it, and the user has not decided it; it is shown and stops nothing. `revoked`: promised no longer. |
| `Approved:` | Who, by role; when; and where. |
| `Checked:` | Who read what the rule says of the code, and at which commit, for a rule written from code that already existed. |
| `Broken:` | What the code does instead, for a promise that the code is known to miss. |
| `Question:` | What only the user can settle about an `undecided` rule, with each reading and where it comes from. |
| `Supersedes:` | The ids of the rules this one replaces. |
| `Decision:` | The date, who decided and why, when an approved rule changes or leaves, or when the user does not want an `undecided` one as a promise. |

No field names a person: a role stands for them, since the file may be public.

An `active` or `undecided` rule has a sentence, `Source:`, `Covers:` and
`Status:`; the other fields come when they have something to say. Any other field
of the project stays as it is, and free text about the rule goes under a `### `
heading after the fields, a code fence included. A block inside a fence is an example,
not a rule.

**A place** is a path from the root of the repository, to a file or a folder that git
has, alone or with a text quoted from one line of the file: `path «text»`. A `;`
separates two. Quote the line that opens what keeps the promise, such as a
function's signature, a section's heading, a key or a test's name: a change
anywhere in that block reaches the rule. Without the quote, any change in the file
does. `.` is the whole repository, and `outside: <where>` names what is not in it, such
as a setting in a provider's console.

## Changing a rule

- The wording changes and the promise does not: same id, new `Decision:`.
- The promise changes: a new rule with `Supersedes:`, and the old one is revoked.
- The rule leaves: `Status: revoked` and a dated `Decision:`. Its `Covers:` and
  `Proof:` go, with the test, unless another rule names it. The block stays.
- Places, `Checked:`, a better test and a defect fixed need no decision.
- An `undecided` rule becomes a promise with the user's yes to its words, which they saw
  whole, in their own language: `Status: active` and `Approved:`, `Question:` leaves, and
  that yes takes the place of `the code` in `Source:`. When it says what code that already
  existed does, a session that did not write it reads it against the code first, and goes
  in `Checked:`.
- An `undecided` rule that a change made false needs no decision: its sentence says what
  the code does now, without the old `Question:`, or, with nothing left of it, it is
  revoked and its `Decision:` names the change.
- `Checked:` is about the words it read. When the sentence, the `Limits:` or the `Broken:`
  changes and nobody else reads the new ones, it leaves.

## In gen-spec

1. **Find.** Once the files the feature creates or changes are known, run `find` with
   their paths, and `show` each rule the feature may change. An `undecided` one is no
   promise, and still says what the product does today: when the feature changes it, it
   is an old rule that changes, in the steps below, and what its `Question:` or
   `Broken:` leaves open goes on the list of step 3.
2. **Write.** The spec's `Rules:` keep the form `gen-spec` gives them, and `Source:`
   names the PRD by its slug. With the rule book on:
   - Each sentence, and its `Limits:`, is in the language of the project and of the rule
     book, not of this page, because it goes there word for word: "Para todo", and not
     "For every", in a project in Portuguese.
   - Each behavior of the PRD in the spec's scope is a rule, even where a scenario
     would do or the self-check would send it back to one, because only a rule reaches
     the rule book.
   - An id is never used again, so search the rule book for `## <slug>`, without a
     `-part-<n>`, before numbering: an active promise it holds keeps its number, its
     words and its `Approved:`, and a new one goes on from the highest.
   - Each old rule that the feature changes or takes out has a line in this section of
     the spec (in a split one, the spec of the part that does it), in one of these forms,
     with its `Decision:` ready to be copied. The heading and the labels stay in English
     in any language, because `implement` looks for them:

   ```markdown
   ## Rule book

   - late-first.R1: replaced by R2. Decision: 2026-12-25, maintainer: a pinned task has to stay in sight.
   - todos-04: says "For every task the user adds, the list keeps it until it is done." Decision: 2026-12-25, maintainer: same promise, clearer words.
   - store-07: leaves. Decision: 2026-12-25, maintainer: the list no longer closes by itself.
   - import-03: promised as it is. Decision: 2026-12-25, maintainer: the new screen depends on it.
   ```

3. **Ask.** Before saving, show the user one list, in their language and with no code,
   for all the parts of a split spec, with only what they have not approved: each new
   rule and what it does not promise, and each old one that changes or leaves, with what
   it says today, what it will say and the reason. A new sentence and a reason are shown
   in the very words the spec records, or in a translation that says it is one, because
   those words are what the yes approves. A
   new rule that says what a confirmed line of `## Behaviors` says was approved in
   discover, and the list only counts it. What changes or takes out an old rule is always
   on it, even when the new promise came from discover. A rule with no written source is
   on it too, with its two readings, and the yes is the decision its `Source:` cites. The
   user approves, adjusts or refuses, one by one or all at once. The list counts in no
   question limit, and the questions of the self-check go in the same message. With
   nothing to approve there is no list.
4. **Record.**
   - Approved, as shown or as adjusted: `Approved: maintainer, 2026-12-25, in gen-spec`
     on the line after the rule's `Limits:`, or `in discover` with the PRD's date. When
     the answer changed what the PRD says, `Source:` cites that answer too.
   - Refused: a new rule leaves the spec. An old one stays as it is, and the feature is
     designed to keep it.
   - No answer, or nobody to ask: silence is not approval. The rule goes without
     `Approved:`, the old one's line goes without `Decision:`, and one marker names
     them all: `[NEEDS CLARIFICATION: approve R2 and the exit of store-07?]`. What has no
     written source is not a rule yet: it stays the marker `gen-spec` asks for, with its
     two readings.

## In implement

1. **Before the code.** Run `find` with the files of the plan, and `show` each rule the
   work may affect: the design keeps them. A rule of the spec without `Approved:`, a
   line of its `## Rule book` without `Decision:`, or an old rule that the spec breaks
   with no line for it, goes to the user in a list like the one above, and the answer is
   written in the spec. What they refuse leaves it, and a check that still asks for it
   is settled with them before any code. With nobody to ask, a new rule is built and
   stays out of the rule book, and a change to an old one stops the work, because the
   old promise still holds. An old rule that is `undecided` or already has `Broken:` is
   no promise to keep: here and in step 3 it stops nothing, and the reply names it.
2. **In the tests.** The name of the test that proves a rule opens with the whole id,
   the spec's file name and the rule's: `late-first.R1 lists the overdue tasks first`.
   Where the name is a function's, `_` takes the place of what it cannot hold:
   `test_late_first_R1_overdue_first`. The test of a rule that is replaced or leaves
   goes in the same work, unless another rule names it.
3. **After the code.** Before the DoD check, run `find --base <commit>`, with the commit
   the work started from, and the tests it lists, and judge each rule under REACHED by
   its sentence and its `Limits:` against the changed lines. A rule is broken when a
   case its sentence promises no longer holds, whatever its test says. The code is what
   gets fixed: the sentence, the `Limits:` and the test stay, and no `Broken:` is
   written to let a change through. A test may follow a name or a call that the work
   changes, as long as it still checks the same. A rule the code cannot keep goes to the
   user as in step 1; with nobody to ask, the work ends with a gap that has its id. A
   rule that the spec changes or takes out with a `Decision:` is not broken.
4. **At the end.** Edit these blocks of the file and nothing else in it; it does not
   count in the budget. Each rule answers for itself: a check still open, or the red
   test of another rule, keeps none of the others out.
   - Each rule with `Approved:` that is proven gets its block, or has the one already
     there updated: the whole id and a title of a few words, the sentence, `Source:`,
     `Limits:` and `Approved:` word for word, `Covers:`, `Proof:` and `Status: active`.
     Proven is its own test passed or, with no test runner or where only a reader can
     tell, the sentence read against the code (`Proof: reading`), and no finding of an
     audit that says the code breaks it, other than one fixed since or one that its
     `Limits:` now has. `find` with the files of the change shows the rules it goes next
     to.
   - Each line of the spec's `## Rule book` whose change is done is applied as "Changing
     a rule" says, with its `Decision:` copied. One replaced by a rule that stays out is
     not: the old promise stays, and so does its test, put back if this work took it out.
     When the new rule stays out only because its words changed after the yes, the old
     one leaves all the same: the user decided that, and the code already did it.
   - A place that this work moved or renamed is updated in every rule that quotes it,
     `Broken:` leaves a rule that this work fixed, and an `undecided` rule that this work
     made false is updated or revoked as "Changing a rule" says.
5. **Close.** Run `check --base <commit>` with the commit the work started from, or
   `check` alone outside git. Fix what it says of the rules above and run it again; what
   it says of the others goes in the reply as it is.
6. **Reply.** The script does not see a rule that was never written, so go through the
   spec: one line per rule that entered, changed or left, with its id and title, and one
   per rule that stayed out, with the reason: no approval, no proof yet, or a finding
   that says the code breaks it. Then the old rules: how many the change reached and
   kept, and by id each one that is `undecided`, already has `Broken:` or was not
   checked, with the reason.

In the loop, the orchestrator does step 1 at its opening and steps 4 to 6 at its ending,
for the specs of all parts; step 2 goes to the executor in the briefing, with the old
rules to keep, and the audit of each part does step 3. The yes covers the words it saw:
a rule whose sentence or `Limits:` changed later, by an amendment, a declared default or
the triage, loses its `Approved:` and is asked again, and with nobody to ask it stays
out.

What stayed out, and work done without `implement`, by hand or from a prompt pack, is
written later the same way, from its spec.

## Reading it

Never read the file whole: a large one does not fit. One that only the main
checkout has is copied here first, to the same path; a host with no shell reads
that one. The script gives the part that matters, and its `--help` says what
each list means:

- `node <kit>/scripts/rule-book.mjs find <project root> <path>...`: the rules of
  the files a change is going to touch.
- `node <kit>/scripts/rule-book.mjs find <project root> --base <commit>`: the
  rules the change reached, those whose test it changed, those that only share a
  file with it, and the tests to run.
- `node <kit>/scripts/rule-book.mjs show <project root> <id>...`: a rule whole.
- `node <kit>/scripts/rule-book.mjs check <project root> --base <commit>`: where
  the book breaks the format, names what is not there, or changed an approved rule
  with no decision.

`<kit>` is the folder of this file. Where the script cannot run, as in a host with
no shell, search the file for each path in the `Covers:` and `Proof:` lines and read
only the blocks found.

The script does not say whether a sentence is true. A passing test proves only
what it checks, and a rule badly written passes with wrong code.

## In git

The rule book travels with the code. `.vibeflow/.gitignore` puts it in git with
the line `!/rules.md`; a file written before that line existed needs it added by
hand, and `check` says so.
