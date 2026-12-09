# Contributing

Use Node.js 22 or later. Run **Practice** or use fictional teams when reproducing a problem. Keep real tournament names, player details, backup files, credentials, and browser profiles out of commits, screenshots, and public reports.

## Propose a change

1. Fork the repository or create a feature branch. Open a pull request targeting `main`.
2. Describe the change and how you checked it. For visual changes, include a screenshot and viewport size. For scoring or backup changes, include the expected outcome and synthetic test data.
3. Run `npm test` and `npm run build`. Run the [browser checks](docs/Testing.md) for changes to interactions, layout, storage, or offline behavior.
4. Wait for the **Unit and build** check to pass and resolve any review conversations before merging. GitHub requires zero human approvals.

Report vulnerabilities privately using [SECURITY.md](SECURITY.md).
