import type { ErrorSummaryItem } from "@/components/patterns/error-summary-banner";
import type { FieldError, Line } from "@/lib/types";

/** 入力欄に付けている data-cell の値。「明細ID:項目名」で、見出しの欄は明細IDが空になる。 */
const cellKey = (e: FieldError) => `${e.lineId ?? ""}:${e.field}`;

/** 該当セルへスクロールしてフォーカスし、短く点滅させる。 */
export function jumpToField(e: FieldError) {
  const el = document.querySelector<HTMLElement>(`[data-cell="${CSS.escape(cellKey(e))}"]`);
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.focus({ preventScroll: true });
  el.removeAttribute("data-jump");
  void el.offsetWidth; // 同じセルを続けて選んでも点滅を再生する
  el.setAttribute("data-jump", "");
  setTimeout(() => el.removeAttribute("data-jump"), 1500);
}

/** 検証エラーに、何行目のどの品目かを添えて一覧用にする。 */
export function toSummaryItems(errors: FieldError[], lines: Line[]): ErrorSummaryItem[] {
  return errors.map((e) => {
    const i = e.lineId ? lines.findIndex((l) => l.id === e.lineId) : -1;
    const name = lines[i]?.name.slice(0, 12);
    return {
      key: cellKey(e) + e.code,
      place: i < 0 ? undefined : `${i + 1}行目${name && `「${name}」`}`,
      message: e.message,
      onSelect: () => jumpToField(e),
    };
  });
}
