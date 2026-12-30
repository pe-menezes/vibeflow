## Nina

/vibeflow:implement I share a flat with Theo and Mia. We take turns paying for things, and nobody remembers who owes what. I want a page where we write down who paid for what, and it tells us how to settle up.

## Vibeflow

I'll look at what's in the project first, then start with discovery.

The folder is empty, so this starts from scratch. Your idea is already clear enough to need only one round of questions.

**What I understood:** you, Theo and Mia share costs, and the running total lives in nobody's head. You want one shared list of who paid for what, and a line at the top saying who should pay whom, and how much, to be even.

**Two things I'd push on**
- **A list alone goes wrong the first time someone pays someone back.** So the first version should also let you record "Mia paid Nina back".
- **It only works if everyone writes things down right away.** That means one list all three of you can open on your phones, not a page on one person's computer.

**What the first version would do**
1. You add an expense with what it was, how much, who paid and the date (today unless you change it). It won't accept an empty name, or an amount of zero or less.
2. Each expense is split equally between the three of you. You can untick anyone who wasn't part of it.
3. The top of the page shows the fewest payments that make everyone even. For example, if Nina pays 60 for groceries and Theo pays 30 for internet, each share is 30, so it says "Mia pays Nina 30". If nobody owes anything, it says you're all settled.
4. When someone pays up, one tap records it and the debt goes away. The payment stays in the list.
5. If an amount doesn't divide evenly, the odd cent goes to the person who paid, so the totals always add up.
6. You can correct or delete any entry, and everyone sees the same list.

**What I'd leave out:** passwords, unequal shares (like 50/30/20), receipt photos, repeating bills, reminders, several currencies, and moving real money.

**Questions for you**
1. **Where should it live?** I recommend starting on this computer, with Theo and Mia opening it on their phones over the home wifi. It's free and nothing leaves the flat, but it only works while this computer is on, and anyone on your wifi could open it. Having it online all the time would mean choosing a hosting service and adding a way to keep strangers out.
2. **Is it always the three of you?** I'd fix the names as you, Theo and Mia, with no screen for adding people.
3. **What name should I show for you, and which currency?** This computer says "Nina", so I'd use that, and euros unless you say otherwise.

If all of that suits you, just say "ok". Otherwise, tell me what to change. Next I'll write it up as a short spec for your ok, then build it.

## Nina

It lives on one old laptop in the kitchen, we all use it there. One page, no login, so no need for phones. Yes, always the three of us: Nina, Theo and Mia. Euros, with cents. The rest is ok.

## Vibeflow

The spec is written. You've already said yes to most of it, so here is only what's new.

**How it will work on the laptop**
- It's a single file you open with a double click. There's nothing to install, and it doesn't need internet.
- The list is kept in the browser on that laptop, so it's still there after you close the page or restart.
- **The catch:** clearing that browser's data would erase the list, and a different browser on the same laptop wouldn't show it. So I'd add a "Save a copy" button, which gives you a file, and "Bring back a copy" to restore it.

**What I decided for you**
- Nobody is preselected as the payer. With three people on one laptop, a preselected name would often be the wrong one.
- Deleting an entry or recording a payment happens at once, with an "Undo" right after, instead of an "Are you sure?" each time.
- If someone pays back only part, you record the payment and correct its amount. The rest shows up again as owed.
- If the payer wasn't part of the expense, there's nobody obvious to take an odd cent. It goes to the first person who shares it, in the order Nina, Theo, Mia.
- You can type cents as 12,50 or 12.50.
- The date is always today's, even if the page has been open since yesterday.

**What stays out:** phones and other computers, on top of what you'd already agreed to leave out.

Is that ok to build? Once you say yes, I'll carry on until it's finished.

## Nina

One change: whoever paid always takes the extra cent, even if the expense wasn't for them. The rest is ok, go ahead and build it.

## Vibeflow

I'll put your cent rule in the spec and in the project's rules, then build.

The sums pass their tests. Now I'll use the page the way you three will, in a real browser.

It behaves as the spec says. Now how it looks.

Three things to fix: the space under the green band is missing, the "12.50 or 1250" hint is confusing, and the correction form stays open after "Undo" removes the entry it was correcting.

**The page is ready, with one check left to do on the kitchen laptop itself.** I used it in Chrome the way you three would, and an independent reviewer also went through it. I fixed the problems they found.

**Put it on the laptop**
1. Copy `flat-expenses.html` from this folder to the laptop, and put it where it's going to stay.
2. Open it with a double click. There's nothing to install, and it doesn't need internet.
3. **The check:** add an expense, close the browser and open the page again. The expense should still be there. I couldn't test opening the file with a double click from here. If the expense is gone, tell me which browser the laptop has.

**What you can do now**
- **Add an expense:** the top of the page then says in big letters who pays whom. If you pay 60 for groceries and Theo pays 30 for internet, it says "Mia pays Nina €30.00".
- **Settle up:** press "Mark as paid" when someone pays. If they only paid part, correct the amount and the rest shows as owed again.
- **Fix mistakes:** you can correct or delete any entry, and "Undo" takes back the last change.
- **Extra cents:** whoever paid always takes them, even if the expense wasn't for them. I wrote this down as a rule of the project, along with it being one page on the kitchen laptop with no login.

**What I decided while building**
- If someone leaves the form half filled, it clears after five minutes without use. Otherwise the next person could save over an old entry by accident.
- The most you can enter for one expense is €999,999.99.

**Good to know**
- The list exists only in the browser you use on that laptop. Always open the page in the same one, and press "Save a copy" now and then, because clearing the browser's data erases the list.
- With no login, anyone at the laptop can change anything, and the page doesn't record who did it.
- I expect it to work in browsers from about 2020 on, but I only tried a current Chrome.

I haven't committed anything to git; tell me if you want me to.
