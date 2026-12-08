# Contributing

Use Node.js 22 or later. Run **Practice** or use fictional teams when reproducing a problem. Keep real tournament names, player details, backup files, credentials, and browser profiles out of commits, screenshots, and public reports.

## Propose a change

1. Fork the repository or create a feature branch. Open a pull request targeting `main`.
2. Describe the change and how you checked it. For visual changes, include a screenshot and viewport size. For scoring or backup changes, include the expected outcome and synthetic test data.
3. Run `npm test` and `npm run build`. Run the [browser checks](docs/Testing.md) for changes to interactions, layout, storage, or offline behavior.
4. Wait for the **Unit and build** check and explicit approval from the repository owner. New commits require a fresh review. The owner confirms the merge after review.

GitHub prevents authors from approving their own pull requests. Contributions that require @mashudSCK's approval must be opened from a separate contributor account. If you are changing the review process itself, discuss it with the owner before submitting the change.

Report vulnerabilities privately using [SECURITY.md](SECURITY.md).
