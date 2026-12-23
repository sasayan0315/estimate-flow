.PHONY: help install dev build start fmt test e2e docker

FRONT := pnpm --dir frontend

help: ## コマンドの一覧
	@grep -E '^[a-z0-9]+:.*## ' $(MAKEFILE_LIST) | awk -F ':.*## ' '{printf "  make %-8s %s\n", $$1, $$2}'

install: ## 依存関係を入れる
	$(FRONT) install

dev: ## Go（:8787）と Next.js（:3000）を同時に起動。Ctrl+C で両方止まる
	@trap 'kill 0' INT TERM EXIT; \
	(cd backend && go run ./cmd/server) & \
	$(FRONT) dev & \
	wait

build: ## 本番ビルド
	cd backend && go build -o bin/server ./cmd/server
	$(FRONT) build

start: build ## 本番ビルドを起動
	@trap 'kill 0' INT TERM EXIT; \
	./backend/bin/server & \
	$(FRONT) start & \
	wait

fmt: ## コードを整形する
	cd backend && gofmt -s -w .
	$(FRONT) format

test: ## 整形の確認、go vet、Goと画面の単体テスト、型チェック、lint
	@cd backend && files=$$(gofmt -s -l .) && if [ -n "$$files" ]; then echo "gofmt が必要: $$files"; exit 1; fi
	cd backend && go vet ./... && go test -race ./...
	$(FRONT) format:check
	$(FRONT) typecheck
	$(FRONT) lint
	$(FRONT) test

e2e: ## 実ブラウザでの操作確認（サーバーは自動で起動・終了する）
	$(FRONT) e2e

docker: ## APIの本番イメージを作る
	docker build -t estimateflow-api backend
