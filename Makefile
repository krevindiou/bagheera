# Keeps docker/Dockerfile.playwright's browser image on the @playwright/test version.
export PLAYWRIGHT_VERSION := $(shell sed -n 's/.*"@playwright\/test": "^\{0,1\}\([0-9.]*\)".*/\1/p' apps/web/package.json)
# Lets docker/Dockerfile.api's dev stage add its `node` user to a group
# matching this host's docker.sock gid, so `pnpm test:integration`
# (Testcontainers) can reach it without `docker compose exec -u root`.
export DOCKER_GID := $(shell stat -c %g /var/run/docker.sock)

# A directory name as a Compose project name: lower case, [a-z0-9_-] only.
slug = $(shell printf %s '$(1)' | tr 'A-Z' 'a-z' | tr -c 'a-z0-9_-' '-')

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
export WORKTREE_GIT_COMMON_DIR := $(GIT_COMMON_DIR)
WT := $(call slug,$(notdir $(CURDIR)))
# shortcut: a hash of the name picks the slot, so two worktrees can share one (about 1 in 90):
# `make up` then fails on a port already allocated; pass SLOT=<1-90> to pick another.
SLOT ?= $(shell printf %s '$(WT)' | cksum | awk '{print $$1 % 90 + 1}')
export COMPOSE_PROJECT_NAME := bagheera-$(WT)
export API_PORT := $(shell echo $$((3000 + $(SLOT))))
export WEB_PORT := $(shell echo $$((5173 + $(SLOT))))
export POSTGRES_PORT := $(shell echo $$((5432 + $(SLOT))))
export VALKEY_PORT := $(shell echo $$((6379 + $(SLOT))))
export MAILPIT_SMTP_PORT := $(shell echo $$((1025 + $(SLOT))))
export MAILPIT_HTTP_PORT := $(shell echo $$((8025 + $(SLOT))))
endif

COMPOSE := docker compose $(COMPOSE_FILES)
COMPOSE_E2E := docker compose -p bagheera-e2e$(if $(WT),-$(WT)) $(COMPOSE_FILES) -f docker/compose.e2e.yml

.PHONY: help check prepush build build-images deploy up down urls worktree-clean ps shell-api shell-web exec-api exec-web migrate test test-unit test-integration test-e2e test-backup test-postgres lint format

help: ## Show this help
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-15s\033[0m %s\n", $$1, $$2}'

# The checks are the root package.json `check:*` scripts, the same ones CI's
# lint job runs by name; the `check` compose service has the whole workspace
# installed. `make check-<name>` runs a single one, e.g. `make check-knip`.
check: ## Run every root check:* script (lint, format, types, specs, hooks, audit, dedupe, knip)
	$(COMPOSE) run --rm check pnpm run check

check-%:
	$(COMPOSE) run --rm check pnpm run check:$*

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

# The api container's env_file. A fresh worktree has none (it is gitignored): copy the main
# checkout's, or fall back to the example.
apps/api/.env:
	@src='$(MAIN_ROOT)/apps/api/.env'; [ -f "$$src" ] || src=apps/api/.env.example; cp "$$src" $@ && echo "Created $@ from $$src"

up test-e2e: apps/api/.env

# packages/*/dist is gitignored and the api imports it: a fresh checkout or worktree has none, and
# without it the api never compiles. Built once; later edits to packages/*/src are a manual rebuild (CLAUDE.md).
packages/money/dist:
	$(COMPOSE) run --rm --no-deps --workdir /app api pnpm --filter 'api^...' build

up: packages/money/dist

up: ## Start stack: make up [UP_ARGS="-d --wait"] to detach and wait until healthy
	$(COMPOSE) up $(UP_ARGS)

down: ## Stop stack: make down [DOWN_ARGS=-v] to drop its volumes too
	$(COMPOSE) down $(DOWN_ARGS)

urls: ## Print this checkout's local URLs
	@echo 'Web      http://localhost:$(or $(WEB_PORT),5173)'
	@echo 'API      http://localhost:$(or $(API_PORT),3000)/api/docs'
	@echo 'Mailpit  http://localhost:$(or $(MAILPIT_HTTP_PORT),8025)'

# Run from another checkout (usually the main one): a worktree cannot remove the directory it runs in.
worktree-clean: ## Remove a worktree, its stack and volumes: make worktree-clean WORKTREE=<directory name> [FORCE=1]
	@test -n '$(WORKTREE)' || { echo 'Usage: make worktree-clean WORKTREE=<directory name> [FORCE=1]' >&2; exit 1; }
	@set -e; \
	dir=$$(git worktree list --porcelain | awk -v n='$(WORKTREE)' '/^worktree /{p=substr($$0,10); b=p; sub(".*/","",b); if (b==n) {print p; exit}}'); \
	test -n "$$dir" || { echo 'No worktree named $(WORKTREE).' >&2; exit 1; }; \
	test "$$dir" != '$(CURDIR)' || { echo 'Run it from another checkout.' >&2; exit 1; }; \
	branch=$$(git -C "$$dir" branch --show-current); \
	merged=; \
	head=$$(git -C "$$dir" rev-parse HEAD); \
	if [ -n "$$branch" ] && [ "$$(gh pr view "$$branch" --json state,headRefOid -q '.state + " " + .headRefOid' 2>/dev/null)" = "MERGED $$head" ]; then merged=1; fi; \
	if [ -z '$(FORCE)' ]; then \
		test -z "$$(git -C "$$dir" status --porcelain)" || { echo "Uncommitted changes in $$dir (FORCE=1 discards them)." >&2; exit 1; }; \
		[ -n "$$merged" ] || test -z "$$(git -C "$$dir" log --oneline HEAD --not --remotes | head -n 1)" || { echo "Commits of $$branch are not pushed and its PR is not merged (FORCE=1 discards them)." >&2; exit 1; }; \
	fi; \
	git worktree remove $(if $(FORCE),--force) "$$dir"; \
	docker compose -p "bagheera-$(call slug,$(WORKTREE))" down -v --remove-orphans; \
	docker compose -p "bagheera-e2e-$(call slug,$(WORKTREE))" down -v --remove-orphans; \
	if [ -n "$$merged" ]; then git branch -D "$$branch"; elif [ -n "$$branch" ]; then echo "Branch $$branch kept: its PR is not merged."; fi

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
