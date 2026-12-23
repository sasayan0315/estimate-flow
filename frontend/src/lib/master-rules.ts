import { validatePrice, validateText } from "@/lib/estimate";
import type { CustomerInput, FieldError, ProductInput } from "@/lib/types";

// マスタの入力検証。Go（domain/master.go）と同じ規則と code にそろえる。正はサーバー。

/** ひらがなと、よみがなに使う記号・英数字 */
const KANA = /^[ぁ-ゖー・ 　0-9a-zA-Z]*$/;

export function validateCustomer(c: CustomerInput): FieldError[] {
  const errs = [
    ...validateText(c.name, "name", "取引先名", { required: true }),
    ...validateText(c.kana, "kana", "よみがな"),
  ];
  if (!KANA.test(c.kana.trim()))
    errs.push({ field: "kana", code: "invalid", message: "よみがなはひらがなで入力してください" });
  return errs;
}

/** 案件種別・分類・単位は選択式なので、画面では確かめない。 */
export const validateProduct = (p: ProductInput): FieldError[] => [
  ...validateText(p.name, "name", "商品名", { required: true }),
  ...validateText(p.spec, "spec", "詳細"),
  ...validatePrice(p.unitCost, "unitCost", "原価単価"),
  ...validatePrice(p.unitPrice, "unitPrice", "売価単価"),
];
