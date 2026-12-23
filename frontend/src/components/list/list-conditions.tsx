"use client";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parseNumber } from "@/lib/format";
import { DEFAULT_SORT, SORTS, updateFilter, type ListFilter } from "@/lib/list-filter";
import { useMasters } from "@/lib/masters";

const MAN = 10_000;
const PRESETS = [
  { label: "100万円未満", min: null, max: 100 * MAN - 1 },
  { label: "100〜300万円", min: 100 * MAN, max: 300 * MAN },
  { label: "300〜500万円", min: 300 * MAN, max: 500 * MAN },
  { label: "500万円以上", min: 500 * MAN, max: null },
];
const ANYONE = "all";

/** 一覧の詳細条件。選んだ時点で反映するので、適用ボタンは置かない。 */
export function ListConditions({ filter: f }: { filter: ListFilter }) {
  const masters = useMasters();
  function setAmount(min: number | null, max: number | null) {
    // 大小を逆に入れても、意図は範囲なので入れ替えて受け付ける。
    const swap = min !== null && max !== null && min > max;
    updateFilter(swap ? { minAmount: max, maxAmount: min } : { minAmount: min, maxAmount: max });
  }
  return (
    <div
      id="list-detail"
      role="group"
      aria-label="詳細条件"
      className="page flex animate-in flex-wrap items-center gap-x-6 gap-y-2.5 border-t border-dashed px-(--gut) py-2.5 text-(length:--t-m) duration-150 fade-in"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">見積金額</span>
        {PRESETS.map((p) => {
          const on = f.minAmount === p.min && f.maxAmount === p.max;
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={on}
              onClick={() => (on ? setAmount(null, null) : setAmount(p.min, p.max))}
              className="rounded-full border border-input bg-card px-2.5 py-0.5 whitespace-nowrap transition hover:border-primary aria-pressed:border-primary aria-pressed:bg-[#cfe3fb] aria-pressed:font-semibold aria-pressed:text-[#003e7e]"
            >
              {p.label}
            </button>
          );
        })}
        <span className="flex items-center gap-1.5">
          <AmountInput
            label="金額の最小（万円）"
            placeholder="最小"
            value={f.minAmount}
            onCommit={(v) => setAmount(v, f.maxAmount)}
          />
          〜
          <AmountInput
            label="金額の最大（万円）"
            placeholder="最大"
            value={f.maxAmount}
            onCommit={(v) => setAmount(f.minAmount, v)}
          />
          万円
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">担当者</span>
        <Select value={f.assignee || ANYONE} onValueChange={(v) => updateFilter({ assignee: v === ANYONE ? "" : v })}>
          <SelectTrigger asUnstyled className="field w-32 justify-between" aria-label="担当者で絞り込み">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value={ANYONE}>全員</SelectItem>
            {masters?.assignees.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">並び替え</span>
        <Select value={f.sort} onValueChange={(sort) => updateFilter({ sort })}>
          <SelectTrigger asUnstyled className="field w-44 justify-between" aria-label="並び替え">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {SORTS.map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="ml-auto"
        onClick={() => updateFilter({ minAmount: null, maxAmount: null, assignee: "", sort: DEFAULT_SORT })}
      >
        条件クリア
      </Button>
    </div>
  );
}

/** 万円単位の入力。打っている途中で検索が走らないよう、Enter か欄を離れたときに確定する。 */
function AmountInput({
  label,
  placeholder,
  value,
  onCommit,
}: {
  label: string;
  placeholder: string;
  value: number | null;
  onCommit: (yen: number | null) => void;
}) {
  const shown = value === null ? "" : String(Math.round(value / MAN));
  function commit(el: HTMLInputElement) {
    if (el.value === shown) return;
    const n = parseNumber(el.value);
    if (el.value.trim() && (n === null || n < 0)) el.value = shown;
    else onCommit(n === null ? null : Math.round(Math.min(n, 9_999_999) * MAN));
  }
  return (
    <input
      key={shown} // プリセットや条件クリアで変わった値を表示に反映する
      defaultValue={shown}
      inputMode="decimal"
      aria-label={label}
      placeholder={placeholder}
      onBlur={(e) => commit(e.target)}
      onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && commit(e.currentTarget)}
      className="field w-20 text-right"
    />
  );
}
