# Keeps docker/Dockerfile.playwright's browser image on the @playwright/test version.
export PLAYWRIGHT_VERSION := $(shell sed -n 's/.*"@playwright\/test": "^\{0,1\}\([0-9.]*\)".*/\1/p' apps/web/package.json)
# Lets docker/Dockerfile.api's dev stage add its `node` user to a group
# matching this host's docker.sock gid, so `pnpm test:integration`
# (Testcontainers) can reach it without `docker compose exec -u root`.
export DOCKER_GID := $(shell stat -c %g /var/run/docker.sock)

# A linked git worktree gets its own Compose project and host ports, so its
# stack, volumes and database never collide with the main checkout's (or, worse,
# silently run its tests against the main checkout's containers, which mount the
# main checkout's code). The main checkout keeps project `docker` and the default ports.
GIT_DIR := $(shell git rev-parse --path-format=absolute --git-dir 2>/dev/null)
GIT_COMMON_DIR := $(shell git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)
MAIN_ROOT := $(if $(GIT_COMMON_DIR),$(patsubst %/.git,%,$(GIT_COMMON_DIR)),.)
COMPOSE_FILES := -f docker/compose.yml
ifneq ($(GIT_DIR),$(GIT_COMMON_DIR))
COMPOSE_FILES += -f docker/compose.worktree.yml
# Compose reads the api's env_file for every command (check, ps, down, ...), and a fresh worktree has none
# (it is gitignored): copy the main checkout's, or fall back to the example, whatever the target.
ifeq ($(wildcard apps/api/.env),)
$(shell cp '$(if $(wildcard $(MAIN_ROOT)/apps/api/.env),$(MAIN_ROOT)/apps/api/.env,apps/api/.env.example)' apps/api/.env)
endif
# The main checkout's exported member and passkeys (make demo-passkey), which the api turns into demo data at startup.
ifeq ($(wildcard apps/api/demo-passkey.json),)
ifneq ($(wildcard $(MAIN_ROOT)/apps/api/demo-passkey.json),)
$(shell cp '$(MAIN_ROOT)/apps/api/demo-passkey.json' apps/api/demo-passkey.json)
endif
endif
export WORKTREE_GIT_COMMON_DIR := $(GIT_COMMON_DIR)
WT := $(shell scripts/worktree-slug.sh '$(notdir $(CURDIR))')
# shortcut: a hash of the name picks the slot, so two worktrees can share one (about 1 in 90):
# `make up` then fails on a port already allocated; pass SLOT=<1-90> to pick another.
SLOT ?= $(shell printf %s '$(WT)' | cksum | awk '{print $$1 % 90 + 1}')
ifeq ($(filter $(SLOT),$(shell seq 1 90)),)
$(error SLOT must be a number from 1 to 90, got '$(SLOT)')
endif
# `wt` keeps it apart from the e2e projects, bagheera-e2e-<name>: no worktree name can make one equal the other.
export COMPOSE_PROJECT_NAME := bagheera-wt-$(WT)
export API_PORT := $(shell echo $$((3000 + $(SLOT))))
export WEB_PORT := $(shell echo $$((5173 + $(SLOT))))
export POSTGRES_PORT := $(shell echo $$((5432 + $(SLOT))))
export VALKEY_PORT := $(shell echo $$((6379 + $(SLOT))))
export MAILPIT_SMTP_PORT := $(shell echo $$((1025 + $(SLOT))))
export MAILPIT_HTTP_PORT := $(shell echo $$((8025 + $(SLOT))))
endif

COMPOSE := docker compose $(COMPOSE_FILES)
COMPOSE_E2E := docker compose -p bagheera-e2e$(if $(WT),-$(WT)) $(COMPOSE_FILES) -f docker/compose.e2e.yml

.PHONY: help check prepush build build-images deploy up down urls demo-passkey demo-data worktree-clean ps shell-api shell-web exec-api exec-web migrate test test-unit test-integration test-e2e test-backup test-postgres lint format

help: ## Show this help
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-15s\033[0m %s\n", $$1, $$2}'

# The checks are the root package.json `check:*` scripts, the same ones CI's
# lint job runs by name; the `check` compose service has the whole workspace
# installed. `make check-<name>` runs a single one, e.g. `make check-knip`.
# --build: the image is otherwise reused as is, so a change to docker/Dockerfile.check (a new tool a check needs)
# would not reach a checkout that built it before; from the layer cache it costs a second.
check: ## Run every root check:* script (lint, format, types, specs, hooks, worktree, shellcheck, image-age, audit, dedupe, knip)
	$(COMPOSE) run --rm --build check pnpm run check

check-%:
	$(COMPOSE) run --rm --build check pnpm run check:$*

# Order matters: format and lint rewrite files, check then verifies them.
prepush: format lint check build test-unit ## Everything CLAUDE.md asks before a push, except tests-in-sync and the security-review skill
	@# A push sends commits only: what format/lint rewrote, or was never committed, must not pass.
	@changes="$$(git status --porcelain)" && test -z "$$changes" || { git status --short; echo 'Uncommitted changes: commit them, then run make prepush again.' >&2; exit 1; }

build: ## Build api + web and their packages/* deps, as CI's Build job does
	$(COMPOSE) exec --workdir /app api pnpm --filter api... build
	$(COMPOSE) exec --workdir /app web pnpm --filter web... build

build-images: ## Build Docker images
	$(COMPOSE) build

# Not dev tooling: it runs the `uc` CLI installed on this machine, which only
# talks to the production host over SSH (scripts/deploy.sh).
deploy: ## Roll published images out to production: make deploy [TAG=<version>], latest release by default
	@# A worktree's COMPOSE_PROJECT_NAME would override compose.prod.yml's `name: bagheera`.
	env -u COMPOSE_PROJECT_NAME scripts/deploy.sh $(TAG)

# packages/*/dist is gitignored and the api imports it: a fresh checkout or worktree has none, and
# without it the api never compiles. Built once; later edits to packages/*/src are a manual rebuild (CLAUDE.md).
packages/money/dist:
	$(COMPOSE) run --rm --no-deps --workdir /app api pnpm --filter 'api^...' build || { rm -rf packages/*/dist; exit 1; }

up: packages/money/dist

up: ## Start stack: make up [UP_ARGS="-d --wait"] to detach and wait until healthy
	$(COMPOSE) up $(UP_ARGS)

down: ## Stop stack: make down [DOWN_ARGS=-v] to drop its volumes too
	$(COMPOSE) down $(DOWN_ARGS)

urls: ## Print this checkout's local URLs
	@echo 'Web      http://localhost:$(or $(WEB_PORT),5173)'
	@echo 'API      http://localhost:$(or $(API_PORT),3000)/api/docs'
	@echo 'Mailpit  http://localhost:$(or $(MAILPIT_HTTP_PORT),8025)'

# Run in the main checkout, once: every worktree created afterwards copies the file and its api imports it.
demo-passkey: ## Export this database's member and passkeys for the worktrees' demo data: make demo-passkey [EMAIL=<address>]
	$(COMPOSE) exec --workdir /app/apps/api -e DEMO_EMAIL='$(EMAIL)' api pnpm db:demo:export

demo-data: ## Add the exported member, passkeys and demo dataset to this database (a worktree's api does it at startup)
	$(COMPOSE) exec --workdir /app/apps/api api pnpm db:demo

# Run from another checkout (usually the main one): a worktree cannot remove the directory it runs in.
worktree-clean: ## Remove a worktree, its stack and volumes: make worktree-clean WORKTREE=<directory name> [FORCE=1]
	@scripts/worktree-clean.sh '$(WORKTREE)' '$(FORCE)'

ps: ## List containers
	$(COMPOSE) ps

shell-api: ## Shell into api container
	$(COMPOSE) exec api sh

shell-web: ## Shell into web container
	$(COMPOSE) exec web sh

exec-api: ## Run CMD in the api container from apps/api, e.g. make exec-api CMD="pnpm test:cov"
	$(COMPOSE) exec --workdir /app/apps/api api $(CMD)

exec-web: ## Run CMD in the web container from apps/web, e.g. make exec-web CMD="pnpm generate:api-client"
	$(COMPOSE) exec --workdir /app/apps/web web $(CMD)

migrate: ## Run db migrations
	$(COMPOSE) exec --workdir /app/apps/api api pnpm db:migrate

test: test-unit test-integration test-e2e ## Run unit + integration + e2e tests

test-unit: ## Run api + web + packages/* unit tests
	$(COMPOSE) exec --workdir /app/packages/money api pnpm test
	$(COMPOSE) exec --workdir /app/packages/reference-data api pnpm test
	$(COMPOSE) exec --workdir /app/apps/api api pnpm test
	$(COMPOSE) exec --workdir /app/apps/web web pnpm test

test-integration: ## Run api integration tests
	$(COMPOSE) exec --workdir /app/apps/api api pnpm test:integration

test-e2e: ## Run e2e tests; E2E_ARGS="auth.spec.ts" narrows to matching specs
	# packages/*/dist is gitignored: a fresh checkout has none, and without it the api never compiles.
	$(COMPOSE_E2E) run --rm --no-deps --workdir /app api pnpm --filter 'api^...' build
	$(COMPOSE_E2E) --profile e2e build playwright
	# --wait bounds the wait (db:migrate runs as part of the api's startup command).
	$(COMPOSE_E2E) up -d --build --wait --wait-timeout 300 || { $(COMPOSE_E2E) logs api; $(COMPOSE_E2E) down -v; exit 1; }
	$(COMPOSE_E2E) exec --workdir /app/apps/api api pnpm db:seed
	$(COMPOSE_E2E) --profile e2e run --rm playwright; status=$$?; $(COMPOSE_E2E) --profile e2e down -v; exit $$status

# docker-run.sh builds the image, starts Postgres and Mailpit on a private
# network, runs the tests and removes them, whatever the outcome.
test-backup: ## Run the backup container's tests (shell, against real Postgres and Mailpit)
	docker/backup/test/docker-run.sh

test-postgres: ## Run the postgres image's upgrade tests (shell, against real Postgres)
	docker/postgres/test/run.sh

lint: ## Lint whole repo
	$(COMPOSE) exec --workdir /app/packages/money api pnpm lint
	$(COMPOSE) exec --workdir /app/packages/reference-data api pnpm lint
	$(COMPOSE) exec --workdir /app/apps/api api pnpm lint
	$(COMPOSE) exec --workdir /app/apps/web web pnpm lint

format: ## Format whole repo
	$(COMPOSE) exec --workdir /app/packages/money api pnpm format
	$(COMPOSE) exec --workdir /app/packages/reference-data api pnpm format
	$(COMPOSE) exec --workdir /app/apps/api api pnpm format
	$(COMPOSE) exec --workdir /app/apps/web web pnpm format
	$(COMPOSE) run --rm check pnpm format
