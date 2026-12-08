# PickleAssist

PickleAssist runs traditional doubles side-out scoring and single-elimination tournaments on a phone or computer. It supports team registration, bracket draws, live scoring, and JSON backups. Tournament records stay in the browser profile where they were entered.

## Get started

You need Node.js 22 or later. The project has no npm dependencies to install.

~~~sh
npm run dev
~~~

Open [the local preview](http://127.0.0.1:4173/) and choose **Set up tournament**. To try the scoring flow without using real records, open **Practice**. The sample tournament uses fictional teams and player names.

## Test an installable build

~~~sh
npm test
npm run build
node scripts/serve.js --root dist --port 4174
~~~

The development preview reloads on changes. Use the production build on localhost for desktop offline testing, or serve the same build over HTTPS for phone installation. Follow the [installation guide](docs/Installation.md) and [release checklist](docs/Release-Checklist.md) before using it at an event.

## Guides

- [Facilitator guide](docs/User-Guide.md)
- [Installation and offline use](docs/Installation.md)
- [Backups and recovery](docs/Backup-and-Recovery.md)
- [Architecture](docs/Architecture.md)
- [Rules and event decisions](docs/Rules-Reference.md)
- [Test coverage and commands](docs/Testing.md)
- [Changelog](CHANGELOG.md)
- [Release and publishing](docs/Release-Checklist.md)

## Contributing and security

Read [Contributing](CONTRIBUTING.md) for local checks and the owner-approval process. See [Security](SECURITY.md) for private vulnerability reports and information about stored data. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

[MIT](LICENSE) covers the project code and original assets. Third-party materials, including the linked USA Pickleball rulebook, retain their original terms.
