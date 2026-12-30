---
name: vibeflow-audit
description: "Finds out whether finished work can go live, by using it for real and by having a fresh agent, which did not build it, read it once. Use once, when the whole of the work is done, or when the person asks for a review."
---

# Audit

Find out whether this can go live, with proof instead of opinion.

Go through each rule of the spec, or each thing that was asked, by trying its example in the product. Skip only what you saw working in this conversation and nothing has touched since.

Then give the change to a fresh agent, which has seen none of this conversation. Tell it where the change is, what was asked and where `.vibeflow/rules.md` is, if there is one, and nothing about what you think of the work. Ask it to say whether this can go live as it is and leaves the project in one piece and, if not, what has to change first, and to do the review its own way.

Judge what comes back, and what you noticed yourself, by two things: what would happen to someone who uses the product, and whether the project still has one way of doing each thing. What fails either one you fix at the cause, and see it fixed. What was built that way on purpose is somebody's decision: ask before you undo it. One reading and one round of fixes are enough.

If the person asked only for an opinion, change nothing.

Before you answer, reread what you are about to leave open, in the place of the person who asked for this. What would get in their way in normal use is not open, it is unfinished: fix it now, or ask them. What is rare stays as one line each.

Leave in `.vibeflow/audits/<name>.md`, in a few lines, the answer, what was fixed and what stays open. Open the reply with the answer, ready or not ready.
