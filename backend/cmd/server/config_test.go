package main

import (
	"slices"
	"testing"
)

func TestLoadConfig(t *testing.T) {
	local := []string{"http://localhost:3000", "http://127.0.0.1:3000"}
	tests := []struct {
		name    string
		env     map[string]string
		addr    string
		origins []string
		wantErr bool
	}{
		{"既定値は手元からだけ届く", nil, "127.0.0.1:8787", local, false},
		{"コンテナ", map[string]string{"HOST": "0.0.0.0", "PORT": "8080"}, "0.0.0.0:8080", local, false},
		{"オリジンの空白・末尾の/・空要素を除く", map[string]string{"CORS_ALLOW_ORIGINS": " https://a.example/ ,, https://b.example"}, "127.0.0.1:8787", []string{"https://a.example", "https://b.example"}, false},
		{"数値でないPORT", map[string]string{"PORT": "http"}, "", nil, true},
		{"範囲外のPORT", map[string]string{"PORT": "70000"}, "", nil, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c, err := loadConfig(func(k string) string { return tt.env[k] })
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if c.addr != tt.addr || !slices.Equal(c.origins, tt.origins) {
				t.Errorf("config = %+v", c)
			}
		})
	}
}
