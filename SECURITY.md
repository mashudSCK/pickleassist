# Security policy

We review reports against the latest published build and the current development branch.

Use **Security → Report a vulnerability** on the project repository. If private vulnerability reporting is unavailable, contact the maintainer privately through a channel you already use. Include the build or commit, the affected feature, and the expected and actual behavior. Use a fictional tournament or a minimal synthetic backup. Keep vulnerability details, credentials, and real player information out of public issues.

## Data and deployment

- PickleAssist has no account server or analytics. Tournament records and preferences live in IndexedDB in the device's browser profile. Website data can be cleared by the user or browser.
- JSON backups can include player names, court assignments, and scoring history. Keep backups in trusted storage and share them only with organizers who need access. The browser validates a backup before asking to replace the current tournament.
- Serve the contents of the production build directory over HTTPS. Keep the source checkout and any tournament exports outside the web root. The app uses a versioned offline cache and includes a Content Security Policy in the HTML.
- Use a dedicated HTTPS origin if you host other applications that shouldn't share access to the same browser storage. Different paths on the same origin share that security boundary.
