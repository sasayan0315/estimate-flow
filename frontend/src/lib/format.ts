// 表示の書式と入力の読み取り。画面で toLocaleString や toFixed を直接書かず、ここの関数を使う。

/** 金額。1円未満は四捨五入し、3桁ごとに区切る。¥ は付けない。 */
export const yen = (n: number) => Math.round(n).toLocaleString("ja-JP");
/** 増減。符号を必ず付ける。 */
export const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "±") + yen(Math.abs(n));
/** 割合（0.269 → 26.9%）。計算できないときは「—」。 */
export const pct = (r: number | null) => (r === null ? "—" : `${(r * 100).toFixed(1)}%`);

/** 割合の差（0.031 → 3.1pt）。 */
export const pt = (r: number) => `${(r * 100).toFixed(1)}pt`;

/** 全角・カンマ混じりの入力を数値にする。数値として読めなければ null。 */
export function parseNumber(s: string): number | null {
  const t = s
    .normalize("NFKC")
    .replace(/[,\s¥円]/g, "")
    .replace(/[−ー―]/g, "-");
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  return Number(t);
}

/** 検索用。全角半角・大文字小文字・空白の違いを吸収する。 */
const normalize = (s: string) => s.normalize("NFKC").toLowerCase();
export const matches = (text: string, query: string) => {
  const t = normalize(text);
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => t.includes(w));
};
