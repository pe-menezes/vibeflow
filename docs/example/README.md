# Example: a due date on tasks

One run of the pipeline on `taskstore`, the small task library of the smoke test (`test/fixture.mjs`), on 2026-12-21. Plugin: the Vibeflow 1.24.0 files at commit `8c7e72b`, before the version number changed. Model: `claude-opus-5-6`, in Claude Code 2.1.354.

Each step ran in a new session, in this order: `/vibeflow:analyze`, `/vibeflow:gen-spec`, `/vibeflow:implement`, `/vibeflow:audit`, a session given the first report's prompt pack, and `/vibeflow:audit` again.

- [request.md](request.md): the request.
- [spec.md](spec.md): the spec as `gen-spec` saved it.
- [audit-1.md](audit-1.md): the first audit, PARTIAL.
- [audit-2.md](audit-2.md): the second audit, PASS.
- [changes.diff](changes.diff): the code and tests at the end. It holds what the prompt pack added to the tests, two malformed dates and a time zone test, so the first audit read the code before them.

The files are as the run wrote them.
