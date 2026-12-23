import { ChevronRight, OctagonAlert, X } from "lucide-react";
import type { FieldError, Line } from "@/lib/types";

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

export function ErrorBanner({ errors, lines, onClose }: { errors: FieldError[]; lines: Line[]; onClose: () => void }) {
  return (
    <section
      role="alert"
      className="mx-(--gut) mt-(--gap) flex-none animate-in rounded-(--r-card) border border-red-300 bg-bad-soft px-3.5 py-2 text-(length:--t-b) duration-200 fade-in slide-in-from-top-2"
    >
      <div className="flex items-center gap-2 text-red-800">
        <OctagonAlert className="size-4 flex-none" />
        <b className="text-(length:--t-m)">入力エラーが{errors.length}件あります</b>
        <span className="hidden text-red-900/75 sm:inline">項目を選ぶと、該当のセルへ移動します</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="エラー一覧を閉じる"
          className="ml-auto grid size-6 place-items-center rounded hover:bg-red-200/60"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <ul className="mt-1.5 flex max-h-[84px] flex-wrap gap-1.5 overflow-y-auto">
        {errors.map((e) => {
          const i = e.lineId ? lines.findIndex((l) => l.id === e.lineId) : -1;
          return (
            <li key={cellKey(e) + e.code}>
              <button
                type="button"
                onClick={() => jumpToField(e)}
                className="flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-0.5 text-left text-red-900 shadow-btn transition hover:border-red-600 hover:bg-red-50 active:scale-[0.98]"
              >
                {i >= 0 && (
                  <b className="font-semibold whitespace-nowrap">
                    {i + 1}行目{lines[i].name && `「${lines[i].name.slice(0, 12)}」`}
                  </b>
                )}
                {e.message}
                <ChevronRight className="size-3 flex-none" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
