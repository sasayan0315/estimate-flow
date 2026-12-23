/** 押すと選ばれる小さなチップ。金額の目安や追加先の分類など、選択肢が少なく一目で見せたいときに使う。 */
export function ToggleChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="rounded-full border border-input bg-card px-2.5 py-0.5 whitespace-nowrap transition hover:border-primary aria-pressed:border-primary aria-pressed:bg-selected aria-pressed:font-semibold aria-pressed:text-selected-foreground"
    >
      {children}
    </button>
  );
}
