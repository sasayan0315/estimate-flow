"use client";

import type { FieldsProps, MasterDefinition } from "@/components/masters/definition";
import { FormRow } from "@/components/form/form-row";
import { NumberCell } from "@/components/form/number-cell";
import { SelectField } from "@/components/form/select-field";
import { useMasters } from "@/hooks/use-masters";
import { api } from "@/lib/api";
import { marginOf, marginTone } from "@/lib/estimate";
import { pct, yen } from "@/lib/format";
import { validateProduct } from "@/lib/master-rules";
import type { Product, ProductInput } from "@/lib/types";
import { cn } from "@/lib/utils";

function ProductFields({ value, onChange, error }: FieldsProps<ProductInput>) {
  const masters = useMasters();
  const kind = masters?.kinds.find((k) => k.id === value.kind);
  return (
    <>
      <FormRow label="商品名" id="master-name" error={error("name")} wide>
        <input
          id="master-name"
          value={value.name}
          onChange={(e) => onChange({ name: e.target.value })}
          aria-invalid={!!error("name")}
          placeholder="例：集音パネル"
          className="field w-full"
        />
      </FormRow>
      <FormRow label="詳細" id="master-spec" error={error("spec")} wide>
        <input
          id="master-spec"
          value={value.spec}
          onChange={(e) => onChange({ spec: e.target.value })}
          aria-invalid={!!error("spec")}
          placeholder="例：W900×H1800 グレー"
          className="field w-full"
        />
      </FormRow>
      <FormRow label="案件種別" id="master-kind" error={error("kind")}>
        <SelectField
          id="master-kind"
          value={value.kind}
          // 分類は種別ごとに違うので、種別を変えたら先頭に戻す
          onChange={(v) => onChange({ kind: v, category: 0 })}
          options={masters?.kinds.map((k) => ({ value: k.id, label: k.name })) ?? []}
          className="w-full"
        />
      </FormRow>
      <FormRow label="分類" id="master-category" error={error("category")}>
        <SelectField
          id="master-category"
          value={String(value.category)}
          onChange={(v) => onChange({ category: Number(v) })}
          options={kind?.categories.map((name, i) => ({ value: String(i), label: name })) ?? []}
          className="w-full"
        />
      </FormRow>
      <FormRow label="原価単価（円）" id="master-cost" error={error("unitCost")}>
        <NumberCell
          id="master-cost"
          value={value.unitCost}
          onChange={(unitCost) => onChange({ unitCost })}
          aria-invalid={!!error("unitCost")}
          className="field w-full text-right"
        />
      </FormRow>
      <FormRow label="売価単価（円）" id="master-price" error={error("unitPrice")}>
        <NumberCell
          id="master-price"
          value={value.unitPrice}
          onChange={(unitPrice) => onChange({ unitPrice })}
          aria-invalid={!!error("unitPrice")}
          className="field w-full text-right"
        />
      </FormRow>
      <FormRow label="単位" id="master-unit" error={error("unit")}>
        <SelectField
          id="master-unit"
          value={value.unit}
          onChange={(unit) => onChange({ unit })}
          options={masters?.units.map((u) => ({ value: u, label: u })) ?? []}
          className="w-full"
        />
      </FormRow>
    </>
  );
}

export const productMaster: MasterDefinition<Product, ProductInput> = {
  label: "商品",
  api: api.products,
  blank: { kind: "office", category: 0, name: "", spec: "", unit: "台", unitCost: null, unitPrice: null },
  toInput: ({ kind, category, name, spec, unit, unitCost, unitPrice }) => ({
    kind,
    category,
    name,
    spec,
    unit,
    unitCost,
    unitPrice,
  }),
  validate: validateProduct,
  Fields: ProductFields,
  editNote: "変更後の内容は、次に追加する明細から使われます。すでに見積に入っている明細は変わりません。",
  head: (
    <>
      <th>商品名</th>
      <th>案件種別・分類</th>
      <th className="num">原価単価</th>
      <th className="num">売価単価</th>
      <th className="num max-[1024px]:hidden">粗利率</th>
    </>
  ),
  cells: (p, masters) => {
    const kind = masters?.kinds.find((k) => k.id === p.kind);
    const category = kind && `${kind.name} / ${kind.categories[p.category]}`;
    const margin = marginOf(p);
    return (
      <>
        <td className="c-title w-[36%] max-w-0 truncate" title={`${p.name} ${p.spec}`}>
          <span className="font-semibold">{p.name}</span>
          <span className="ml-2 text-(length:--text-note) text-muted-foreground">{p.spec}</span>
        </td>
        <td className="hide-sp w-[24%] max-w-0 truncate text-muted-foreground" title={category}>
          {category}
        </td>
        <td className="num hide-sp">{yen(p.unitCost)}</td>
        <td className="num">
          <span className="sm:hidden">¥</span>
          <span className="font-semibold">{yen(p.unitPrice)}</span>
          <span className="text-(length:--text-note) text-muted-foreground"> /{p.unit}</span>
        </td>
        <td className="num hide-sp max-[1024px]:hidden">
          <span className={cn(marginTone(margin) === "bad" && "font-semibold text-destructive")}>{pct(margin)}</span>
        </td>
      </>
    );
  },
};
