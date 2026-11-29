# App Version Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the app version in the web page source and on web and API Sentry reports, without showing it in the UI.

**Architecture:** Each image reads the root `package.json` as it is built. The web side does it in the Vite config (a meta tag plus a `define` constant); the API image copies the file to `/app/release.json`, which `initSentry` reads at startup.

**Tech Stack:** Vite 8, Vue 3, NestJS, `@sentry/vue` and `@sentry/node` 11, Vitest 5, Playwright, Docker.

**Spec:** `docs/superpowers/specs/2026-11-29-app-version-design.md`

## Global Constraints

- Work on branch `feat/app-version` (already created).
- **No `git commit` or `git push` unless the user asked for it.** Each task's commit message is listed for when they do. Never stage the other untracked files in the working tree.
- Docker only: every `pnpm` command runs through `make` (`make up` first).
- The source of the version is the root `package.json`. The `apps/*` and `packages/*` versions stay `0.0.0`.
- Meta tag: `<meta name="version" content="x.y.z">`. Release names: `bagheera-web@x.y.z`, `bagheera-api@x.y.z`.
- No change to the CI workflows or the compose files. Nothing new in the UI, `/health` or the API docs. No source map upload.
- Before the first change, note the coverage of `make exec-api CMD="pnpm test:cov"` and `make exec-web CMD="pnpm test:cov"`.

## Review Focus

1. A pre-release version (`3.1.0-rc.1`): passed through verbatim (Tasks 1 and 2).
2. A version that is a number or only spaces: an error, never `bagheera-web@3` or a blank release (Tasks 1 and 2).
3. A malformed `release.json`: an error, never a silently missing release (Task 2).
4. A release file that exists but cannot be read: an error; only "not found" means no release (Task 2).
5. No release file but `SENTRY_RELEASE` set by hand: no `release` option is passed, so the SDK still reads the variable (Task 2).

---

### Task 1: Web meta tag and Sentry release

**Files:**

- Create: `apps/web/app-version.ts`, `apps/web/app-version.spec.ts`, `apps/web/e2e/tests/version.spec.ts`
- Modify: `apps/web/vite.config.ts`, `apps/web/tsconfig.node.json`, `apps/web/package.json` (format scripts), `apps/web/src/sentry.ts`
- Test: `apps/web/src/sentry.spec.ts`

**Interfaces:**

- Produces: `parseAppVersion(packageJson: string): string` and `appVersionPlugin(version: string): Plugin` in `apps/web/app-version.ts`; the compile-time constant `__APP_RELEASE__: string` (`bagheera-web@x.y.z`).

- [ ] **Step 1: Write the failing unit tests**

`apps/web/app-version.spec.ts` imports `describe`, `expect` and `it` from `vitest` and `./app-version.ts` with its extension (the node TypeScript project has no Vitest globals):

```ts
describe('parseAppVersion', () => {
  it.each(['3.0.0', '3.1.0-rc.1'])('returns %s as written', (version) => {
    expect(parseAppVersion(JSON.stringify({ version }))).toBe(version);
  });

  it.each([
    ['no version', {}],
    ['an empty one', { version: '' }],
    ['a blank one', { version: '  ' }],
    ['a number', { version: 3 }],
  ])('throws on %s', (_label, packageJson) => {
    expect(() => parseAppVersion(JSON.stringify(packageJson))).toThrow(
      'package.json has no version',
    );
  });
});
```

In `apps/web/src/sentry.spec.ts`, inside `describe('initSentry')`:

```ts
it('names the release after the app version', () => {
  window.__RUNTIME_CONFIG__ = { sentryDsn: 'https://key@sentry.example/1' };

  initSentry(app);

  expect(vi.mocked(Sentry.init).mock.calls[0][0]?.release).toMatch(/^bagheera-web@\d+\.\d+\.\d+/);
});
```

`apps/web/e2e/tests/version.spec.ts`, importing from `../support/fixtures`:

```ts
test('the page carries the app version', async ({ page }) => {
  await page.goto('/en/sign-in');

  await expect(page.locator('meta[name="version"]')).toHaveAttribute('content', /^\d+\.\d+\.\d+/);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `make exec-web CMD="pnpm test app-version.spec.ts src/sentry.spec.ts"`
Expected: FAIL (`./app-version.ts` not found; `release` is undefined).

Run: `make test-e2e E2E_ARGS="version.spec.ts"`
Expected: FAIL (no such element).

- [ ] **Step 3: Implement**

- `app-version.ts`: the two functions above. `parseAppVersion` throws `Error('package.json has no version')`. `appVersionPlugin` uses `transformIndexHtml` to return one tag descriptor (`meta`, `name: 'version'`, `content: version`, `injectTo: 'head'`).
- `vite.config.ts`: read `new URL('../../package.json', import.meta.url)`, parse it, add the plugin, and set ``define: { __APP_RELEASE__: JSON.stringify(`bagheera-web@${version}`) }``.
- `tsconfig.node.json`: add both new root files to `include`.
- `package.json`: add `"app-version*.ts"` to the `format` and `format:check` globs.
- `sentry.ts`: add `const __APP_RELEASE__: string;` to the existing `declare global`, and pass `release: __APP_RELEASE__` to `Sentry.init`.

- [ ] **Step 4: Verify**

Run: `make exec-web CMD="pnpm test app-version.spec.ts src/sentry.spec.ts"` — PASS.
Run: `make exec-web CMD="pnpm build"`, `make exec-web CMD="pnpm lint:check"`, `make exec-web CMD="pnpm format:check"` — all exit 0.
Run: `make test-e2e E2E_ARGS="version.spec.ts"` — PASS.
Run:

```bash
docker build -f docker/Dockerfile.caddy -t bagheera-web:version-check .
docker run --rm --entrypoint sh bagheera-web:version-check -c \
  'grep -o "<meta name=\"version\"[^>]*>" /srv/index.html; grep -ho "bagheera-web@[0-9.]*" /srv/assets/*.js'
docker image rm bagheera-web:version-check
```

Expected: the meta tag and `bagheera-web@<version>`, both with the root `package.json` version.

Commit message: `feat(web): put the app version in the page source and Sentry reports`

---

### Task 2: API Sentry release

**Files:**

- Create: `apps/api/src/logging/release.ts`, `apps/api/src/logging/release.spec.ts`
- Modify: `apps/api/src/logging/sentry.ts` (`initSentry`), `docker/Dockerfile.api` (`runtime` stage), `docs/deploying.md` ("Deploying and rolling back")
- Test: `apps/api/src/logging/sentry.spec.ts`

**Interfaces:**

- Produces: `readRelease(file?: string): string | undefined` in `release.ts`, returning `bagheera-api@x.y.z`. `file` defaults to `join(__dirname, '../../release.json')`, which is `/app/release.json` in the production image.

- [ ] **Step 1: Write the failing tests**

`release.spec.ts` uses real files in a `mkdtempSync` directory, removed after each test. `write(text)` writes `release.json` there and returns its path:

```ts
describe('readRelease', () => {
  it.each(['3.0.0', '3.1.0-rc.1'])('names the release after version %s', (version) => {
    expect(readRelease(write(JSON.stringify({ version })))).toBe(`bagheera-api@${version}`);
  });

  it('returns nothing without the file', () => {
    expect(readRelease(join(directory, 'absent.json'))).toBeUndefined();
  });

  it.each([
    ['no version', '{}'],
    ['an empty one', '{"version":""}'],
    ['a blank one', '{"version":"  "}'],
    ['a number', '{"version":3}'],
  ])('throws on a file with %s', (_label, text) => {
    expect(() => readRelease(write(text))).toThrow('has no version');
  });

  it('throws on malformed JSON', () => {
    expect(() => readRelease(write('{'))).toThrow(SyntaxError);
  });

  it('throws on a path it cannot read', () => {
    expect(() => readRelease(directory)).toThrow('EISDIR');
  });
});
```

In `sentry.spec.ts`, add `vi.mock('./release', () => ({ readRelease: vi.fn() }));`, then inside `describe('initSentry')`:

```ts
it('names the release', () => {
  process.env.SENTRY_DSN = 'https://key@example.invalid/1';
  vi.mocked(readRelease).mockReturnValueOnce('bagheera-api@3.0.0');

  initSentry();

  expect(vi.mocked(Sentry.init).mock.calls[0][0]).toMatchObject({
    release: 'bagheera-api@3.0.0',
  });
});

it('passes no release option without one, leaving SENTRY_RELEASE to the SDK', () => {
  process.env.SENTRY_DSN = 'https://key@example.invalid/1';

  initSentry();

  expect(vi.mocked(Sentry.init).mock.calls[0][0]).not.toHaveProperty('release');
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `make exec-api CMD="pnpm test logging/release.spec.ts logging/sentry.spec.ts"`
Expected: FAIL (`./release` not found).

- [ ] **Step 3: Implement**

- `release.ts`: `readRelease` as above. Only an `ENOENT` read error returns `undefined`; the missing-version error message is `` `${file} has no version` ``. Import nothing beyond `node:fs` and `node:path`: `main.ts` runs this before the rest of the app loads.
- `sentry.ts`: call `readRelease()` after the DSN check, and spread `release` into `Sentry.init` only when defined.
- `Dockerfile.api`, `runtime` stage, beside the other `COPY --from=build` lines, with a one-line comment saying `initSentry` reads it: `COPY --from=build --chown=node:node /app/package.json ./release.json`
- `docs/deploying.md`: in "Deploying and rolling back", say that `curl -s https://<your domain>/ | grep -o '<meta name="version"[^>]*>'` shows the running web version, and that Sentry releases are named `bagheera-web@x.y.z` and `bagheera-api@x.y.z`.

- [ ] **Step 4: Verify**

Run: `make exec-api CMD="pnpm test logging/release.spec.ts logging/sentry.spec.ts"` — PASS.
Run:

```bash
docker build -f docker/Dockerfile.api -t bagheera-api:version-check .
docker run --rm --entrypoint node bagheera-api:version-check -e \
  "console.log(require('/app/dist/logging/release').readRelease())"
docker image rm bagheera-api:version-check
```

Expected: `bagheera-api@<version>` with the root `package.json` version.

Commit message: `feat(api): name the Sentry release after the app version`

---

### Task 3: Final checks

- [ ] **Step 1:** `make exec-api CMD="pnpm test:cov"` and `make exec-web CMD="pnpm test:cov"` — coverage not lower than the figures noted before Task 1.
- [ ] **Step 2:** `make precommit` — exits 0. Fix and re-run if not.
- [ ] **Step 3:** `make test-e2e` — the whole suite passes.
- [ ] **Step 4:** Run the `security-review` skill on the diff. The version being readable without signing in is accepted by the spec.
- [ ] **Step 5:** `git status` — only the files of this plan and its two documents changed.
