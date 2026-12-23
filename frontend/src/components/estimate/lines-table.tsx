"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { ArrowDown, ArrowUp, PencilLine, TrendingUp, TriangleAlert, X } from "lucide-react";
import { SourceBadge } from "@/components/estimate/badges";
import { ProductPicker, type LineChoice } from "@/components/estimate/product-picker";
import { CellTip } from "@/components/form/cell-tip";
import { NumberCell } from "@/components/form/number-cell";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fieldMessage } from "@/lib/api-client";
import { amountOf, isBelowCost, isOverPastMax, MARGIN_THRESHOLD, marginOf, pastMaxOf, sum } from "@/lib/estimate";
import { pct, yen } from "@/lib/format";
import type { FieldError, Line, Masters } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface LineActions {
  patch: (id: string, p: Partial<Line>) => void;
  remove: (id: string) => void;
  move: (id: string, dir: -1 | 1) => void;
  evidence: (id: string) => void;
}

export interface Flash {
  ids: Set<string>;
  /** 連続で実行してもアニメーションが再生されるよう 1 と 2 を交互に使う */
  phase: 1 | 2;
}

export function LinesTable({
  lines,
  categories,
  kind,
  masters,
  errors,
  locked,
  selectedId,
  flash,
  actions,
  onAdd,
}: {
  lines: Line[];
  categories: string[];
  kind: string;
  masters: Masters | null;
  errors: Map<string, FieldError[]>;
  locked: boolean;
  selectedId: string | null;
  flash: Flash | null;
  actions: LineActions;
  onAdd: (category: number, choice: LineChoice) => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const units = useMemo(() => masters?.units ?? [], [masters]);

  // AIが変えた行が画面外なら、最初の1行が見える位置まで動かす。
  useEffect(() => {
    const id = flash && [...flash.ids][0];
    if (id) body.current?.querySelector(`[data-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [flash]);

  function onKeyDown(e: React.KeyboardEvent) {
    const el = e.target as HTMLElement;
    const cell = el.dataset.cell;
    if (!cell || el.tagName !== "INPUT" || e.nativeEvent.isComposing) return;
    const field = cell.slice(cell.lastIndexOf(":"));
    const numeric = /:(quantity|unitCost|unitPrice)$/.test(field);
    const dir =
      e.key === "Enter"
        ? e.shiftKey
          ? -1
          : 1
        : numeric && e.key === "ArrowDown"
          ? 1
          : numeric && e.key === "ArrowUp"
            ? -1
            : 0;
    if (!dir) return;
    e.preventDefault();
    const cells = [...(body.current?.querySelectorAll<HTMLInputElement>(`input[data-cell$="${field}"]`) ?? [])];
    cells[cells.indexOf(el as HTMLInputElement) + dir]?.focus();
  }

  // 申請後は、入力できる印と行の操作を出さず、品名に幅を回す。
  const edit = !locked && <PencilLine className="mr-0.5 inline size-2.5 text-primary" aria-hidden="true" />;
  return (
    <div ref={body} onKeyDown={onKeyDown} className="min-h-0 flex-1 overflow-auto border-t" data-testid="lines">
      <table className="grid-lines">
        <colgroup>
          {[
            "--col-no",
            "",
            "--col-quantity",
            "--col-unit",
            "--col-cost",
            "--col-price",
            "--col-amount",
            "--col-margin",
            "--col-evidence",
            ...(locked ? [] : ["--col-actions"]),
          ].map((v, i) => (
            <col key={i} style={v ? { width: `var(${v})` } : undefined} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th className="pl-3!">No</th>
            <th>{edit}品名・詳細</th>
            <th className="num">{edit}数量</th>
            <th className="ctr">単位</th>
            <th className="num">{edit}原価単価</th>
            <th className="num">{edit}売価単価</th>
            <th className="num">金額</th>
            <th className="num">粗利率</th>
            <th className="ctr">根拠</th>
            {!locked && <th className="ctr">操作</th>}
          </tr>
        </thead>
        {categories.map((name, c) => {
          const rows = lines.filter((l) => l.category === c);
          const t = sum(rows);
          return (
            <tbody key={name}>
              <tr className="cat">
                <td colSpan={5}>
                  <span className="truncate">
                    {c + 1}. {name}
                  </span>
                  {!locked && (
                    <ProductPicker
                      look="inline"
                      masters={masters}
                      kind={kind}
                      categories={categories}
                      category={c}
                      onPick={onAdd}
                    />
                  )}
                </td>
                <td colSpan={2} className="num">
                  <small className="mr-2 text-(length:--text-caption) font-normal text-muted-foreground">小計</small>
                  {yen(t.subtotal)}
                </td>
                <td className="num cat-margin">{pct(t.margin)}</td>
                <td colSpan={locked ? 1 : 2} className="cat-rest" />
              </tr>
              {rows.map((l) => {
                const i = lines.indexOf(l);
                return (
                  <LineRow
                    key={l.id}
                    line={l}
                    no={i + 1}
                    units={units}
                    errors={errors.get(l.id)}
                    locked={locked}
                    selected={selectedId === l.id}
                    flash={flash?.ids.has(l.id) ? flash.phase : undefined}
                    first={i === 0 && c === 0}
                    last={i === lines.length - 1 && c === categories.length - 1}
                    tourTarget={l.source.kind !== "manual" && lines.findIndex((x) => x.source.kind !== "manual") === i}
                    actions={actions}
                  />
                );
              })}
            </tbody>
          );
        })}
      </table>
      {lines.length === 0 && (
        <p className="px-6 py-8 text-center leading-relaxed text-muted-foreground">
          明細はまだありません。
          <br />
          AIにPDF資料を読み込ませるか、「明細行を追加」から入力してください。
        </p>
      )}
      {!locked && (
        <div className="p-2.5">
          <ProductPicker
            look="bottom"
            masters={masters}
            kind={kind}
            categories={categories}
            category={lines.at(-1)?.category ?? 0}
            onPick={onAdd}
          />
        </div>
      )}
    </div>
  );
}

const LineRow = memo(function LineRow({
  line: l,
  no,
  units,
  errors,
  locked,
  selected,
  flash,
  first,
  last,
  tourTarget,
  actions,
}: {
  line: Line;
  no: number;
  units: string[];
  errors?: FieldError[];
  locked: boolean;
  selected: boolean;
  flash?: 1 | 2;
  first: boolean;
  last: boolean;
  tourTarget: boolean;
  actions: LineActions;
}) {
  const err = (field: string) => (locked ? undefined : fieldMessage(errors, field));
  const field = (name: string, label: string) => ({
    "data-cell": `${l.id}:${name}`,
    "aria-label": `${no}行目 ${label}`,
    "aria-invalid": err(name) ? true : undefined,
    "aria-description": err(name),
    disabled: locked,
  });
  const margin = marginOf(l);
  const below = isBelowCost(l);
  const over = isOverPastMax(l);
  const unitOptions = units.includes(l.unit) || !l.unit ? units : [l.unit, ...units];

  return (
    <tr
      className="ln"
      data-row={l.id}
      data-selected={selected || undefined}
      data-flash={flash}
      data-below-cost={below || undefined}
    >
      <td className="no">{no}</td>
      <td className="ns px-0.5!">
        <div className="ns-box">
          <CellTip message={err("name")}>
            <input
              type="text"
              autoComplete="off"
              className="cell-text"
              placeholder="品名を入力"
              title={l.name}
              value={l.name}
              onChange={(e) => actions.patch(l.id, { name: e.target.value })}
              {...field("name", "品名")}
            />
          </CellTip>
          <CellTip message={err("spec")} className="flex items-center gap-1">
            <input
              type="text"
              autoComplete="off"
              className="cell-text sub"
              placeholder="詳細（サイズ・色など）"
              title={l.spec}
              value={l.spec}
              onChange={(e) => actions.patch(l.id, { spec: e.target.value })}
              {...field("spec", "詳細")}
            />
            {below && (
              <span
                className="inline-flex flex-none items-center gap-0.5 rounded bg-destructive px-1 text-[10px] leading-4 font-semibold text-white"
                title={`売価が原価を1${l.unit}あたり${yen(l.unitCost! - l.unitPrice!)}円下回っています`}
              >
                <TriangleAlert className="size-2.5" />
                原価割れ
              </span>
            )}
            {over && (
              <span
                className="inline-flex flex-none items-center gap-0.5 rounded border border-warn-border bg-warn-soft px-1 text-[10px] leading-[14px] font-semibold text-warn"
                title={`過去最高単価 ${yen(pastMaxOf(l)!)}円を超えています。申請には例外承認の理由が必要です`}
              >
                <TrendingUp className="size-2.5" />
                過去最高超
              </span>
            )}
          </CellTip>
        </div>
      </td>
      <td className="edit" data-label="数量">
        <CellTip message={err("quantity")}>
          <NumberCell
            value={l.quantity}
            decimals={3}
            onChange={(quantity) => actions.patch(l.id, { quantity })}
            {...field("quantity", "数量")}
          />
        </CellTip>
      </td>
      <td className="edit" data-label="単位">
        <Select value={l.unit} onValueChange={(unit) => actions.patch(l.id, { unit })} disabled={locked}>
          <SelectTrigger asUnstyled className="cell cell-unit" {...field("unit", "単位")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" className="min-w-20">
            {unitOptions.map((u) => (
              <SelectItem key={u} value={u}>
                {u}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </td>
      <td className="edit" data-label="原価単価">
        <CellTip message={err("unitCost")}>
          <NumberCell
            value={l.unitCost}
            onChange={(unitCost) => actions.patch(l.id, { unitCost })}
            {...field("unitCost", "原価単価")}
          />
        </CellTip>
      </td>
      <td className="edit" data-label="売価単価">
        <CellTip message={err("unitPrice")}>
          <NumberCell
            value={l.unitPrice}
            onChange={(unitPrice) => actions.patch(l.id, { unitPrice })}
            {...field("unitPrice", "売価単価")}
          />
        </CellTip>
      </td>
      <td className="num amt font-semibold" data-label="金額">
        {yen(amountOf(l))}
      </td>
      <td
        className={cn(
          "num margin",
          below ? "font-semibold text-destructive" : margin !== null && margin < MARGIN_THRESHOLD && "text-warn",
        )}
        data-label="粗利率"
      >
        {pct(margin)}
      </td>
      <td className="ctr badge px-0.5!">
        <SourceBadge
          kind={l.source.kind}
          onClick={() => actions.evidence(l.id)}
          data-tour={tourTarget ? "evidence" : undefined}
        />
      </td>
      {!locked && (
        <td className="ctr ops px-0.5! whitespace-nowrap">
          <button
            type="button"
            className="row-op"
            onClick={() => actions.move(l.id, -1)}
            disabled={first}
            aria-label={`${no}行目を上へ移動`}
            title="上へ移動"
          >
            <ArrowUp />
          </button>
          <button
            type="button"
            className="row-op"
            onClick={() => actions.move(l.id, 1)}
            disabled={last}
            aria-label={`${no}行目を下へ移動`}
            title="下へ移動"
          >
            <ArrowDown />
          </button>
          <button
            type="button"
            className="row-op del"
            onClick={() => actions.remove(l.id)}
            aria-label={`${no}行目を削除`}
            title="行を削除"
          >
            <X />
          </button>
        </td>
      )}
    </tr>
  );
});
