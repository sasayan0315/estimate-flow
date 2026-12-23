package main

import (
	"fmt"
	"net"
	"strconv"
	"strings"
)

// config は環境変数から決まる起動設定。
type config struct {
	addr    string
	origins []string
}

// loadConfig は環境変数を読む。
//
//   - PORT：既定は 8787。Cloud Run などはこの変数で待ち受けポートを渡す。
//   - HOST：既定は 127.0.0.1。手元で起動しただけで同じネットワークへ公開しないため。
//     コンテナでは外から届く必要があるので、Dockerfile が 0.0.0.0 を指定する。
//   - CORS_ALLOW_ORIGINS：ブラウザから直接呼ぶことを許すオリジン。カンマ区切り。
func loadConfig(getenv func(string) string) (config, error) {
	env := func(key, fallback string) string {
		if v := strings.TrimSpace(getenv(key)); v != "" {
			return v
		}
		return fallback
	}

	port := env("PORT", "8787")
	if n, err := strconv.Atoi(port); err != nil || n < 1 || n > 65535 {
		return config{}, fmt.Errorf("PORT は1〜65535の数値で指定してください: %q", port)
	}

	c := config{addr: net.JoinHostPort(env("HOST", "127.0.0.1"), port)}
	for o := range strings.SplitSeq(env("CORS_ALLOW_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"), ",") {
		// ブラウザの Origin は末尾に / が付かない。URLを貼り付けた設定でも一致させる。
		if o = strings.TrimSuffix(strings.TrimSpace(o), "/"); o != "" {
			c.origins = append(c.origins, o)
		}
	}
	return c, nil
}
