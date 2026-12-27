# Bagheera

[![CI](https://github.com/krevindiou/bagheera/actions/workflows/ci.yml/badge.svg)](https://github.com/krevindiou/bagheera/actions/workflows/ci.yml)
[![codecov](https://codecov.io/github/krevindiou/bagheera/graph/badge.svg?token=V05Z98I3T9)](https://codecov.io/github/krevindiou/bagheera)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/krevindiou/bagheera/badge)](https://scorecard.dev/viewer/?uri=github.com/krevindiou/bagheera)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/16610/badge)](https://www.bestpractices.dev/projects/16610)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Bagheera is a self-hosted personal finance manager: you enter or import your operations (transactions) yourself, and it runs on your own server.

![Bagheera's dashboard: total balance, income and spending this month, balance trend over 12 months and the list of accounts](docs/dashboard.png)

## Features

- **Banks and accounts**: track several banks and accounts, with their balances.
- **Import**: load operations from your bank's OFX files, or CSV files through a column mapping, and review them before they are saved.
- **Transfers**: move money between your accounts.
- **Schedulers**: automate regular income and expenses.
- **Reports**: review balances and spending over time or by breakdown, per currency.
- **Export**: download your operations as CSV.
- **Passkey sign-in**: no passwords, and sessions you can revoke.
- **Nightly backups**: to a restic repository, an encrypted email, or both.
- **English and French**, light and dark themes.

## Deploy it on your own server

Production runs on [Uncloud](https://uncloud.run), on one Linux host. The images are pre-built and public on GitHub Container Registry (`ghcr.io/krevindiou/bagheera-api`, `ghcr.io/krevindiou/bagheera-web`, `ghcr.io/krevindiou/bagheera-backup` and `ghcr.io/krevindiou/bagheera-postgres`), so you only deploy them: nothing to build or publish.

1. **Host.** A Linux server reachable over SSH, with a DNS A record for `<your-domain>` pointing at it. Open ports 80 and 443 for Uncloud's Caddy; 51820/udp only matters once there are several machines (it carries the WireGuard mesh between them).
2. **Repository.** On your machine, run `git clone https://github.com/krevindiou/bagheera.git && cd bagheera`: the deployment files and `make deploy` are in it, and the next steps run from there.
3. **`uc`.** Install the CLI on your machine ([install guide](https://uncloud.run/docs/getting-started/install-cli)), then run `uc machine init <user>@<host>`. It installs Docker and the Uncloud daemon on the host and starts Caddy.
4. **Settings.** Copy `docker/prod.env.example` and fill it in, with `APP_DOMAIN=<your-domain>`. `make deploy` reads `docker/prod.env` (git-ignored), or the file `BAGHEERA_PROD_ENV` names: keep it outside the checkout (e.g. `export BAGHEERA_PROD_ENV=~/.config/bagheera/prod.env`), where the dev containers, which mount the checkout and run every dependency, can't read the production secrets.
5. **Deploy.** Run `make deploy` to deploy the latest release, or `make deploy TAG=<version>` for another one from the [releases page](https://github.com/krevindiou/bagheera/releases). If the migration step fails on an empty host because Postgres isn't up yet, deploy the stores first with `scripts/deploy.sh postgres valkey`, then deploy again.

Then check that the pages, `/api/…` and `/health` all resolve over HTTPS on `<your-domain>`, and that passkey sign-up works (a passkey is bound to the domain).

Rolling back, Postgres major upgrades, schema changes, Valkey persistence and backups (a nightly `backup` service: set a restic repository and/or an encrypted-email destination in `docker/prod.env`, or `BACKUP_DISABLED=true`, before the first deploy) are in [`docs/deploying.md`](docs/deploying.md) and [`docs/backup-restore.md`](docs/backup-restore.md). Opening your instance to other people makes you responsible for their data: [`docs/privacy.md`](docs/privacy.md) lists what it stores, for your privacy policy, and how a member deletes their account.

## Run it locally

Requires Docker and Docker Compose — nothing else. Every service runs in containers with hot reload.

```bash
cp apps/api/.env.example apps/api/.env

make up
```

That's it — migrations run automatically on API startup. To override the default ports or dev credentials, copy `docker/.env.example` to `docker/.env`; every var it sets already has a default in `docker/compose.yml`.

| Service                | URL                            |
| ---------------------- | ------------------------------ |
| Web                    | http://localhost:5173          |
| API                    | http://localhost:3000          |
| API docs (Swagger)     | http://localhost:3000/api/docs |
| Mailpit (SMTP catcher) | http://localhost:8025          |

The development commands are in [`CONTRIBUTING.md`](CONTRIBUTING.md#development-commands).

## Stack

| Layer | Choice                                                                                                              |
| ----- | ------------------------------------------------------------------------------------------------------------------- |
| API   | NestJS (TypeScript) · PostgreSQL via Drizzle · Valkey (sessions, rate limiting, BullMQ queue) · BullMQ (email jobs) |
| Web   | Vue 3 + Pinia · TanStack Query · VeeValidate + Zod · own CSS (tokens, light/dark) · Chart.js                        |
| Auth  | Passkeys (WebAuthn), cookie-based server-side revocable sessions                                                    |
| Infra | Docker Compose · Caddy (static SPA) · GitHub Container Registry (images) · Uncloud (deploy, TLS, routing)           |

## Project layout

```
apps/
  api/       NestJS backend
  web/       Vue frontend
packages/
  money/           cross-stack code shared by api and web (minor-units money math)
  reference-data/  reference data, enums, limits and constants shared by api and web
docker/      Dockerfiles, Compose files (compose.yml for dev, compose.prod.yml for production), Caddyfile, backup/ and postgres/ (those containers' scripts and tests)
docs/        deploying.md, backup-restore.md
scripts/     deploy.sh
```

## Contributing

Bug reports, feature requests and pull requests are welcome: see [`CONTRIBUTING.md`](CONTRIBUTING.md). Report security vulnerabilities privately, as [`SECURITY.md`](SECURITY.md) explains.

## License

MIT — see [`LICENSE`](LICENSE).
