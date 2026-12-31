# With Vibeflow

## Sandra

`/vibeflow:implement`, and the same request, word for word.

## Vibeflow

I'll look at the project before settling what to build.

[...]

I haven't built anything yet. I looked at Healthchecks and wrote down how the maintenance will work. I need your ok and one answer from you.

**How it will be**
- **Setting it:** the project gets a new page, "Maintenance". There you enter the start, the end, the time zone and the jobs, one by one or all of a tag. The time zone is always written, because half of the team is in Poland.
- **During it:** nobody gets anything about these jobs, nor the reminder emails. The others keep alerting.
- **On the screen:** an icon of its own appears, and "This check is in maintenance until…". It does not count as an outage.
- **If Marek is late or finishes early:** you can change the end or click "End now".
- **At the end:** if a job reported a failure and did not recover, an alert goes out at 2 am. If it was already solved, nothing goes out.
- **Marek's program:** it lists, sets, changes and ends with the key of the project, with the same rules as the screen.

**What I decided for you**
- If someone sets it late, it counts from that moment on.
- A paused job keeps showing as paused.
- Whoever has read access only sees the list, but changes nothing.

**What stays out**
- **Repeating by itself:** each Saturday is set apart, on the screen or by Marek's program.
- **Telling the team** that the maintenance began or ended.
- **Statistics:** a failure that the job itself reports during the maintenance still counts as downtime.

**The question: when should you hear that a job did not come back?** That is what slipped by last month.
- **A) At the first time it should run after the maintenance (I recommend it).** A job that runs every hour alerts still before dawn. A daily one at 11 pm, with 1 hour of grace, alerts only at midnight from Sunday to Monday.
- **B) Right after 2 am, once the grace time of each one has passed.** You would know about all of them still on Sunday. But the daily one at 11 pm would alert every month even when it is fine, because it only runs again the next night. Those are the alerts that people stopped opening.

If Marek's jobs run several times a day, A solves it. If any runs once a day or less, tell me which.

Answer "ok, A" or "ok, B", with whatever you want to change, and I'll go on to the end. The whole text, with an example for each rule, is in `.vibeflow/specs/`.

## Sandra

Ok, B, but the alert goes out at two o'clock sharp, without waiting for the grace time. There are jobs that only run once a week, and Marek runs all of them by hand before he finishes, so one that hasn't run by the end is a real problem, even that one at 11 pm.

And three things to change. When I set it by the tag, it is the whole server: if someone creates one more job with it on Friday, it has to be in on Saturday by itself. A failure that the job reported during the maintenance can't lower the uptime number either, because I take it to the board every month, and if it stayed down, it counts only from two on. And one that had already broken before, say at eight in the evening, keeps showing as broken, not as maintenance.

The rest is ok, go ahead.

## Vibeflow

That's clear, and the rule of two o'clock sharp makes it all simpler. I'll update what we agreed and go on to the end.

[...]

The independent review found things worth fixing before I hand it over:

- A job with an unreadable schedule could stop all the alerts.
- Taking the tag off in the middle of the maintenance hid a job that had not run.
- Many ignored signals could produce a false alert.

I'll fix them all at the source, with a test for each.

[...]

**The maintenance is ready**, on the branch `manutencao-programada`. What is missing is the commit and putting it live.

I tested it with the site running on this machine and a short maintenance on four jobs. During it, no email went out. At the end, three did: the job that failed, the one that did not run, and the recovery of one that was already broken. The one that failed and then ran well produced no alert. The 1,849 tests of the project passed.

**What you can do now**
- **Set it:** on the new page "Maintenance", with start, end, time zone and tag. A job created on Friday with the tag is in on Saturday by itself.
- **At two o'clock sharp:** an alert goes out for every job that did not run well during the maintenance, even the weekly one and the one at 11 pm.
- **Uptime:** a failure during the maintenance does not lower the number. If it stayed down, it counts only from two on.
- **Marek's program:** it sets, changes and ends with the read and write key of the project. The explanation, with examples, is in the documentation of the API, on the site itself.

[...]

**What I decided**
- Once the maintenance has begun, only its end can change.
- One that was already broken and did not come back does not produce a second alert at two.
- A new job that has never run also alerts at two. A paused one does not.
- The end can be at most one year ahead.
- A job cannot move to another project during its maintenance.

**Before it goes live**
- The tests with Postgres, MySQL and MariaDB and the type check (`mypy`) do not run here, only in CI.
- The search of the documentation does not find the new texts yet.

[...]

**One question. Should the job that broke at eight in the evening also count as down between ten and two?** I left it counting, because you said it is really broken. If it comes back at five in the morning, that is 9 hours down in the board's number. Taking the maintenance out, it would be 5.

## Sandra

Take it out. The four hours of maintenance can't lower that number, not even for the one that had already broken before, so in that example it is 5 hours down. On the screen it keeps showing as broken, that doesn't change.

Don't put it live, leave it ready there in the folder. I'll look at the screens later, as far as I'm concerned you can close it.

## Vibeflow

Right: the hours of maintenance leave the count for the one that had already broken before too. I'll adjust the calculation of the uptime, which is the same on the screen and in the report.

Done: the hours of maintenance no longer lower the uptime of any job, not even of the one that had already broken before. In your example (down at 8 pm, back at 5 am), it is **5 hours down**. If it comes back at 1 am, still during the maintenance, it is 2 hours.

- **Where it counts:** in the uptime on the page of the job and in the email reports, which use the same calculation.
- **Past months:** changing the tags later does not change the number of a month that has closed.
- **On the screen:** it keeps showing as broken the whole time, as you asked.
- **Rule of the project:** it is written in `.vibeflow/rules.md`, for the next changes to respect.

The 1,851 tests passed, including the new ones for these cases.

**The recovery alert has not changed.** When the job comes back, the message still says how long it was down from end to end: 9 hours in that example. So it may show a bigger number than the report.

[...]
