---
name: vibeflow-implement
description: "Builds the whole of a spec, or takes an idea from the first question to the finished work, and delivers it working and audited. Use when there is a spec to build, or when the person wants the whole thing done."
---

# Implement

Deliver all of what was asked, working, in this session, and leave the project as if it had been made this way from the start.

Build only what the person has already said yes to. If there is no spec with their ok, get it first: for a small change, the three lines of `vibeflow-quick`; for more than that, start by `vibeflow-discover` and go on by yourself through `vibeflow-gen-spec`. After their ok, keep going until it is done: decide what comes up, and tell them at the end what you decided.

**Look before you change.** Read `.vibeflow/index.md`, if there is one, and search the whole project for what already does this, or something close. Extend it instead of creating a second way. Search too for everything that reads, repeats, compares or describes what will change: code, tests, documents, texts on the screen. Each of them has to be right when you finish.

**Change little.** Make the smallest change that delivers the spec, in the style of the code around it, and take out what it made useless. Write one test for each rule of the spec, with its own example, and none for what would hurt nobody if it failed. What people will look at should look finished, not just work.

**Prove it once.** Use it the way the person will, look at the result and fix what is wrong. No second run of what passed and has not changed since.

Then run `vibeflow-audit`, once, on the whole.

Stop only before something that cannot be undone, or when the work would go against `.vibeflow/rules.md`, which only the person can change. When they decide something that every future change has to respect, write it there, in one sentence, in their words, with the date and the reason.

Reply with what they can do now and how to try it, what you decided for them, and what you left out or are not sure of.
