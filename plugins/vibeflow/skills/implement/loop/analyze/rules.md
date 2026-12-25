# Rules mode (`--rules [<area>]`)

Read by the analyze workflow with `--rules`, once Phase 0 found
`.vibeflow/index.md`. Its phases 1 to 5 do not run.

Writes what one area of the product already does as rules of
`.vibeflow/rules.md`, and brings the user what only they can decide. The rules
enter `undecided`, so they stop nothing until the user promises them. No code
changes in this mode, and nothing of the project runs.

`<kit>` is the folder above this file's. Read whole, in `<kit>/rule-book.md`,
the sections "A rule", "Changing a rule", "Reading it" and "In git".

## Step 1: The rule book

- It is on, with the line `<!-- vibeflow:rules -->`: go on. In a linked
  worktree, one that only the main checkout has is copied here first.
- There is none: Step 4 creates it, at the root of the repository, with the two lines
  that open the example of `rule-book.md`. From then on every workflow reads it, and
  the reply says so.
- It is there without the line: it is off, or it is a file of the project in a
  format of its own. Say that the line turns it on for every workflow, and stop.

## Step 2: The area, counted before it is read

`node <kit>/scripts/rule-book.mjs size <project root> <place>...` counts the
lines written by hand in each place, a path or `path «text of one line»` for the
block that line opens, and the rules it already has. Tests and generated files
stay out. One run maps up to 2,000 lines. Where the script cannot run, estimate
the lines and keep the limit.

**With no area**, count the paths of the Structural Units of `index.md` and
answer without opening any code: each area with its lines, how many runs it
takes and the rules it has; where to start and why; the command to type; and
what already waits for the user, as in Step 6. The place to start is the area
where work is about to begin or, with none in sight, the one whose break costs
most and shows least: money, access, data erased or sent out. A large project is
not mapped whole, not even little by little: one area pays when work goes there.

**An area** is one path, several, or a subject in words: `--rules "what happens
to a late invoice"`. A promise rarely lives in a single folder, since part of it
is in an instruction, a policy, a configuration or a text the person reads. Find
those places by their names, by search and in `index.md`, and open none before the
count: for a subject, where it starts (a route, a command, a screen, a scheduled
job) and what decides something in it; for a path, the few places outside it that
decide what it does. Of a file that is only partly about it, count the blocks: the
line that a search hits is enough to name one.

**Over 2,000 lines**, stop with none of its code opened, not even to choose: show
the parts that `size` lists, or subjects that fit by the names and the documents,
each with its lines, and the one to start with. Leaving out a data file, or a
schema copied from somebody else, may be enough, and the reply says what was left
out. **Within it**, say in one line which files, how many lines and that the run is
long, and go on without asking.

## Step 3: Read

- The area whole, several files per call. Of a generated file or a copied schema,
  only the header.
- Around it, at most twice its lines, and then write with what you have. Search
  before opening, and open only the lines around each hit: who calls it, what the
  person sees, the documents and instructions that speak of it.
- A test by its name: list the names in the test files that mention the area, and
  open only the one you are going to quote.
- The rules already there, with `find` and the same paths. A promise that has a
  rule gets no second one, and only the reading of Step 5 gives other words to one
  that waits for the user. One in force that the code does not keep stays as it is
  too: it opens what waits for them, and hotfix, with its id, is the way out. A
  `Broken:` whose defect is gone from the code leaves its rule.

## Step 4: Write the rules

One rule per promise: what a person who uses or runs the product would notice if
it stopped being true. Say what happens, when, and what the code does with an
order, a limit, a tie, a failure and what it refuses, in words that the code can
show to be true or false, and in the project's language, even when the conversation
is in another. How the code is organized is not a promise. One or two
sentences are enough: what asks for more is another rule, or a limit of this one.

- The id is a short name of the area and a number, `invoices.R1`, going on from
  the highest there. One `# ` heading per subject.
- `Status: undecided`, whatever the source, and no `Approved:`.
- `Source:` is the document, the instruction or the decision that says it, with
  its section. A comment and a test are the code: `the code`.
- `Covers:` quotes the line that opens the block that keeps the promise, and
  `Proof:` the name of the test that would fail if it broke, or `none: <why>`.
- `Limits:` has what a reader would take for granted and the code does not do. One that
  would surprise who uses the product is a `Question:`, and not a limit.
- **A document promises one thing and the code does another**: the sentence is
  the document's, and `Broken:` says what the code does, with its `path:line`.
- **Nothing written settles it**, because two documents disagree or because what
  the code does would surprise who uses it: the sentence is what the code does,
  and `Question:` has the readings, each with where it comes from.

Only what you read on both sides is a `Broken:` or a `Question:`. Write each
subject as soon as it is ready, so that a run cut halfway leaves what it wrote and
the next one goes on from there. Then run `check` and fix what it says of these
rules.

## Step 5: What goes to the user

- **What waits for them**: every `undecided` rule with `Broken:` or `Question:`, and every
  one in force that the code does not keep and that has no `Broken:` that says it, the
  most serious first.
- **What to promise now**: up to ten of the other `undecided` ones, the ones whose break
  costs most and cannot be undone, such as data lost, money, something sent, or something
  private shown.

An `undecided` rule with a `Decision:` already got a no, and is in neither list.

Before the user sees them, a session that did not write them reads against the code
what each one says of it, in its sentence, its `Limits:` or its `Broken:`, because a yes
to those words makes them a promise: a subagent, where the host has them, with the
project root, those words and this request. One with a `Checked:` was read already,
unless `find --base`, with the commit named there, has it under `REACHED`. The rest
wait unread, because reading them all costs as much as writing them did.

> For each of these sentences, open the code that its `Covers:` names and whatever else
> it speaks of, and judge it word by word, as if it were wrong until the code shows it
> right. Look for the case it forgets: another path that does the same thing, a limit,
> an order, a tie, a failure, a restart. Change no file and run nothing of the project.
> Return only the sentences that need other words, each with the words and the
> `path:line` that shows it.

Read each line it quotes, and take the words that the code confirms. A case it found goes
in `Limits:` or in `Question:`, as in Step 4, when the promise holds without it, so that
the sentence stays short enough to be read and approved. A sentence the two of you do not
agree on is not offered. A rule read this way gets `Checked: another session, <date>, at
<commit>`. With no subagent, read them once more yourself, leave `Checked:` out and say
that no other session read them.

## Step 6: The reply

In the user's language and in the words of who uses the product, with no code, in this
order. When the rule book is in another language, say that these sentences translate the
ones written there, and that a yes covers what they mean.

1. One line with the area, how many rules it has now, and that none of the new ones
   stops a change.
2. **What waits for them**, numbered: what happens today, what a document says or a
   person would expect, and each way to settle it, the recommended one first, in the
   words the rule would have and with what it does not promise. The five most serious in
   full, the others by id and title.
3. **What to promise now**: each rule with its id, its whole sentence and what it does
   not promise. With a yes, a change that breaks one stops and comes to them.
4. What the area does that got no rule, what was not read, and by id the promises with a
   `Broken:`, which wait for their fix and not for an answer, and the ones whose
   `Broken:` left in this run, which stop a change again.
5. The next step.

## Step 7: The answers

Each answer changes its rule and nothing else. Silence is not approval, and a yes covers
only words that were shown: an answer about a rule given by id and title, or one that
asks for other words, first gets the words and what they do not promise, and waits for
the yes to them.

- **It is a defect**: the sentence says what they want, `Question:` leaves, and
  `Broken:` has what the code does until it is fixed, by hotfix with the rule's id, or
  by gen-spec when it is more than a fix.
- **The code is right**: the sentence says what the code does, and `Broken:` or
  `Question:` leaves. So does, from `Source:`, the document that says otherwise: name it
  in the reply.
- **A yes to one of what to promise**: its words stay.
- **A no to a promise**: it stays `undecided`, with the date and the reason in
  `Decision:`, and is not offered again.
- **No answer**: it stays as it is, and comes back in the next run.
- **A promise already in force** changes as `rule-book.md` says. It is a defect: its words
  stay, `Broken:` comes in, and `Decision:` has the date and who said so. The code is
  right: a new rule, a promise like the first three, says what the code does and has
  `Supersedes:`, and the old one is revoked, with its `Decision:`. Its test stays,
  because no code changes here: `check` names it, and so does the reply.

The first three are promises now: `Status: active`, `Approved: maintainer, <date>, in
analyze`, and the same in `Source:`, after the document that says it or in the place of
`the code`. What was changed after the reading loses its `Checked:`.

Then run `check`, with `--base HEAD` when git has the rule book, and say what each answer
did, which of the new promises no other session read, and what still waits.
