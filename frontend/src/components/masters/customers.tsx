"use client";

import type { FieldsProps, MasterDefinition } from "@/components/masters/definition";
import { FormRow } from "@/components/form/form-row";
import { api } from "@/lib/api";
import { validateCustomer } from "@/lib/master-rules";
import type { Customer, CustomerInput } from "@/lib/types";

function CustomerFields({ value, onChange, error }: FieldsProps<CustomerInput>) {
  return (
    <>
      <FormRow label="取引先名" id="master-name" error={error("name")} wide>
        <input
          id="master-name"
          value={value.name}
          onChange={(e) => onChange({ name: e.target.value })}
          aria-invalid={!!error("name")}
          placeholder="例：株式会社ミホン"
          className="field w-full"
        />
      </FormRow>
      <FormRow label="よみがな（検索用）" id="master-kana" error={error("kana")} wide>
        <input
          id="master-kana"
          value={value.kana}
          onChange={(e) => onChange({ kana: e.target.value })}
          aria-invalid={!!error("kana")}
          placeholder="例：みほん"
          className="field w-full"
        />
      </FormRow>
    </>
  );
}

export const customerMaster: MasterDefinition<Customer, CustomerInput> = {
  label: "取引先",
  api: api.customers,
  blank: { name: "", kana: "" },
  toInput: ({ name, kana }) => ({ name, kana }),
  validate: validateCustomer,
  Fields: CustomerFields,
  editNote: "名前の変更は、編集中の見積では次の保存か申請から使われます。申請済みの見積の宛名は変わりません。",
  head: (
    <>
      <th>取引先名</th>
      <th>よみがな</th>
    </>
  ),
  cells: (c) => (
    <>
      <td className="c-title w-[40%] max-w-0 truncate font-semibold" title={c.name}>
        {c.name}
      </td>
      <td
        className="w-[28%] max-w-0 truncate max-[740px]:w-auto! max-[740px]:max-w-none! text-muted-foreground"
        title={c.kana}
      >
        {c.kana || "—"}
      </td>
    </>
  ),
};
