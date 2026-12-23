# syntax=docker/dockerfile:1

# ビルドは手元のCPUのまま行い、配備先（TARGETARCH）向けにクロスコンパイルする。
FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY cmd ./cmd
COPY internal ./internal
ARG TARGETOS TARGETARCH
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

# シェルもパッケージ管理も入っていない、非rootの実行専用イメージ。
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/server /server
# 既定の 127.0.0.1 ではコンテナの外から届かない。PORT は Cloud Run などが上書きする。
ENV HOST=0.0.0.0 PORT=8787
EXPOSE 8787
ENTRYPOINT ["/server"]
