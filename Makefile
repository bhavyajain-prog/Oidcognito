.PHONY: help dev test check up down logs build reset

help: ## list targets
	@grep -E '^[a-z]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-8s %s\n", $$1, $$2}'

dev: ## run locally (no Docker) on :5174
	node src/server.ts

test: ## run the end-to-end tests
	node --test

check: ## type-check with tsc
	npx tsc

build: ## build the Docker image
	docker compose build

up: ## start the container in the background
	docker compose up -d --build

down: ## stop the container (users are kept)
	docker compose down

logs: ## follow container logs
	docker compose logs -f

reset: ## stop and DELETE saved users and signing key
	docker compose down -v
