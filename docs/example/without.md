# Claude Code alone

## Sandra

Look, something about Healthchecks. Once a month, on a Saturday night, Marek shuts down the stock server to update it, from ten to two in the morning. His jobs stop, and they are supposed to stop. But an alert goes out to everybody, some twenty of them, and people don't even open them anymore. Last month one of them didn't come back, and we only saw it on Monday. I wanted to set it beforehand: Saturday, from this hour to that hour, maintenance on these jobs, and in that time nobody gets anything. And whoever opens the screen sees that it is maintenance, not that it broke. Marek wants his program to set it too, without going to the screen. And the new screens in English, like the others, because half of the team is in Poland.

## Claude Code

I'll start by reading the project to see how alerts, screens and the API work today.

The delicate point is what happens when the window ends. I still have to see the screens, the models of the emails, the documentation of the API and the other places that look at the status.

[...]

The maintenance now works, from the screen and from Marek's program. It is on the branch `maintenance-windows` of this folder: I made no commit, and nothing went live.

The 1,874 tests passed. I also ran the real sending of alerts with a short window: during it, only the job that was outside the maintenance sent an alert.

**On the screen (in English)**
- There is a new tab, **Maintenance**. You enter the start, the end and the time zone, and choose the jobs one by one or by tag.
- During the window, the jobs are blue, with a wrench and the word "maintenance". This goes for the list, the page of the job, the list of projects and the TV panel.
- If Marek is late, just edit the end. If he finishes early, there is the button **End Now**.

**Who gets what**
- **During the window:** nobody gets alerts about these jobs, nor the repeated reminders that they are still down.
- **A job that does not come back:** after the end, each one has until its next expected run, plus its grace time. If it does not run, the alert goes out for that one only. A job that runs every hour alerts still before dawn; a daily one at 11 pm, only on Sunday night.
- **A job that reported a failure in the window and did not recover:** it alerts as soon as the window ends, at two.

**For Marek**

He uses the read and write API key of the project:

```
POST /api/v3/maintenance/
{"name": "Monthly update", "start": "2027-01-02T22:00", "end": "2027-01-03T02:00",
 "tz": "Europe/Warsaw", "checks": ["<uuid>", "..."]}
```

He can also list, extend and cancel. It is all in the documentation of the API.

**Good to know**
- A window is for one time only, and does not repeat every month. Marek's program can create each month's.
- Each window has at most 31 days, so that a wrong date does not silence the alerts for long.
- In the API, these jobs appear with a new status, `maintenance`. If one of your programs reads that field, check that it accepts the new value.
- When you publish, run `manage.py migrate`, because there are new tables in the database, and restart `sendalerts` and `sendreports`, besides the site.
