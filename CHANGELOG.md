# Changelog

## [3.1.0](https://github.com/krevindiou/bagheera/compare/v3.0.0...v3.1.0) (2026-12-12)


### Features

* **api:** name a new passkey after its authenticator ([6189281](https://github.com/krevindiou/bagheera/commit/618928174275339d019282e335a7ec7cd2c7793e))
* **api:** name the Sentry release after the app version ([c7c530f](https://github.com/krevindiou/bagheera/commit/c7c530f138995c5287aad34ff5092044ff81daf3))
* name a passkey at sign-up and rename it afterwards ([2672a38](https://github.com/krevindiou/bagheera/commit/2672a38764a6ba7d0951fd0bb2e80eaefa3e412f))
* **web:** add the clock icon to the scheduled operations button ([e36a113](https://github.com/krevindiou/bagheera/commit/e36a113059531206cb0b105cd8ddc39a3930d1e8))
* **web:** clean pasted amounts in amount fields ([eb657d6](https://github.com/krevindiou/bagheera/commit/eb657d630b4691b93e0434443c0cfae58b4c6acc))
* **web:** give the scheduled operations page the wide layout ([0f3e1fe](https://github.com/krevindiou/bagheera/commit/0f3e1fee9bc499a8c3f0aa47130a82de1d5bc554))
* **web:** group report creation under a single button ([d66b8e8](https://github.com/krevindiou/bagheera/commit/d66b8e8f7ee0d45c98d314152e4b2922cfd3a4c9))
* **web:** put the app version in the page source and Sentry reports ([c00aeed](https://github.com/krevindiou/bagheera/commit/c00aeed01d8cedaa2393d3d4c0db3a658bb8639a))
* **web:** suggest known third parties in the import label editor and the search panel ([27d6bf5](https://github.com/krevindiou/bagheera/commit/27d6bf5086fc10f91ff0f7827ec120a406b7d71c))
* **web:** suggest known third parties in the report filter ([08eade4](https://github.com/krevindiou/bagheera/commit/08eade47bfa560027cfbfadafd12331fb7aae02b))


### Bug Fixes

* **api:** count quota on the create's transaction, not the pool ([02091ac](https://github.com/krevindiou/bagheera/commit/02091ac5f68fad3e36636a84481c9248a6d31ae8))
* **api:** expose the currency enum on account response DTOs ([46bad42](https://github.com/krevindiou/bagheera/commit/46bad4220b4b017077cff3920e0e06bc575829cf))
* **api:** ignore internal transfers in the biggest income and expense ([91a78e4](https://github.com/krevindiou/bagheera/commit/91a78e498eaf00aeac059b0a3da31c1bfab1382a))
* **api:** preload Sentry's init with node --import in production ([6ff0275](https://github.com/krevindiou/bagheera/commit/6ff02755eae928b141b7dd206edac80a29530afb))
* **api:** prune security events even when the sweep's catch-ups fail ([c50c07c](https://github.com/krevindiou/bagheera/commit/c50c07cfbe99bdce7fb4346c2835f7cc522bfd5b))
* **api:** prune security events older than a year ([ab49bf8](https://github.com/krevindiou/bagheera/commit/ab49bf85c9f61ce4e032207db088f828bf885158))
* **ci:** key the apk upgrade rebuild on the run attempt ([9881af6](https://github.com/krevindiou/bagheera/commit/9881af6b4fc1bfcb1ff1dbaf34d4732fe06e36ee))
* **deps:** clear OSV findings on minimatch and vue-i18n ([9f90648](https://github.com/krevindiou/bagheera/commit/9f90648e5627fc7055a1aa395e404bcd3da5bf65))
* **deps:** update cross-spawn and glob for security advisories ([4c97f23](https://github.com/krevindiou/bagheera/commit/4c97f23672fbbb1157969cab7794a32447550f28))
* **deps:** update minor and patch updates ([172678c](https://github.com/krevindiou/bagheera/commit/172678cdde8f61a1ddbecb79cec52fa3bf32d607))
* **docker:** rebuild the apk upgrade layer on every CI image build ([dbbbd97](https://github.com/krevindiou/bagheera/commit/dbbbd9770d9ceafd38bf86611ad6e8523f32bd62))
* handle review findings on passkey rename and naming ([2fd07ac](https://github.com/krevindiou/bagheera/commit/2fd07acdc85f0a8f2780e1e913547a9e8ebfc49b))
* **money:** keep toMajorUnits exact at the scale's own decimals ([79316e6](https://github.com/krevindiou/bagheera/commit/79316e60190718274925e5688a69b9bfff0b2d3b))
* open the name editor on the id the API returns for a new passkey ([f0c2ba6](https://github.com/krevindiou/bagheera/commit/f0c2ba69284745b2a4e495618194da0e38122404))
* **reports:** build the distribution sides by name ([dad8ec7](https://github.com/krevindiou/bagheera/commit/dad8ec7df1ec99f293fbf5afd8f806a67a8e97dd))
* type the WebAuthn endpoints in the generated API client ([d8e7fec](https://github.com/krevindiou/bagheera/commit/d8e7fecfdbb526293e0a442d12c001e48c4b3b7c))
* **web:** cap the report third-party filter at its column width ([7478786](https://github.com/krevindiou/bagheera/commit/7478786dd68c92ca5217aa6beea454fabda7a084))
* **web:** close popover menus when attention moves elsewhere ([bf4a311](https://github.com/krevindiou/bagheera/commit/bf4a3110bf0d499976848a04a956b6d7d8c05f03))
* **web:** draw charts in the accent until the accounts load ([5285c50](https://github.com/krevindiou/bagheera/commit/5285c500f5b6cd2bd0e9bd7eefc77bfada1312c5))
* **web:** drop the no-op type from the new third-party suggestions ([57af68c](https://github.com/krevindiou/bagheera/commit/57af68c68315b0651da220fb17229b8324b82293))
* **web:** fall back to the palette when the accounts fail to load ([9ef6750](https://github.com/krevindiou/bagheera/commit/9ef675043d72d5f24ea8be7a80a9cd23c35cbf65))
* **web:** group report form accounts by bank ([99a3f30](https://github.com/krevindiou/bagheera/commit/99a3f307e5a30671d37af8f550a00d34306291de))
* **web:** group transfer account choices by bank ([c67787a](https://github.com/krevindiou/bagheera/commit/c67787abf0fed10434846466aff9c913b00e9371))
* **web:** harden pasted amount cleaning ([8302dfa](https://github.com/krevindiou/bagheera/commit/8302dfa847eae7205abe8d4a9cb12dc9a4f2e5a6))
* **web:** harden the passkey name inputs after review ([14b78d4](https://github.com/krevindiou/bagheera/commit/14b78d49407928c1c16e7d21b026a58983d6b7a9))
* **web:** hide chart point markers on long histories ([d0d18b7](https://github.com/krevindiou/bagheera/commit/d0d18b7b318a0e29afce841f042a0725838ca9b9))
* **web:** key account option groups by position, list the outside transfer first ([4e5a6d3](https://github.com/krevindiou/bagheera/commit/4e5a6d30f6792d0be3b3d71d51d5cc8af64d8693))
* **web:** take the import's touched accounts before confirming ([01b5980](https://github.com/krevindiou/bagheera/commit/01b5980cc4ad767ddcbbf0fe6f1ef7fcb0a70e95))


### Performance Improvements

* **api:** generate a scheduler's occurrences in one batch ([2fe0738](https://github.com/krevindiou/bagheera/commit/2fe07386b367b5c102b7b03576ec8530035fb85c))

## [3.0.0](https://github.com/krevindiou/bagheera/compare/v2.1.0...v3.0.0) (2026-11-28)


### ⚠ BREAKING CHANGES

* production runs the new bagheera-postgres image, whose package must be made public before the first deploy. Rolling back after the upgrade starts the data as it was on upgrade day.

### Features

* **import:** hold a statement for an hour after its latest preview ([e42925c](https://github.com/krevindiou/bagheera/commit/e42925c8424463c2e54860bd18a6b38cc62d03fd))
* **postgres:** add an image that upgrades the previous major on start ([69d628f](https://github.com/krevindiou/bagheera/commit/69d628f8958bb7471988c4b204fc245a4f81be59))
* **postgres:** refuse unsafe states and keep the old cluster on failure ([7639c17](https://github.com/krevindiou/bagheera/commit/7639c17e97f5e14f87bad5caec8bf29fd310b71e))
* run Postgres from an image that upgrades 18 to 19 on start ([1f4fba5](https://github.com/krevindiou/bagheera/commit/1f4fba5bdcbea4da3cacca8c8c4e0c230f695601))


### Bug Fixes

* **import:** evict and refresh held statements atomically ([5dbbd7c](https://github.com/krevindiou/bagheera/commit/5dbbd7c733636982229455f6cf1ca74155e69a55))
* **postgres:** drop the base gosu binary from the image scan ([6f5170a](https://github.com/krevindiou/bagheera/commit/6f5170a30a893f991b260fc479d9e142f2e456fd))
* **postgres:** lock the volume and close gaps found in review ([847719f](https://github.com/krevindiou/bagheera/commit/847719fd4eafb2704d8145c54273a5724c24f22f))
* **postgres:** never start beside a running server, and stop cleanly ([572b70f](https://github.com/krevindiou/bagheera/commit/572b70f53763e7965b20bc3f078a418c295b27f8))

## [2.1.0](https://github.com/krevindiou/bagheera/compare/v2.0.0...v2.1.0) (2026-11-27)


### Features

* **web:** collapse closed banks on the accounts page ([3e4a805](https://github.com/krevindiou/bagheera/commit/3e4a8051fef16c04c79fa8acae144e68ce141c7a))


### Bug Fixes

* **web:** wait for accounts and reword the close-bank confirmation ([800e256](https://github.com/krevindiou/bagheera/commit/800e2565f1400f8e22a5f32c48c84ca91ef07432))

## [2.0.0](https://github.com/krevindiou/bagheera/compare/v1.0.4...v2.0.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* **backup:** backups no longer run from GitHub Actions. The new backup service needs at least one destination configured in docker/prod.env (BACKUP_* variables) or BACKUP_DISABLED=true, otherwise make deploy fails at the backup-validate pre-deploy step. The secrets BACKUP_SSH_PRIVATE_KEY, DEPLOY_HOST and DEPLOY_HOST_KNOWN_HOSTS and the host-side backup user are no longer used. The bagheera-backup GHCR package must be made public after its first publish.

### Features

* **backup:** add backup image, test harness and config validation ([c9a643a](https://github.com/krevindiou/bagheera/commit/c9a643a6e9c1ebb5bf3a6e25bf9a808501865826))
* **backup:** add backup-run with the restic destination ([c46acc4](https://github.com/krevindiou/bagheera/commit/c46acc4e5d8d53759f319b6f364d75e53f221801))
* **backup:** add entrypoint, scheduler, SFTP material and healthcheck ([43bd8b4](https://github.com/krevindiou/bagheera/commit/43bd8b43022a1feedaa5709ec7493a29b687fe07))
* **backup:** add failure alerts, success report and weekly restic check ([2bcc5e1](https://github.com/krevindiou/bagheera/commit/2bcc5e1c3594b5b842097fe99fff6c9fa41c5ced))
* **backup:** add the age-encrypted email destination ([462f522](https://github.com/krevindiou/bagheera/commit/462f522a26b176b435e97625d0a4cdc77983efb9))
* **backup:** replace the GitHub-triggered backup with the backup container ([d5c0a9d](https://github.com/krevindiou/bagheera/commit/d5c0a9d11e9c3a0a95f0c6970bb941c80276d35d))
* **backup:** wire the backup service into the stack, CI and image pipeline ([04b3f81](https://github.com/krevindiou/bagheera/commit/04b3f81eb2ee9cb900a74a6adbfd1efeb68250d6))


### Bug Fixes

* **backup:** fix review findings ([be46d4b](https://github.com/krevindiou/bagheera/commit/be46d4bb375d4502eaf6fba988476104755ebb2e))
* **backup:** harden after the final review ([7b14880](https://github.com/krevindiou/bagheera/commit/7b1488085b993b5ef333d1459417d8e173a3d3f8))

## [1.0.4](https://github.com/krevindiou/bagheera/compare/v1.0.3...v1.0.4) (2026-11-19)


### Miscellaneous Chores

* release 1.0.4 ([706234b](https://github.com/krevindiou/bagheera/commit/706234b151587348df262fec2eb0d3c7bf8a3502))

## [1.0.3](https://github.com/krevindiou/bagheera/compare/v1.0.2...v1.0.3) (2026-11-19)


### Bug Fixes

* **ci:** let the e2e containers write to the runner checkout ([e9cd497](https://github.com/krevindiou/bagheera/commit/e9cd4970cec506912d66f7ed2b0b0b71f53cce38))

## [1.0.2](https://github.com/krevindiou/bagheera/compare/v1.0.1...v1.0.2) (2026-11-19)


### Bug Fixes

* **e2e:** build workspace packages and bound the api health wait ([84704b0](https://github.com/krevindiou/bagheera/commit/84704b0b5576b25635f1f289c07ae3856bca9270))

## [1.0.1](https://github.com/krevindiou/bagheera/compare/v1.0.0...v1.0.1) (2026-11-19)


### Features

* **reference-data:** add bakery, bars, butcher, markets and wine food categories ([2e31938](https://github.com/krevindiou/bagheera/commit/2e31938fcc4c9f6e0e7c2d819ecd2a6339829b19))
* **web:** show the account balances after an import in its preview ([2a309a6](https://github.com/krevindiou/bagheera/commit/2a309a684ff44d6e60bb6fd9e306113c70705e41))


### Bug Fixes

* **api:** keep a report narrowed when its only accounts were deleted ([1280265](https://github.com/krevindiou/bagheera/commit/12802654ffd086746a913c3d36adea6504cda566))
* **ci:** prefix the pinned Snyk CLI version with v ([71d9e27](https://github.com/krevindiou/bagheera/commit/71d9e278c30c7f75922437486ad9a6f641725a24))
* **deps:** dedupe unplugin ([cadff45](https://github.com/krevindiou/bagheera/commit/cadff45d77b8c834107333ae69cb49cbb51f3ddd))
* **deps:** force esbuild &gt;=0.28.1 and minimatch &gt;=11.0.1 ([7c1228a](https://github.com/krevindiou/bagheera/commit/7c1228a701e21672e2a37007d4a72096182cb598))
* **deps:** update minor and patch updates ([8391a7a](https://github.com/krevindiou/bagheera/commit/8391a7a81b72a96b8f77f6a276881d4ca1d755c1))
* **deps:** upgrade nodemailer to 10.5.0 and force qs &gt;=6.16.2 ([ddef129](https://github.com/krevindiou/bagheera/commit/ddef129c2e04048ad2a01eed4c808337ff547b33))
* **web:** keep each tab's operation search paging on its own criteria ([a6ae382](https://github.com/krevindiou/bagheera/commit/a6ae382077e42925169615301409b1b1cded41b8))
* **web:** keep the dashboard on screen when a chart range change fails ([433e2f4](https://github.com/krevindiou/bagheera/commit/433e2f4df0100b53f85f8925b65c60604aaeb899))
* **web:** reload an open report chart when its report is saved ([d26a6d3](https://github.com/krevindiou/bagheera/commit/d26a6d3f6d8fe872022e3bfe6914e678fa12ba93))
* **web:** step back to the last page when a schedulers page comes back empty ([38e2a0f](https://github.com/krevindiou/bagheera/commit/38e2a0f20fe80629411958916f739ca0043cae98))
* **web:** step back to the last page when an operations page comes back empty ([0542408](https://github.com/krevindiou/bagheera/commit/0542408f06666121638ca1f82645587c7df1c196))
* **web:** store the time zone that was sent, not one picked while saving ([1374285](https://github.com/krevindiou/bagheera/commit/1374285d8b6370333bf91133430b83c03b3196f8))


### Performance Improvements

* **api:** index the operation payee for contains searches ([717e100](https://github.com/krevindiou/bagheera/commit/717e1009a39bde19d21d6f53b246ca6003f55682))


### Miscellaneous Chores

* release 1.0.1 ([9ab96f8](https://github.com/krevindiou/bagheera/commit/9ab96f8de4d2afe21ea8b67b67b61eb73a6ec461))


### Continuous Integration

* publish images on release-please releases instead of every push ([c1a4220](https://github.com/krevindiou/bagheera/commit/c1a4220a5925b3d4b96809c3ee6ee7494f95f82b))

## 1.0.0 (2026-11-18)


### Features

* **reference-data:** add bakery, bars, butcher, markets and wine food categories ([2e31938](https://github.com/krevindiou/bagheera/commit/2e31938fcc4c9f6e0e7c2d819ecd2a6339829b19))
* **web:** show the account balances after an import in its preview ([2a309a6](https://github.com/krevindiou/bagheera/commit/2a309a684ff44d6e60bb6fd9e306113c70705e41))


### Bug Fixes

* **api:** keep a report narrowed when its only accounts were deleted ([1280265](https://github.com/krevindiou/bagheera/commit/12802654ffd086746a913c3d36adea6504cda566))
* **ci:** prefix the pinned Snyk CLI version with v ([71d9e27](https://github.com/krevindiou/bagheera/commit/71d9e278c30c7f75922437486ad9a6f641725a24))
* **deps:** dedupe unplugin ([cadff45](https://github.com/krevindiou/bagheera/commit/cadff45d77b8c834107333ae69cb49cbb51f3ddd))
* **deps:** force esbuild &gt;=0.28.1 and minimatch &gt;=11.0.1 ([7c1228a](https://github.com/krevindiou/bagheera/commit/7c1228a701e21672e2a37007d4a72096182cb598))
* **deps:** update minor and patch updates ([8391a7a](https://github.com/krevindiou/bagheera/commit/8391a7a81b72a96b8f77f6a276881d4ca1d755c1))
* **deps:** upgrade nodemailer to 10.5.0 and force qs &gt;=6.16.2 ([ddef129](https://github.com/krevindiou/bagheera/commit/ddef129c2e04048ad2a01eed4c808337ff547b33))
* **web:** keep each tab's operation search paging on its own criteria ([a6ae382](https://github.com/krevindiou/bagheera/commit/a6ae382077e42925169615301409b1b1cded41b8))
* **web:** keep the dashboard on screen when a chart range change fails ([433e2f4](https://github.com/krevindiou/bagheera/commit/433e2f4df0100b53f85f8925b65c60604aaeb899))
* **web:** reload an open report chart when its report is saved ([d26a6d3](https://github.com/krevindiou/bagheera/commit/d26a6d3f6d8fe872022e3bfe6914e678fa12ba93))
* **web:** step back to the last page when a schedulers page comes back empty ([38e2a0f](https://github.com/krevindiou/bagheera/commit/38e2a0f20fe80629411958916f739ca0043cae98))
* **web:** step back to the last page when an operations page comes back empty ([0542408](https://github.com/krevindiou/bagheera/commit/0542408f06666121638ca1f82645587c7df1c196))
* **web:** store the time zone that was sent, not one picked while saving ([1374285](https://github.com/krevindiou/bagheera/commit/1374285d8b6370333bf91133430b83c03b3196f8))


### Performance Improvements

* **api:** index the operation payee for contains searches ([717e100](https://github.com/krevindiou/bagheera/commit/717e1009a39bde19d21d6f53b246ca6003f55682))


### Continuous Integration

* publish images on release-please releases instead of every push ([c1a4220](https://github.com/krevindiou/bagheera/commit/c1a4220a5925b3d4b96809c3ee6ee7494f95f82b))
