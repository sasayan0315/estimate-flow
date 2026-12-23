.PHONY: install dev build start test e2e

FRONT := pnpm --dir frontend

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

test: ## Goのテスト、型チェック、lint
	cd backend && go vet ./... && go test -race ./...
	$(FRONT) typecheck
	$(FRONT) lint

e2e: ## 実ブラウザでの操作確認（サーバーは自動で起動・終了する）
	$(FRONT) e2e
