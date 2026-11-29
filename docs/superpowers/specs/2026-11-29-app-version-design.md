# App version

## Intent

Nothing shows which release is running. Make the version findable, in the page
source and on Sentry reports, without showing it in the UI.

## Goals

- The version is readable in the web app's HTML source.
- Web and API Sentry events, logs and traces carry the release they come from.

## Non-goals

- Showing the version in the UI, in `/health` or in the API docs.
- Uploading source maps, or creating Sentry releases from CI.
- Telling apart unreleased builds: a build from `main` carries the last release's
  number.

## Constraints

- The source of the version is the root `package.json`, which release-please
  bumps before tagging. The `apps/*` and `packages/*` versions stay `0.0.0`.
- No change to the CI workflows or the compose files.
- Anyone who reaches the site can read the version without signing in. Accepted.

## Approaches

| Approach                                                   | Trade-off                                                              | Verdict    |
| ---------------------------------------------------------- | ---------------------------------------------------------------------- | ---------- |
| A. Each image reads the root `package.json` as it is built | The dev web server shows the version of its last image build           | **Chosen** |
| B. A Docker build argument passed down from `release.yml`  | Plumbing through workflows and actions; local builds get no version    | Rejected   |
| C. A runtime value from the deployed `TAG`                 | Not in the HTML source; describes the deployment rather than the build | Rejected   |

## Design

### Web

- `apps/web/vite.config.ts` reads `version` from the root `package.json`. A
  missing or empty version fails the build.
- A `transformIndexHtml` plugin adds `<meta name="version" content="x.y.z">` to
  `index.html`, in dev and in the production build.
- The same value reaches the SPA through Vite's `define`, and `initSentry`
  (`apps/web/src/sentry.ts`) sets `release: 'bagheera-web@x.y.z'`.
- `docker/Dockerfile.caddy` already has the root `package.json`: unchanged.

### API

- The runtime stage of `docker/Dockerfile.api` copies the root `package.json` to
  `/app/release.json`. The new name keeps it apart from the API's own
  `package.json`.
- `initSentry` (`apps/api/src/logging/sentry.ts`) reads that file and sets
  `release: 'bagheera-api@x.y.z'`. A file that exists without a version is an
  error.
- Without the file (development, tests), no release is set.

### Release names

`<image>@<version>` is Sentry's `package@version` convention: the two Sentry
projects keep separate releases, and Sentry still reads the version as semver.

## Tests

- Web unit test: `initSentry` sets the release.
- API unit tests: release set from the file, left unset without it, error on a
  file with no version.
- Playwright: the page carries a `version` meta tag shaped `x.y.z`.
- Both production images build, and each holds the expected version.

## Left to the builder

How the version is read and typed, where the tests live, and whether
`docs/deploying.md` gets a line on checking the running version.
