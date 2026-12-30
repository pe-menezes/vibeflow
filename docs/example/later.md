## Mia

/vibeflow:implement When I buy something that is only for Nina and Theo, I end up with the extra cent, and I didn't even share it. The cent should go to one of them.

## Vibeflow

I haven't changed anything yet, because this goes against a rule the three of you set, and only you three can change it. It's in `.vibeflow/rules.md`:

> Whoever paid always takes the extra cent, even if the expense wasn't for them. (2026-12-30)

The page is doing what that rule says. The rule covers your exact case: an earlier version gave the cent to someone else when the payer wasn't sharing, and you decided against it.

**Do you want to change the rule?** If so, I suggest this wording:

> Whoever paid takes the extra cent if the expense was also for them. If it wasn't, the cent goes to the first person it was for, in the order Nina, Theo, Mia.

For example, if Mia pays €0.05 only for Nina and Theo:

| | Nina owes Mia | Theo owes Mia | Mia loses |
|---|---|---|---|
| Now | €0.02 | €0.02 | €0.01 |
| With the change | €0.03 | €0.02 | nothing |

Expenses that include the payer would stay as they are.

Before you say yes, two things to know:
- **Who gets the cent:** it would be Nina whenever she's one of the two, otherwise Theo, and never Mia. That's easy to predict, but not perfectly even. Taking turns would be fairer, but correcting or deleting an old expense could then move the cent in later ones.
- **Expenses already in the list:** they would be recalculated too, so a debt you've already settled could come back as €0.01. I'd accept that, so that every expense follows the same rule.

If you all agree, reply "yes", or tell me what you'd do differently. I'll then update the rule, the calculation, the line under each expense that says who takes the cent, the spec and its test.
