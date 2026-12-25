# The rule book

`.vibeflow/rules.md` holds what the product promises: the rules the user approved,
which every later change keeps. A spec's `Rules:` serve one delivery;
the rule book outlives it.

It is optional, and on only with the line `<!-- vibeflow:rules -->` in the file.
Without the file or the line, everything runs as if this page did not exist.

No workflow reads or writes it yet. Until one does, it is kept by hand, with this
format and the script below.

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
| `Status:` | `active`: promised. `undecided`: the code does it and nobody decided it; it is shown and stops nothing. `revoked`: promised no longer. |
| `Approved:` | Who, by role and never by name, since the file may be public; when; and where. |
| `Checked:` | Who read the sentence against the code, and at which commit, for a rule written from code that already existed. |
| `Broken:` | What the code does instead, for a promise that holds and that the code is known to miss. |
| `Supersedes:` | The ids of the rules this one replaces. |
| `Decision:` | The date, who decided and why, when an approved rule changes or leaves. |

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
  `Proof:` go, with the test, unless the new rule names it. The block stays.
- Places, `Checked:`, a better test and a defect fixed need no decision.

## Reading it

Never read the file whole: a large one does not fit. The script gives the part
that matters, and its `--help` says what each list means:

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
