# A real run

Three people share a flat, and nobody remembers who owes what. This is one `/vibeflow:implement`, in an empty folder, from the request to a page that works.

<img src="page.png" width="640" alt="The finished page. The top says, in big letters, that Theo pays Nina €7.56 and Mia pays Nina €1.68, each with a button to mark it as paid. Below are the form to add an expense and the list of what was paid.">

In the order it happened:

| File | What it is |
|---|---|
| [request.md](request.md) | What Nina asked |
| [conversation.md](conversation.md) | Everything that both sides said |
| [spec.md](spec.md) | How the page has to behave, in 16 rules, almost all with an example |
| [rules.md](rules.md) | The two decisions that every future change has to respect |
| [flat-expenses.html](flat-expenses.html) | The page. Download it and open it with a double click |
| [test/rules.test.mjs](test/rules.test.mjs) | The tests, which go by the numbers of the rules. Run them with `node --test` |
| [audit.md](audit.md) | The answer of the audit, what it fixed and what it left open |
| [later.md](later.md) | A second request, in a new session: Mia asks for the opposite of a rule |

## What to look at

- **A decision that Nina changed.** Before building, the agent said who would get the cent that does not divide when the payer was not sharing the expense. Nina corrected it in one sentence. It became rule 8 of the spec, a line in `rules.md` and a test.
- **What the second agent found.** It had not seen the conversation. It noticed that a correction left half done stayed on the shared laptop for the next person, who could save over an old entry. Nobody had asked about that. It was fixed, and rule 5 of the spec gained the five minutes.
- **What the rule did later.** In a new session, with no word about the rule, Mia asked for the cent to go to someone else. The agent changed nothing, quoted the rule, showed what the change would do to old debts and asked.
- **What was left open.** The agent could not open the file with a double click from where it was, and it said so. We tried it afterwards in Chrome: the list was still there after closing the browser and opening the page again.

## How it was made

- On 2026-12-30, in Claude Code, with Claude Opus 5.6 at high effort and the ten texts of version 2.0. It took eight and a half minutes and $2.17 at list price.
- **Nina is played by a second model**, which had a few facts written beforehand, such as the laptop in the kitchen and who takes the extra cent.
- It is the second run of this request. In the first, the agent had no browser within reach, so it could not look at the page.
- The files are as the run wrote them. In the project, the spec, the rules and the audit are inside `.vibeflow/`. We only put the names above the messages, typed the three expenses in the picture and left out the PRD, which says the same as the spec.
