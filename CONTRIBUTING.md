# Contributing to Vibeflow

Thanks for wanting to help. There are three ways.

**Something broke.** Open a [bug report](https://github.com/pe-menezes/vibeflow/issues/new?template=bug_report.yml) with the program you use, what you asked, what you expected and what came out. If a command did the wrong thing, the reply it gave is the most useful part.

**You have an idea.** Open a [feature request](https://github.com/pe-menezes/vibeflow/issues/new?template=feature_request.yml) and start from the problem.

**You want to change something.** Bug fixes and better documentation can come straight as a pull request. For a change in a command, a new edition or a new option in the installer, open an issue first, so nobody builds something that will not go in.

For a vulnerability, follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## Sending a change

1. Fork the repository and branch from `main`.
2. Read [AGENTS.md](AGENTS.md). It is short and it is for people too: where things live, how a command is written, what the tests protect and how a version goes out.
3. Make the change and run the suite. It needs Node.js 22.18 or newer and nothing else:

   ```bash
   node --test "test/**/*.test.mjs"
   ```

4. If someone who uses Vibeflow will notice the change, say so in the pull request, in one sentence that can go to the changelog.

The repository is in English. `MANUAL.md` is in Portuguese, and the site has both.

## Trying it

**A command.** Load the plugin from your checkout and use it in a project of yours. With Claude Code:

```bash
claude --plugin-dir /path/to/vibeflow/plugins/vibeflow
```

A command that changed has to be tried on a real task. Say in the pull request what you asked and what came out, before and after.

**The installer.** It downloads from the latest release. To install the files of your checkout instead, serve them on your machine:

```bash
cd /path/to/vibeflow
npm install --prefix cli
python3 -m http.server 8080
```

Then, in a test project:

```bash
VIBEFLOW_BASE_URL=http://localhost:8080 node /path/to/vibeflow/cli/index.js --cursor
```

**The site.**

```bash
cd site
npm install
npm run dev
```

## License

What you contribute is licensed under the [MIT License](LICENSE).
