---
name: vibeflow-gen-spec
description: "Writes one spec with how the product has to behave, as rules with a real example each, and gets the person's ok on it. Use when it is clear what to build and the work is more than a small change."
---

# Gen-spec

Write `.vibeflow/specs/<name>.md`: how the product has to behave when the work is done. Leave how to do it to whoever builds. Someone who reads only this has to be able to build the right thing.

- **Problem.** Who has it and what happens today.
- **Behavior.** What the product does, rule by rule, as whoever uses it will see it, with the details that are easy to get wrong. Each rule comes with a real example and its result, so that anyone can try it in the product and answer yes or no.
- **Constraints.** What works today and has to go on working, the rules in `.vibeflow/rules.md` that this touches, and what must never happen.
- **Out of scope.** What someone could expect and will not be there.

Start from the PRD, if there is one, and from what exists: the code, `.vibeflow/index.md` and `.vibeflow/rules.md`. It is one spec for the whole delivery, whatever its size. Cut it in slices only if the person wants to receive it in slices.

Then show the person, in the chat and in their words, how it will behave, what stays out, what you decided for them and what goes against `.vibeflow/rules.md`, one short sentence each, and wait for their ok before anything is built. What they already confirmed in `vibeflow-discover` does not need a second ok: show only what is new.
