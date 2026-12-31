# The same request, with and without Vibeflow

One request, built twice by the same agent with the same model: once with Claude Code alone, and once with Vibeflow. The project is [Healthchecks](https://github.com/healthchecks/healthchecks), an open source service that sends an alert when a scheduled job does not run. The request is a planned maintenance: on a Saturday night a server stops from ten to two, and nobody should get an alert about its jobs.

| File | What it is |
|---|---|
| [without.md](without.md) | The conversation with Claude Code alone |
| [with.md](with.md) | The conversation with Vibeflow |
| [rule.md](rule.md) | Another request, against a rule of the same project |

## What came out different

| | Claude Code | With Vibeflow |
|---|---|---|
| Questions before building | none | one, along with the plan |
| A job that does not come back after the maintenance | shows as healthy, and the alert waits for its next run. For a weekly job, that is a week | the alert goes out when the maintenance ends |
| The uptime of the month | the hours of maintenance count as downtime | they do not count |
| A job added to that server the day before | someone has to put it in the maintenance by hand | it enters by its tag |
| Acceptance checks | 14 of 16 | 15 of 16 |
| Time and list price | 20 minutes, $5.45 | 29 minutes, $7.52 |

The last three behaviors were not in the request. They came up because there was a plan to read before the code.

Claude Code alone did one thing better: its maintenance has a name, and the one built with Vibeflow is known only by its hours and its tag. In both, the list is cut on a phone.

## How it was done

- The model was Claude Opus 5.6, in Claude Code, on 2026-12-30, with one run of each. It is an example, not a proof.
- A second model plays Sandra, the person who asks. What she needs was written down beforehand. She brings something up only when she is asked, or when a text that she reads says otherwise or leaves it out.
- Reviewers that did not know which was which, also models, used the two versions and ran the checks. The checks are not published.
- `analyze` had run before in the copy with Vibeflow. It runs once per project, took 4 minutes and cost $2.61, which is not in the table.
- The conversations are translated from Portuguese. `[...]` marks a cut: how to open the test copy, with addresses of our machine.
