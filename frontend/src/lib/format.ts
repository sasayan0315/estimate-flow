export const yen = (n: number) => Math.round(n).toLocaleString("ja-JP");
export const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "±") + yen(Math.abs(n));
export const pct = (r: number | null) => (r === null ? "—" : `${(r * 100).toFixed(1)}%`);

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
