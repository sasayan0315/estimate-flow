"use client";

import { SelectField } from "@/components/form/select-field";
import { ToggleChip } from "@/components/patterns/toggle-chip";
import { Button } from "@/components/ui/button";
import { parseNumber } from "@/lib/format";
import { DEFAULT_SORT, SORTS, updateFilter, type ListFilter } from "@/lib/list-filter";
import { assigneeOptions, useMasters } from "@/hooks/use-masters";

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
      className="page flex animate-in flex-wrap items-center gap-x-6 gap-y-2.5 border-t border-dashed px-(--space-page) py-2.5 text-(length:--text-data) duration-150 fade-in"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">見積金額</span>
        {PRESETS.map((p) => {
          const on = f.minAmount === p.min && f.maxAmount === p.max;
          return (
            <ToggleChip key={p.label} on={on} onClick={() => (on ? setAmount(null, null) : setAmount(p.min, p.max))}>
              {p.label}
            </ToggleChip>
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
        <SelectField
          value={f.assignee || ANYONE}
          onChange={(v) => updateFilter({ assignee: v === ANYONE ? "" : v })}
          options={[{ value: ANYONE, label: "全員" }, ...assigneeOptions(masters?.assignees ?? [])]}
          aria-label="担当者で絞り込み"
          className="w-32"
        />
      </div>
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">並び替え</span>
        <SelectField
          value={f.sort}
          onChange={(sort) => updateFilter({ sort })}
          options={SORTS}
          aria-label="並び替え"
          className="w-44"
        />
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
