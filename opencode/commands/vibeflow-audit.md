---
description: 'Audits implementation against its DoD and project patterns, from a review package of the diff. Runs tests, tests scenarios, sabotages risk code, runs a mutation check on code covered by Rules: when the spec carries them, scans the diff for destructive ops (Critical Gate), and reports PASS / PARTIAL / FAIL with a severity and a cause on every finding. With --reaudit, checks a fix round against its own diff; with --consolidate-hotfixes, reclassifies hotfix trace docs against the current code.'
---

Load the `audit` skill with your skill tool and follow it, with these arguments: $ARGUMENTS
