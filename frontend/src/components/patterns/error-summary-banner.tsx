import { ChevronRight, OctagonAlert, X } from "lucide-react";

export interface ErrorSummaryItem {
  key: string;
  /** どこのエラーか（例：3行目「会議テーブル」）。見れば分かる項目では省く */
  place?: string;
  message: string;
  onSelect: () => void;
}

/**
 * 入力エラーの一覧。入力欄が多く、誤りが画面の外にあり得る画面で使い、選ぶと該当の欄へ移す。
 * 欄が数個のダイアログでは使わず、欄の下にメッセージを出せば足りる。
 */
export function ErrorSummaryBanner({ items, onClose }: { items: ErrorSummaryItem[]; onClose: () => void }) {
  return (
    <section
      role="alert"
      className="mx-(--space-page) mt-(--space-gap) flex-none animate-in rounded-(--radius-card) border border-red-300 bg-bad-soft px-3.5 py-2 text-(length:--text-body) duration-200 fade-in slide-in-from-top-2"
    >
      <div className="flex items-center gap-2 text-red-800">
        <OctagonAlert className="size-4 flex-none" />
        <b className="text-(length:--text-data)">入力エラーが{items.length}件あります</b>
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
        {items.map((e) => (
          <li key={e.key}>
            <button
              type="button"
              onClick={e.onSelect}
              className="flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-0.5 text-left text-red-900 shadow-btn transition hover:border-red-600 hover:bg-red-50 active:scale-[0.98]"
            >
              {e.place && <b className="font-semibold whitespace-nowrap">{e.place}</b>}
              {e.message}
              <ChevronRight className="size-3 flex-none" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
