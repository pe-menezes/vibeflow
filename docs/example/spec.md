# Flat expenses

## Problem
Nina, Theo and Mia share a flat and take turns paying for things. Nobody
remembers who paid what, so nobody knows who owes whom. They want one page, on
the old laptop in the kitchen, that remembers and does the sums.

## Behavior

### Writing down an expense
1. An expense has what it was, how much, who paid, the date and who shares it.
   All three share it unless someone is unticked.
   *Groceries, 60, Nina, nothing unticked → it is in the list, 20.00 each.*
2. Nobody is chosen as the payer beforehand, because three people use the same
   laptop. *Adding without choosing → "Choose who paid", and nothing is added.*
3. The amount can have a comma or a point and up to two decimals. Anything
   else, zero or less is refused with a message by the field, and what was
   typed stays there. *"12,5" → €12.50. "0", "-3", "abc", "1.234" → refused.*
4. An empty name, no date, or nobody sharing is refused in the same way.
   *A name made only of spaces → "Write what it was".*
5. The date starts as today, also when the page has been open since yesterday.
   *Open on Monday, used on Tuesday → the date says Tuesday.*
   What someone left half done is cleared after five minutes without use, so
   that the next person does not add to it or save over it.
   *Nina presses "Correct" on the groceries and leaves; Mia comes back from the
   shop → the form is empty and says "Add an expense".*

### Who owes whom
6. The top of the page shows the fewest payments that make everyone even.
   *Nina pays 60, Theo pays 30 → only "Mia pays Nina €30.00".*
   *Nina pays 90 → "Theo pays Nina €30.00" and "Mia pays Nina €30.00".*
7. Only those who share an expense owe for it, even when the payer does not.
   *Nina pays 20 only for Theo and Mia → each of them pays Nina €10.00.*
8. Cents that do not divide stay with who paid, even if the expense was not
   for them. *Nina pays 10 → Theo and Mia pay Nina €3.33 each.*
   *Nina pays 0.05 only for Theo and Mia → each pays Nina €0.02.*
9. When nobody owes anything, it says so. With an empty list, it says how to
   begin. *Nina, Theo and Mia each pay 30 → "All settled".*

### Paying back
10. Each payment at the top has a button that records it, dated today. The debt
    goes away and the payment stays in the list.
    *"Mia pays Nina €30.00", press → "All settled", and the list has "Mia paid
    Nina back €30.00".*
11. The amount of a recorded payment can be corrected, for when only part was
    paid. *Correct those 30 to 20 → "Mia pays Nina €10.00".*

### The list
12. Newest date first and, on the same day, last written first.
13. Any entry can be corrected or deleted, and the top follows at once.
    *Correct the groceries from 60 to 90 → Mia now pays Nina €40.00 and Theo
    pays Nina €10.00 (Theo having paid 30).*
14. Deleting and recording a payment can be undone right after.
    *Delete the groceries, "Undo" → they are back in the same place.*

### Keeping it
15. The list is kept in the browser of that laptop, and is still there after
    closing the page or restarting. *Add, close, open → it is there.*
16. "Save a copy" gives a file with the whole list; "Bring back a copy" puts
    that list in place of the current one, after asking, and can be undone. A
    file that is not a copy is refused and changes nothing.
    *Save, delete all, bring back → the list is as it was.*

## Constraints
- It is one file, opened with a double click: nothing to install, no internet.
- The sums of who owes and who is owed always cancel out to the cent.
- The page never replaces the kept list with an empty one because it could not
  read it, nor says something was added if it could not be kept.
- Two windows of the page open at once do not erase each other's entries or
  corrections.

## Out of scope
Phones and other computers, login, other people, unequal shares, receipt
photos, repeating bills, reminders, other currencies, moving real money.
