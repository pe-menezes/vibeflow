# Vibeflow block for AGENTS.md

> The installer puts the block below in your project's `AGENTS.md`. To do it by hand, copy it to the end of that file, with its two markers.

---

<!-- vibeflow:start -->
## Vibeflow

In this project the person says how the product has to behave. The agent builds all of it and checks it once, by using it.

Before you change code, read `.vibeflow/index.md`, about how work is done here, and `.vibeflow/rules.md`, with what the product promises, if they exist. Open them by path: git may ignore the folder, and then a search misses it. Only the person changes a rule.

There are ten commands. The person types one, followed by what they want in plain words, or asks for it without the slash. When to use each one:

- `/vibeflow-implement`: they want something done, from the request to the finished work
- `/vibeflow-analyze`: it is the first time in a project that already has code, or a lot of it moved
- `/vibeflow-quick`: the change is small and already clear
- `/vibeflow-hotfix`: something is broken and someone saw it
- `/vibeflow-discover`: they want to think an idea through, and nothing else yet
- `/vibeflow-gen-spec`: they want the spec, and nothing built yet
- `/vibeflow-audit`: they want to know if finished work can go live
- `/vibeflow-prompt-pack`: another agent or another tool will build it
- `/vibeflow-teach`: they want the project to remember something
- `/vibeflow-stats`: they want to know what the audits have been finding

Each command is the skill of the same name without `vibeflow-`, in `.opencode/skills/`. When one sends you to another, load that skill.
<!-- vibeflow:end -->
