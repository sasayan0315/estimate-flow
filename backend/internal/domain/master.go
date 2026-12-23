package domain

// Customer は取引先マスタ。
type Customer struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Kana string `json:"kana"`
}

// Assignee は担当者マスタ。
type Assignee struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Product は商品マスタ。ID は Line.CatalogKey と対応する。
type Product struct {
	ID        string  `json:"id"`
	Kind      string  `json:"kind"`
	Category  int     `json:"category"`
	Name      string  `json:"name"`
	Spec      string  `json:"spec"`
	Unit      string  `json:"unit"`
	UnitCost  int64   `json:"unitCost"`
	UnitPrice int64   `json:"unitPrice"`
	Past      []int64 `json:"pastPrices"`
}

// EstimateKind は案件種別（明細の分類とPDF資料のひな形を決める）。
type EstimateKind struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	Categories []string `json:"categories"`
}

// Masters は画面の選択肢一式。
type Masters struct {
	Customers []Customer     `json:"customers"`
	Assignees []Assignee     `json:"assignees"`
	Products  []Product      `json:"products"`
	Kinds     []EstimateKind `json:"kinds"`
	Units     []string       `json:"units"`
}
