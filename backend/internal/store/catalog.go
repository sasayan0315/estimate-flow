// Package store は架空データのカタログと、見積のインメモリ保管を受け持つ。
package store

import (
	"fmt"
	"math"
	"strconv"

	"estimateflow/internal/domain"
)

// Origin はカタログ品目の出どころ。AIデモがどの品目を拾うかを決める。
type Origin string

const (
	OriginTemplate Origin = "template" // 初期の下書きに入る品目
	OriginSpec     Origin = "spec"     // PDF資料にあるが、まだ計上されていない品目
	OriginFee      Origin = "fee"      // 過去案件から引用する諸経費
)

// Item はカタログ品目。単価・数量は案件規模1.0のときの値。
type Item struct {
	Key       string
	Origin    Origin
	Category  int
	Name      string
	Spec      string
	Quantity  float64
	Unit      string
	UnitCost  int64
	UnitPrice int64
	Kind      domain.SourceKind
	Note      string
	PastBase  int64 // 過去案件の平均単価。0は実績なし
}

// Template は案件種別ごとのPDF資料・分類・品目のひな形。
type Template struct {
	domain.EstimateKind
	Document string
	Items    []Item
	Cases    []domain.SimilarCase
}

const lumpSum = "式"

// ScaledQuantity は案件規模に合わせた数量。一式は数量ではなく金額が変わる。
func (it Item) ScaledQuantity(scale float64) float64 {
	if it.Unit == lumpSum {
		return it.Quantity
	}
	return math.Max(1, math.Round(it.Quantity*scale))
}

// ScaledPrice は案件規模に合わせた単価。
func (it Item) ScaledPrice(v int64, scale float64) int64 {
	if it.Unit != lumpSum || scale == 1 {
		return v
	}
	return int64(math.Round(float64(v)*scale/1000)) * 1000
}

// PastPrices は過去3案件の単価。
func (it Item) PastPrices(scale float64) []int64 {
	if it.PastBase == 0 {
		return []int64{}
	}
	base := float64(it.ScaledPrice(it.PastBase, scale))
	return []int64{domain.RoundPrice(base * 0.95), domain.RoundPrice(base), domain.RoundPrice(base * 1.05)}
}

// Line はカタログ品目から明細を作る。
func (it Item) Line(id string, scale float64, document string) domain.Line {
	qty := it.ScaledQuantity(scale)
	cost, price := it.ScaledPrice(it.UnitCost, scale), it.ScaledPrice(it.UnitPrice, scale)
	src := domain.Source{Kind: it.Kind, Note: it.Note}
	if it.Kind == domain.SourceAI || it.Kind == domain.SourceCheck {
		src.Document = document
		src.Page = 2 + it.Category
		src.Excerpt = fmt.Sprintf("%s　%s　%s%s", it.Name, it.Spec, strconv.FormatFloat(qty, 'f', -1, 64), it.Unit)
	}
	l := domain.Line{
		ID: id, CatalogKey: it.Key, Category: it.Category, Name: it.Name, Spec: it.Spec,
		Quantity: qty, Unit: it.Unit, UnitCost: &cost, UnitPrice: &price,
		Source: src, PastPrices: it.PastPrices(scale),
	}
	l.Recalc()
	return l
}

func item(o Origin, cat int, name, spec string, qty float64, unit string, cost, price int64, kind domain.SourceKind, note string, past int64) Item {
	return Item{Origin: o, Category: cat, Name: name, Spec: spec, Quantity: qty, Unit: unit, UnitCost: cost, UnitPrice: price, Kind: kind, Note: note, PastBase: past}
}

// commonFees は種別を問わず引用できる諸経費。
var commonFees = []Item{
	item(OriginFee, 2, "搬入経路の養生費", "床・壁・エレベーター内", 1, "式", 32000, 48000, domain.SourcePast, "養生費を引用", 48000),
	item(OriginFee, 2, "梱包材の回収費", "段ボール・緩衝材", 1, "式", 18000, 27000, domain.SourcePast, "回収費を引用", 27000),
}

const (
	ai     = domain.SourceAI
	past   = domain.SourcePast
	check  = domain.SourceCheck
	manual = domain.SourceManual
	tpl    = OriginTemplate
	spec   = OriginSpec
)

func buildTemplates() []Template {
	ts := []Template{
		{
			EstimateKind: domain.EstimateKind{ID: "office", Name: "オフィス什器", Categories: []string{"オフィス什器", "特注造作・サイン", "搬入・設置・諸経費"}},
			Document:     "サンプル資料_オフィス什器.pdf",
			Items: []Item{
				item(tpl, 0, "昇降式デスク", "W1400×D700 配線受け付", 24, "台", 46000, 62000, ai, "PDF資料の什器表から型と台数を読取", 64000),
				item(tpl, 0, "オフィスチェア", "メッシュ 肘付", 24, "脚", 21500, 29800, past, "過去3案件の同等品から単価を引用", 29500),
				item(tpl, 0, "ミーティングテーブル", "W2400×D1200 6人用", 3, "台", 78000, 104000, ai, "PDF資料の会議室欄から寸法と台数を読取", 112000),
				item(tpl, 0, "スチール書庫", "W900×H1050 鍵付", 8, "台", 24500, 36000, manual, "", 35500),
				item(tpl, 1, "特注受付カウンター", "W2700 木目×白 配線孔付", 1, "台", 418000, 560000, check, "幅が一致しません。PDF資料は2,700mm、現地採寸メモは2,550mmです。", 598000),
				item(tpl, 1, "エントランスサイン", "アクリル切文字 W1200", 1, "式", 86000, 128000, ai, "PDF資料のサイン計画欄から読取", 126000),
				item(tpl, 1, "ガラス面ロゴシート", "W900×H300 貼付共", 4, "枚", 9800, 15500, past, "過去3案件の施工単価を引用", 15300),
				item(tpl, 2, "搬入・組立・設置", "土日作業 開梱含む", 1, "式", 198000, 268000, past, "同規模案件の人件費を引用", 272000),
				item(tpl, 2, "既存什器の搬出・処分", "分別・積込含む", 1, "式", 142000, 182000, check, "処分する什器の数量がPDF資料に記載されていません。", 190000),
				item(tpl, 2, "進行管理費", "採寸・工程調整", 1, "式", 95000, 140000, manual, "", 0),
				item(spec, 0, "デスクトップパネル", "W1400 布張り", 24, "枚", 7200, 10500, ai, "PDF資料の什器表から読取。デスクと同数", 10500),
				item(spec, 0, "サイドキャビネット", "3段 鍵付", 24, "台", 12800, 18500, ai, "PDF資料の備考欄「各席に1台」から算出", 18600),
			},
			Cases: []domain.SimilarCase{
				{Title: "本社移転 3F 什器一式", Similarity: 94, MonthsAgo: 4, Amount: 4380000, Margin: 0.318},
				{Title: "新拠点開設 什器・受付造作", Similarity: 89, MonthsAgo: 9, Amount: 3920000, Margin: 0.304},
				{Title: "オフィス増床 会議室什器", Similarity: 82, MonthsAgo: 14, Amount: 2640000, Margin: 0.291},
			},
		},
		{
			EstimateKind: domain.EstimateKind{ID: "pack", Name: "特注パッケージ", Categories: []string{"パッケージ本体", "印刷・加工", "製版・納品諸経費"}},
			Document:     "サンプル資料_特注パッケージ.pdf",
			Items: []Item{
				item(tpl, 0, "化粧箱", "W240×D160×H60 コート紙", 3000, "箱", 86, 122, ai, "PDF資料の寸法欄と数量欄から読取", 128),
				item(tpl, 0, "中仕切り", "段ボール 6マス", 3000, "枚", 24, 35, past, "過去3案件の同形状品から単価を引用", 35),
				item(tpl, 0, "配送用外箱", "12個入", 250, "箱", 92, 138, manual, "", 135),
				item(tpl, 1, "4色印刷", "表面のみ", 3000, "枚", 18, 26, ai, "PDF資料の印刷欄から読取", 27),
				item(tpl, 1, "箔押し加工", "ロゴ 1か所", 3000, "枚", 14, 20, check, "箔の色番号がPDF資料に記載されていません。", 21),
				item(tpl, 2, "抜型・版代", "抜型と箔版", 1, "式", 68000, 95000, past, "同サイズ案件の版代を引用", 98000),
				item(tpl, 2, "校正・サンプル作成", "本番用紙で1回", 1, "式", 42000, 60000, manual, "", 0),
				item(tpl, 2, "納品配送費", "指定倉庫 2か所", 1, "式", 36000, 52000, past, "過去案件の配送費を引用", 52000),
				item(spec, 1, "天面ラベル", "φ40 マット", 3000, "枚", 5, 8, ai, "PDF資料の付属物欄から読取", 8),
				item(spec, 0, "緩衝用薄紙", "白 無地", 3000, "枚", 4, 6, ai, "PDF資料の付属物欄から読取", 6),
				item(OriginFee, 2, "分納の保管費", "1か月分", 1, "式", 24000, 36000, past, "保管費を引用", 36000),
			},
			Cases: []domain.SimilarCase{
				{Title: "季節限定ギフト箱 3,000箱", Similarity: 93, MonthsAgo: 3, Amount: 1120000, Margin: 0.315},
				{Title: "新商品スリーブ箱 5,000箱", Similarity: 87, MonthsAgo: 8, Amount: 1340000, Margin: 0.302},
				{Title: "記念品パッケージ 1,500箱", Similarity: 80, MonthsAgo: 12, Amount: 760000, Margin: 0.288},
			},
		},
		{
			EstimateKind: domain.EstimateKind{ID: "booth", Name: "展示会ブース", Categories: []string{"ブース造作", "展示台・映像機器", "施工・運営諸経費"}},
			Document:     "サンプル資料_展示会ブース.pdf",
			Items: []Item{
				item(tpl, 0, "壁面パネル", "H2700 両面クロス貼", 18, "m", 19500, 27200, ai, "PDF資料のブース寸法から長さを算出", 28500),
				item(tpl, 0, "ロゴサイン", "アクリル 内照式", 1, "式", 96000, 138000, ai, "PDF資料のサイン欄から読取", 140000),
				item(tpl, 1, "特注展示台", "W900 白", 4, "台", 42000, 58000, past, "過去3案件の同等品から単価を引用", 58000),
				item(tpl, 1, "大型モニター", "55型 スタンド付 レンタル", 2, "台", 28000, 40000, past, "過去3案件のレンタル単価を引用", 41000),
				item(tpl, 1, "商談テーブルセット", "テーブル1・椅子4", 3, "組", 12000, 18000, manual, "", 17500),
				item(tpl, 2, "設営・撤去", "会期前日設営", 1, "式", 260000, 352000, past, "同規模ブースの人件費を引用", 360000),
				item(tpl, 2, "電源・照明工事", "コンセント含む", 1, "式", 88000, 119000, check, "必要な電気容量がPDF資料に記載されていません。", 124000),
				item(tpl, 2, "運営管理費", "事前申請・当日立会", 1, "式", 90000, 135000, manual, "", 0),
				item(spec, 0, "床カーペット", "防炎 グレー", 36, "m²", 1400, 2100, ai, "PDF資料のブース面積から算出", 2100),
				item(spec, 1, "スポットライト", "LED アーム付", 10, "台", 4200, 6300, ai, "PDF資料の照明欄から読取", 6300),
			},
			Cases: []domain.SimilarCase{
				{Title: "業界展示会 4小間ブース", Similarity: 92, MonthsAgo: 5, Amount: 2180000, Margin: 0.311},
				{Title: "新製品発表会 展示コーナー", Similarity: 86, MonthsAgo: 10, Amount: 1760000, Margin: 0.298},
				{Title: "合同説明会 2小間ブース", Similarity: 79, MonthsAgo: 15, Amount: 1240000, Margin: 0.306},
			},
		},
		{
			EstimateKind: domain.EstimateKind{ID: "shop", Name: "店舗備品", Categories: []string{"店舗什器", "備品・販促物", "納品・設置諸経費"}},
			Document:     "サンプル資料_店舗備品.pdf",
			Items: []Item{
				item(tpl, 0, "木製陳列棚", "W1200×H1500 可動棚", 10, "台", 38000, 52000, ai, "PDF資料の什器表から型と台数を読取", 54000),
				item(tpl, 0, "レジカウンター", "W1800 引出し付", 1, "台", 148000, 198000, check, "レジ機器の寸法が未確定です。天板の奥行きを確認してください。", 206000),
				item(tpl, 0, "ハンガーラック", "W1200 黒", 6, "台", 13500, 19800, past, "過去3案件の同等品から単価を引用", 19800),
				item(tpl, 1, "カードスタンド", "アクリル 100枚入", 5, "箱", 6200, 9400, manual, "", 9200),
				item(tpl, 1, "店頭のぼり", "W600×H1800 スタンド付", 8, "組", 3400, 5200, ai, "PDF資料の販促物欄から読取", 5300),
				item(tpl, 1, "ショッピングバッグ", "マチ付 ロゴ1色", 2000, "枚", 48, 70, past, "過去3案件の同等品から単価を引用", 71),
				item(tpl, 2, "配送・組立設置", "開店前作業", 1, "式", 124000, 170000, past, "同規模案件の人件費を引用", 174000),
				item(tpl, 2, "進行管理費", "採寸・納期調整", 1, "式", 60000, 90000, manual, "", 0),
				item(spec, 0, "壁面フック棚", "W900 白", 8, "台", 9800, 14200, ai, "PDF資料の什器表から読取", 14200),
				item(spec, 1, "棚下照明", "LED W1100", 10, "本", 3600, 5400, ai, "PDF資料の備考欄「陳列棚に各1本」から算出", 5400),
			},
			Cases: []domain.SimilarCase{
				{Title: "雑貨店 新規開店 什器一式", Similarity: 93, MonthsAgo: 2, Amount: 1580000, Margin: 0.314},
				{Title: "直営店 改装 陳列棚入替", Similarity: 88, MonthsAgo: 7, Amount: 1290000, Margin: 0.301},
				{Title: "期間限定店舗 備品一式", Similarity: 81, MonthsAgo: 11, Amount: 840000, Margin: 0.293},
			},
		},
	}
	for i := range ts {
		// パッケージだけは専用の諸経費を持つ。ほかは共通の諸経費を使う。
		if ts[i].ID != "pack" {
			ts[i].Items = append(ts[i].Items, commonFees...)
		}
		for j := range ts[i].Items {
			ts[i].Items[j].Key = fmt.Sprintf("%s-%02d", ts[i].ID, j+1)
		}
	}
	return ts
}

var customers = []domain.Customer{
	{ID: "C001", Name: "サンプルワークス株式会社", Kana: "さんぷるわーくす"},
	{ID: "C002", Name: "株式会社アオバ商事", Kana: "あおばしょうじ"},
	{ID: "C003", Name: "デモテック株式会社", Kana: "でもてっく"},
	{ID: "C004", Name: "株式会社サンプルリンク", Kana: "さんぷるりんく"},
	{ID: "C005", Name: "モックストア株式会社", Kana: "もっくすとあ"},
	{ID: "C006", Name: "株式会社テストデザイン", Kana: "てすとでざいん"},
	{ID: "C007", Name: "ダミーロジ株式会社", Kana: "だみーろじ"},
	{ID: "C008", Name: "株式会社カクウ製作所", Kana: "かくうせいさくしょ"},
}

var assignees = []domain.Assignee{
	{ID: "U01", Name: "青木 はな"},
	{ID: "U02", Name: "水野 そら"},
	{ID: "U03", Name: "森田 りく"},
}

var units = []string{"台", "脚", "枚", "式", "箱", "組", "本", "個", "m", "m²", "人日"}

// Catalog は読み取り専用のマスタ。
type Catalog struct {
	templates []Template
	items     map[string]Item
}

// NewCatalog は架空データからカタログを組み立てる。
func NewCatalog() *Catalog {
	c := &Catalog{templates: buildTemplates(), items: map[string]Item{}}
	for _, t := range c.templates {
		for _, it := range t.Items {
			c.items[it.Key] = it
		}
	}
	return c
}

// Item は参照キーに対応する品目を返す。
func (c *Catalog) Item(key string) (Item, bool) { it, ok := c.items[key]; return it, ok }

// Template は案件種別のひな形を返す。
func (c *Catalog) Template(kind string) (Template, bool) {
	for _, t := range c.templates {
		if t.ID == kind {
			return t, true
		}
	}
	return Template{}, false
}

// Customer は取引先を返す。
func (c *Catalog) Customer(id string) (domain.Customer, bool) {
	for _, v := range customers {
		if v.ID == id {
			return v, true
		}
	}
	return domain.Customer{}, false
}

// Assignee は担当者を返す。
func (c *Catalog) Assignee(id string) (domain.Assignee, bool) {
	for _, v := range assignees {
		if v.ID == id {
			return v, true
		}
	}
	return domain.Assignee{}, false
}

// Masters は画面に渡す選択肢を組み立てる。
func (c *Catalog) Masters() domain.Masters {
	m := domain.Masters{Customers: customers, Assignees: assignees, Units: units, Products: []domain.Product{}}
	for _, t := range c.templates {
		m.Kinds = append(m.Kinds, t.EstimateKind)
		for _, it := range t.Items {
			m.Products = append(m.Products, domain.Product{
				ID: it.Key, Kind: t.ID, Category: it.Category, Name: it.Name, Spec: it.Spec, Unit: it.Unit,
				UnitCost: it.UnitCost, UnitPrice: it.UnitPrice, Past: it.PastPrices(1),
			})
		}
	}
	return m
}
