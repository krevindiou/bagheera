# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Docker only — no local runtime

**Everything runs in Docker containers. Never run the app, its tests, or its tooling with a local Node/pnpm/Postgres install.** `node_modules` lives only in named Docker volumes (see `docker/compose.yml`) — any `node_modules` visible on the host is a stray empty mountpoint, not real deps; ignore it, don't `pnpm install` there. Every `pnpm`/`drizzle-kit`/etc. command must run **inside** the `api`/`web` container (`make shell-api`, `make shell-web`, `make exec-api CMD=...`, `make exec-web CMD=...`), or you'll hit permission errors and/or touch the wrong DB. Each container mounts only its own app plus `packages/` (`web` also mounts the root `package.json`, read-only, for the app version), so workspace-wide checks (`pnpm dedupe --check`, knip, `pnpm audit`) run in the `check` compose service (`make check`, which installs the whole workspace), not in `api`/`web`. CI's lint job runs the same root `check:*` scripts by name: a new quality check is one `check:<name>` entry in the root `package.json` plus one step in `ci.yml`.

The only host-level requirement is Docker + Docker Compose. The one exception is `make deploy`, which runs the `uc` CLI installed on the host: it only talks to the production host over SSH and never touches the app, its tests or its tooling.

## Commands

```bash
cp apps/api/.env.example apps/api/.env
make up                          # start full stack (hot reload); migrations run automatically on api startup
```

| Service                | URL                            |
| ---------------------- | ------------------------------ |
| Web                    | http://localhost:5173          |
| API                    | http://localhost:3000          |
| API docs (Swagger)     | http://localhost:3000/api/docs |
| Mailpit (SMTP catcher) | http://localhost:8025          |

```bash
make help              # list all targets
make ps                # container status
make down               # stop stack
make build              # build api + web and their packages/* deps, as CI does
make migrate            # run db migrations
make lint                # lint api + web + packages/*
make format              # format api + web + packages/*
make shell-api           # shell into the api container
make shell-web           # shell into the web container
make exec-api CMD="..."   # run a command in the api container, from apps/api
make exec-web CMD="..."   # run a command in the web container, from apps/web

make test                # unit + integration + e2e
make test-unit           # api + web + packages/* unit tests (all vitest)
make test-integration    # api integration tests (vitest.integration.config.mts, uses Testcontainers)
make test-e2e            # boots a separate `bagheera-e2e` compose stack, seeds it, runs Playwright (E2E_ARGS="auth.spec.ts" for one spec)
make test-backup         # the backup container's shell tests (`docker/backup/test/`), run in Docker against real Postgres and Mailpit; not part of `make test`
make test-postgres       # the postgres image's upgrade tests (`docker/postgres/test/`), run in Docker against real Postgres; not part of `make test`

make check               # every root `check:*` script (lint, format, types, specs, hooks, worktree, shellcheck, image-age, audit, dedupe, knip), in parallel, in the `check` service (~1 min warm)
make check-knip          # one of them: `make check-<name>` runs the root `check:<name>` script
make prepush             # the "Before pushing" commands: format + lint + check + build + test-unit
```

Anything not covered by a dedicated target goes through `make exec-api`/`make exec-web` — e.g.:

```bash
make exec-api CMD="pnpm test:cov"
make exec-api CMD="pnpm test common/like-pattern.spec.ts"    # single api test (no `--`: vitest would drop the filter)
make exec-api CMD="pnpm db:generate --name <snake_case_description>"  # new drizzle migration after schema changes — always pass --name, or drizzle-kit picks a random adjective_noun tag instead
make exec-api CMD="pnpm db:seed"                             # seed payment_method/category reference data
make demo-passkey [EMAIL=<address>]                          # main checkout, once: export your member and passkeys to apps/api/demo-passkey.json (gitignored) for the worktrees' demo data
make demo-data                                               # add that member, its passkeys and the fixed demo dataset to this checkout's database
make exec-web CMD="pnpm test src/domain/money.spec.ts"      # single web test
make exec-web CMD="pnpm generate:api-client"                 # regenerate src/api/schema.d.ts from the running api
make test-e2e E2E_ARGS="auth.spec.ts"                        # single e2e spec (Playwright needs glibc, so it never runs in the musl `web` container)
```

A raw `docker compose -f docker/compose.yml ...` fails with "required variable DOCKER_GID is missing a value" unless `DOCKER_GID` and `PLAYWRIGHT_VERSION` are exported; the Makefile exports both.

Every `make` target above is dev-only except `make deploy [TAG=<version>]` (latest release by default). Production runs on Uncloud. Pushes to `main` publish nothing: release-please (`release-please-config.json`) keeps a release PR open from the Conventional Commits (opened by a GitHub App, so that `.github/workflows/release-check.yml` runs the e2e tests and the image builds and scans on it before the merge), and merging it tags `vx.y.z` and runs the rest of `.github/workflows/release.yml`, which runs CI (`ci.yml` via `workflow_call`) and the e2e tests (`e2e.yml`), builds `bagheera-api` (`docker/Dockerfile.api`), `bagheera-web` (`docker/Dockerfile.caddy`, Caddy serving the built SPA), `bagheera-backup` (`docker/Dockerfile.backup`) and `bagheera-postgres` (`docker/Dockerfile.postgres`) on native amd64 and arm64 runners, scans them with Trivy and pushes them to GitHub Container Registry (`ghcr.io`) tagged `x.y.z`; `make deploy` (`scripts/deploy.sh`) rolls them out by hand with `uc deploy -f docker/compose.prod.yml`, which also runs Postgres and Valkey. Uncloud's Caddy terminates TLS and routes `/api` and `/health` to the API by path (the `x-caddy` block on `web`); the web container's own Caddy never proxies it. The images carry no deployment settings: the SPA gets its Sentry DSN at load from `/runtime-config.js`, rendered from the web container's env. The `backup` service in `docker/compose.prod.yml` (scripts and tests in `docker/backup/`, image `docker/Dockerfile.backup`) dumps Postgres nightly to restic and/or an age-encrypted email; `x-pre_deploy: backup-validate` fails a deploy whose `BACKUP_*` configuration is invalid. See docs/backup-restore.md. Postgres (dev and production) is `bagheera-postgres`: the official image plus the previous major's binaries, which upgrades a volume holding that major before the server starts (`docker/postgres/`; see docs/deploying.md's "Postgres major upgrades"). A major bump of its base also moves `PG_PREVIOUS_MAJOR` and the tests. `make up` upgrades a dev volume still on the previous major.

## Branches

Each feature or fix starts in its own worktree, before its first edit: sessions in one checkout share its `HEAD`, so a `git switch` in one moves them all, and their changes and commits get mixed. Branch from the remote's `main`, since PRs are merged on GitHub and the local `main` falls behind (`.claude/hooks/update-main.sh` fast-forwards it in the main checkout when a session starts, for the CLAUDE.md and hooks read there). Either start the session with `claude --worktree <slug>`, which creates `.claude/worktrees/<slug>` on a branch named `worktree-<slug>` (rename it: `git branch -m <type>/<slug>`), or run `git fetch origin && git worktree add .claude/worktrees/<slug> -b <type>/<slug> --no-track origin/main` and work in that folder. The branch has no upstream yet, so push it the first time with `git push -u origin HEAD`. Hooks enforce it: `.claude/hooks/guard-branch.sh` refuses edits to the main checkout, whatever its branch, and to a worktree on `main` (files ignored by git, like `.env`, and files outside the repository stay editable), and `.claude/hooks/guard-bash.sh` refuses `git commit` in both. A worktree belongs to the first session that edits or commits in it: the same two hooks refuse another session's edits and commits there until that session's process exits.

## Worktrees

Every feature or fix is developed in its own linked git worktree (`.claude/worktrees/<name>`, see "Branches"), so several can run in parallel. The Makefile detects a linked worktree and gives it its own Compose project (`bagheera-wt-<directory name>`), its own volumes and database, and its own host ports (the defaults plus a slot derived from the directory name; `make urls` prints them; `SLOT=<1-90>` overrides a collision, but is not remembered: pass it on every `make` call, or export it in the shell). The main checkout keeps project `docker` and the default ports, so a worktree's stack runs beside it. Any `make` target in a worktree also copies `apps/api/.env` from the main checkout when the worktree has none (Compose reads it for every command).

- Every `make` target needs the worktree's own stack: `make up UP_ARGS="-d --wait"` first (detached, returns once healthy), then `test*`, `lint`, `build`, `prepush`. Start it yourself, never run those against another checkout's containers: they mount that checkout's code.
- A worktree's web app is at its own `localhost:<WEB_PORT>` (`make urls`), never `localhost:5173`; `make test-e2e` is unaffected (its own project per worktree, no published port).
- When you finish a piece of work the user asked for, close your message with the worktree's web URL, so they can check the change themselves: on its own line, in bold, as `**👉 http://localhost:<WEB_PORT>**` (from `make urls`, with the worktree's stack up: start it if it isn't).
- A worktree's database gets demo data when its api starts (`DEMO_DATA` in `docker/compose.worktree.yml`, `apps/api/src/db/demo/`): the member and passkeys exported from the main checkout (`make demo-passkey`, copied into a new worktree like `apps/api/.env`) and a fixed dataset (banks, accounts, operations, schedulers; same amounts every time, dates relative to today). A passkey is bound to `localhost`, not to a port, so the member signs in to every worktree's stack with the same one. Without the file, or once the member exists, nothing is added; the e2e stack never gets it.
- Give each worktree a directory name that stays unique once lower-cased and reduced to `a-z0-9_-` (`scripts/worktree-slug.sh`): the Compose project, ports and volumes come from it, so two with one name would share a stack and swap bind mounts (`make worktree-clean` refuses a name that matches several).
- Stacks side by side share one browser's cookies, since cookies ignore ports: a worktree's api names its session and CSRF cookies with its web port (`COOKIE_NAME_SUFFIX`, `__Host-bagheera-<port>.sid`), so they do not sign each other out. Passkeys are another matter: they are registered for `localhost`, so a password manager offers every stack's passkeys at sign-in and only the one registered in that stack's database works (name them to tell them apart). Per-worktree host names (`<name>.localhost`) do not work with Bitwarden, which refuses `http` origins other than `localhost` itself.
- `make test-backup` and `make test-postgres` build the fixed image tags `bagheera-backup:test` and `bagheera-postgres:test`: do not run them in two checkouts at once, or one tests the other's image.
- The first `make up`, and the first `make format` or `make check` (the `check` service installs the whole workspace into fresh volumes), take a few minutes.
- Once the PR is merged or closed, offer to clean up and wait for the go: from another checkout, `make worktree-clean WORKTREE=<directory name>` removes the stack, its volumes, the worktree and (PR merged) the branch. It refuses while there are uncommitted changes, or commits that are neither pushed nor merged (`FORCE=1` overrides).

## Before pushing

Commit as you go without asking, never on `main`. Push without asking once every step below passes, never to `main` and never with force: `.claude/hooks/guard-bash.sh` refuses a commit on `main` or in the main checkout, a push to `main` and a force-push.

Run these in order on the whole branch; if any fail, fix and re-run before moving to the next. Do not push until every step passes:

1. Tests in sync with the codebase: new code has new tests, changed code has updated tests, removed code has its tests removed too. Compare coverage before/after (`pnpm test:cov`, see below) — it should not drop.
2. `make prepush` — chains `format`, `lint`, `check`, `build`, `test-unit` in that order (the Makefile is the single definition of this list); it fails while anything is uncommitted, so commit and run it again. Changes under `docker/backup/` (or `docker/Dockerfile.backup`) also need `make test-backup`, and changes under `docker/postgres/` (or `docker/Dockerfile.postgres`) `make test-postgres`; `make prepush` runs neither.
3. `security-review` skill

PR title: a Conventional Commits summary of the whole branch, passed with `gh pr create --title`; never the branch name (`--fill` falls back to it when the branch has several commits).

## Auto-merge

Standing authorization from the user, which applies under `/ship` and `/steward` too (arming auto-merge is not merging, so it doesn't break their never-merge rule): once a PR is ready, arm GitHub auto-merge on it with `gh pr merge <number> --auto --rebase` (only rebase merges are allowed). GitHub then merges it once the required checks (`ci-ok`, `osv-ok`, `CodeQL`, `release-ok`) pass on its head commit and the branch is up to date with `main`. Never merge directly, and never arm auto-merge on the release-please PR.

A PR is ready when nothing is left to push: every fix from your own review is committed and pushed, and the "Claude Code Review" workflow has succeeded on the head commit with each of its comments fixed and pushed, or answered. A run that failed, was cancelled or timed out reviewed nothing: re-run it (`gh run rerun <id>`), and if it fails again tell the user instead of arming auto-merge. A draft PR is not ready (the review skips drafts until they're marked ready); a bot-authored PR (Renovate) needs no review, which skips it on purpose. The required checks don't wait for that review, so arming auto-merge earlier can merge the PR before its fixes land. Before pushing to a PR that already has auto-merge armed, disarm it with `gh pr merge <number> --disable-auto`, then arm it again once the PR is ready.

Outside `/ship` and `/steward`, when the user asks you to open a PR: run every "Before pushing" step, push, and open the PR. Then wait for the "Claude Code Review" run on the head commit to finish (`gh run list --workflow claude-code-review.yml --commit <sha>` until it appears, then `gh run watch <id> --exit-status`), read its inline comments (`gh api --paginate repos/{owner}/{repo}/pulls/<number>/comments`), fix or answer each one, and arm auto-merge once the PR is ready. Each push of fixes goes through every "Before pushing" step again and restarts that wait.

Once auto-merge is armed, watch the PR until it is merged or closed (`gh pr view <number> --json state,mergeStateStatus,statusCheckRollup`): auto-merge never updates a branch, so another PR merging first would leave this one stuck.

- `BEHIND`: disarm, `gh pr update-branch <number> --rebase`, `git pull --rebase` in the worktree, wait for the review of the new head as above, then arm again.
- `DIRTY` (conflict): disarm and `git fetch origin && git rebase origin/main`; a migration of the branch is dropped and generated again, then the worktree's database is recreated (`make down DOWN_ARGS=-v && make up UP_ARGS="-d --wait"`): it has run the dropped one, so `db:migrate` fails on the new one or silently skips `main`'s. Force-push is refused, so rename the branch (`git branch -m <type>/<slug>-2`), run every "Before pushing" step, push it, open a new PR and close the old one with a comment naming the new one.
- A required check fails: disarm and read the failing job's log. If the job is flaky, re-run it, wait for it to pass and arm again. Otherwise fix the cause without weakening the check or its tests, push, wait for the review of the new head as above and arm again. Two attempts at most, re-runs included: if it still fails, tell the user.

## Architecture

Monorepo (pnpm workspace): `apps/api` (NestJS), `apps/web` (Vue 3 SPA), `packages/` (cross-stack code both depend on — `packages/money` and `packages/reference-data`, see below). A `packages/*` member ships compiled output (`main`/`types` point at `dist/`, built via its own `pnpm build`) since the API's production image runs `node dist/main.js` with no TS loader — the `api` container builds `packages/*` each time it starts (`docker/compose.yml`), so a pull is picked up by `make down && make up` or a restart of the `api` container, but editing a package's `src/` while the stack runs needs `pnpm --filter <package> build` (`make exec-api CMD=...`) to reach it, unlike `apps/api`/`apps/web`'s own hot reload.

### Domain

Manual-entry personal finance manager: members own banks → accounts → operations (transactions). Operations can be transfers between two of a member's accounts, automated via recurring schedulers, or imported from a bank's OFX statement or a CSV file. Reports/dashboard aggregate balances and spending. Every entity that carries a monetary/flow direction (`payment_method`, `category`, `operation`, `scheduler`) shares one `entry_type` enum: `'debit' | 'credit'` — a payment method and a category are each pinned to one type, and the type on an operation/scheduler must match both (enforced server-side by `operations/entry-rules.ts`'s `validateTypedRefs`, called from both the operation and scheduler services; mirrored client-side in the Vue forms' type-driven filtering).

Money is stored as integers scaled by `MONEY_SCALE = 10000` (four decimal places) — see `packages/money`'s `toMinorUnits`/`toMajorUnits` (also home to `currencyFractionDigits` and `AMOUNT_CEILING`, the sanity ceiling `AmountField()` and the web amount schemas validate against). `apps/api/src/common/money.ts` and `apps/web/src/domain/money.ts` re-export/wrap it rather than each carrying their own copy. Never do currency math in floating-point major units.

Reference data (`payment_method`, `category`) is fixed/seeded, not user-editable. Payment-method ids (`PAYMENT_METHOD_ID`) and the transfer-method list (`TRANSFER_PAYMENT_METHOD_IDS`) live in `packages/reference-data`, imported by both `apps/api/src/db/seed-data.ts` and `apps/web/src/domain/referenceData.ts` (the latter also keeps its own `PAYMENT_METHOD_ICONS`, web-only). The supported UI/email locales (`SUPPORTED_LOCALES`, `DEFAULT_LOCALE`) live there too, re-exported by `apps/api/src/common/locale.ts` and `apps/web/src/i18n/locales.ts`; so do `ENTRY_TYPES`/`EntryType`, the report and scheduler enum lists (`REPORT_MEASURES`, `REPORT_DISPLAYS`, `REPORT_PERIODS`, `REPORT_BREAKDOWNS`, `REPORT_RANGES`, `FREQUENCY_UNITS`), `COUNTRY_CODES`, `CURRENCY_CODES`, `REPORT_BREAKDOWN_LIMIT` (a breakdown's default, minimum and maximum item count), `PAGE_SIZE` and `PAGE_SIZE_OPTIONS` (the paginated lists' default page size and the sizes a member can pick, remembered per browser by the web's `usePageSize`), `FIELD_LIMITS` (text-field caps and column widths, the scheduler interval cap), `IMPORT_LIMITS` (OFX file size/row caps, label-correction caps), `SYNTHESIS_CHART_RANGES`, `BUSINESS_ERROR_CODES`/`BusinessErrorCode` (every code `BusinessError` can throw, so the web locale catalogs are typed to require a translation for each), the value-date rule (`MIN_VALUE_DATE`, `MAX_VALUE_DATE`, `isValueDate`), `isoDateIn` (a calendar day in a time zone) and the seeded payment methods' and categories' names per locale (`REFERENCE_NAMES`, `referenceNameIn`, keyed by a slug of the stored English name; read by the web's `i18n/referenceNames.ts` and the API's CSV export, and `db/seed-data.spec.ts` fails on a seed without one), which both apps import from `@bagheera/reference-data` directly or through a thin re-export (`apps/api/src/common/currency.ts`, `apps/api/src/common/value-date.ts`, `apps/api/src/common/pagination.ts`, `apps/web/src/domain/referenceData.ts`). Category ids are generated by the database, so never hardcode them.

### API (`apps/api`, NestJS)

One Nest module per bounded concern (`apps/api/src/*/`, wired in `app.module.ts`): `auth` (current session, sign-out, scheduler catch-up at sign-in), `webauthn` (passkeys — the only sign-in method: sign-up, sign-in, registering more passkeys, step-up before sensitive changes; there are no passwords), `session` (cookie sessions, CSRF, rotation, absolute TTL), `security` (audit log, rate limiting, crypto, ownership scoping), `members` (email-confirmed sign-up, profile, email change), `banks`, `accounts`, `operations` (incl. transfers, OFX import, label corrections), `schedulers`, `reference-data`, `reports`, `dashboard`, `email` (BullMQ + nodemailer), `logging` (pino), `health` (`/health`, probed by compose and Uncloud).

- **Modules**: every workspace member is ESM (`"type": "module"`). A relative import in `apps/api` or `packages/*` names the compiled file: `./x.js`, `./dir/index.js` (TypeScript resolves it back to the `.ts`). Without the extension the build and vitest pass, but `node dist/main.js` fails with `ERR_MODULE_NOT_FOUND`. `__dirname` is `import.meta.dirname`. Sentry is initialised by `src/instrument.ts`, preloaded with `node --import ./dist/instrument.js` (Dockerfile, `start:prod`) and imported first by `main.ts`.
- **DB**: Postgres via Drizzle ORM. Schema lives in `apps/api/src/db/schema/*.ts` (one file per table + `enums.ts`), config in `apps/api/drizzle.config.ts`, generated migrations in `apps/api/drizzle/`. Run `db:generate` after schema edits, `db:migrate` to apply (auto-run by the `api` container's start command). Migrations run against the previous release before the new one goes live, so write each one to stay compatible with it (expand now, drop/rename later) — see docs/deploying.md's "Deploying schema changes".
- **Sessions**: cookie-based, server-side, revocable — stored in Valkey (`connect-redis`/`ioredis`), not JWT. The signed-in member id is read via `session/require-member-id.ts`'s `requireMemberId(req)`, not by re-reading `req.session.memberId`.
- **CSRF**: the cookie is httpOnly; the client mints a fresh CSRF token per mutating request rather than mirroring a JS-readable cookie (see `apps/web/src/api/client.ts`).
- **Rate limiting**: `rate-limiter-flexible` backed by Valkey (`security/rate-limit.*`).
- **Ownership scoping**: the bank→account(→operation/scheduler) ownership chain, and the flat report-owner check, are centralized in `security/ownership.service.ts` (`OwnershipService`) — every service that scopes a query to the signed-in member calls its `requireOwned*`/`filterOwned*` methods rather than re-joining bank/account itself. "Closed" is never folded into these checks (closed stays reachable/listable); each caller decides whether it needs a fully-active chain for a mutation (`requireOwnedFullyActiveAccount`, or `operations/entry-rules.ts`'s `requireFullyActive`/`requireFullyActiveLocked`). A query that needs "this member's reachable accounts" as one condition among others (not a single id/set of ids `OwnershipService` already has a method for) uses `security/reachable.ts`'s `reachableAccountsOf(db, memberId)` — it builds its own `EXISTS` subquery against `bank`, so it's correct even in a query that never joins `bank` itself, unlike a caller hand-rolling the same join. New code should never import `bank` from `db/schema` to re-derive ownership/active-ness by hand; go through one of these instead.
- **Reports**: a report is a measure (expense, income, net) shown one way (periodic, cumulative, breakdown, total) over a range, one result per currency. Aggregation is done in Postgres (SQL grouping), not pulled into app-level JS — see `reports/compute/` (`periodic.ts` for periodic and cumulative, `breakdown.ts`, `total.ts`; period buckets in `reports/chart/period.ts`). `reports/report-scope.ts` resolves a definition to concrete accounts, categories and days, and `reports/report-filters.ts`'s `reportOperationConditions` is the only operation filter (internal transfers, opening balances and operations after the member's today left out). `ReportResultService` serves `/reports/:id/result`, `/reports/preview` and the dashboard's homepage reports; `/reports/:id/operations` lists one figure's operations through the same filter and breakdown ranking. The dashboard and account synthesis charts are `common/chart-axis.ts` / `common/synthesis-chart.ts`.
- **Statement import**: `operations/import/`, a three-step flow on `POST /operations/import` — upload (`ofx.ts` parses an OFX statement, `csv.ts` a CSV file through the column mapping (date, label, signed amount) sent with it, both into one statement shape; `import.store.ts` holds it encrypted in Valkey for 1 hour, restarted by each preview), preview (`rows/` marks rows the account already records, suggests payment methods/categories/transfers, applies remembered label corrections) and confirm (`import.writer.ts`). A preview is tied to the account's operations at that moment, so confirming after they change fails with `import_preview_stale`. Label corrections an import remembers live in the `label_correction` table; `operations/label-corrections/` only lists and deletes them.
- **Tests**: `*.spec.ts` = vitest unit tests (co-located, mocked DB). `*.integration-spec.ts` = vitest integration tests (`vitest.integration.config.mts`, run via `test:integration`) spin up real Postgres/Valkey through Testcontainers — that's why the `api` dev container mounts the host Docker socket.

### Web (`apps/web`, Vue 3)

- **State/data**: TanStack Query for server state, Pinia (`stores/session.store.ts`) only for client-side session state; forms use VeeValidate + Zod (`*.schemas.ts` next to each page).
- **API client**: typed via `openapi-fetch` against a schema generated from the API's Swagger doc (`pnpm generate:api-client`, output `src/api/schema.d.ts` — regenerate after API contract changes). `src/api/client.ts` centralizes the CSRF-token-per-mutation middleware and global 401 handling (clears the session store, redirects to sign-in).
- **Routing**: `vue-router`, all routes under a `/:locale` prefix constrained to `SUPPORTED_LOCALES` (`src/i18n/locales.ts`, currently `en`/`fr`; `src/router/index.ts`); `meta: { requiresAuth: true }` gates authenticated pages.
- **Pages**: `src/pages/<domain>/` (e.g. `operations/`, `schedulers/`, `accounts/`), each typically pairing a `*Page.vue`/`*Form.vue` with a `.types.ts` (types derived from the generated API schema) and `.schemas.ts` (Zod validation) — the debit/credit type-driven filtering of category/payment-method choices is centralized in the `useTypedReferenceData` composable (used by `operations/OperationFields.vue`, which `OperationForm.vue` and `SchedulerForm.vue` share, and by `operations/search.vue`) and must stay in sync with the API's `validateTypedRefs`. The OFX import UI is `operations/ImportPage.vue` with its `useImport*.ts` composables; remembered label corrections are managed in `settings/LabelCorrectionsPage.vue`.
- **E2E**: Playwright, config/tests under `apps/web/e2e/`, run against a real backend (see `make test-e2e` / the `playwright` compose service, which shares the `web` container's network namespace so cookies work correctly with `localhost` origins).
