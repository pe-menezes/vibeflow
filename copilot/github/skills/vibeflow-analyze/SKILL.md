---
name: vibeflow-analyze
description: "Reads an existing codebase and writes one page about how to work in it. Use before the first change in a project with little or no documentation, after a change that moved a lot of code, or when the person wants one area mapped."
---

# Analyze

Write `.vibeflow/index.md`: one page that lets someone who has never seen this code change it the way it is already done here.

Put in it what takes long to find out, or what fools whoever looks in a hurry:

- **Where things live.** The few places that a common change goes through, in order.
- **Which way to follow.** Code that has been around for a while does the same thing in more than one way. For each thing that a change here usually needs, name the file to copy from and the way not to copy anymore. The history shows which one is alive: what recent work uses, and what it has been replacing.
- **How to prove a change.** The commands that run it, test it and show it, seen working here, and how long they take.
- **Traps.** What looks right and breaks, with the place where you saw it.
- **What the code does not say.** Decisions whose reason is not written anywhere. Ask the person, all at once, only about the ones that would change how the next change is made.

Open the files you name. Say what you could not confirm. Leave out what anyone sees by opening the folder, and what the project's own documents already say: point to them. In a project that explains itself well, the page may be five lines.

Then make the project load it, unless something there already does, with one line in its `CLAUDE.md`, or in its `AGENTS.md` if that is the only one: `Read @.vibeflow/index.md before changing code.`

If the page already exists, correct what changed and take out what stopped being true. If the person asked for the rules of one area, write what it does today, one sentence for each behavior, and let them say which ones are promises: those go to `.vibeflow/rules.md`, in their words, with the date.

Reply with what surprised you, what you are not sure of, and your questions.
