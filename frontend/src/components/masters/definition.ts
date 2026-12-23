import type { MasterApi } from "@/lib/api";
import type { FieldError, Masters } from "@/lib/types";

/** どのマスタも持つ項目。 */
export interface MasterRow {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
}

export interface FieldsProps<Input> {
  value: Input;
  onChange: (patch: Partial<Input>) => void;
  /** 項目のエラー文 */
  error: (field: string) => string | undefined;
}

/**
 * マスタ1種類分の違い。一覧・登録・編集・削除の流れは MasterPanel が共通で受け持ち、
 * ここには列と入力欄と文言だけを書く。マスタの種類を増やすときは、これを1つ足す。
 */
export interface MasterDefinition<T extends MasterRow, Input extends object> {
  /** 画面での呼び名（取引先・商品） */
  label: string;
  api: MasterApi<T, Input>;
  blank: Input;
  /** 保存済みの1件から、入力欄の値だけを取り出す */
  toInput: (row: T) => Input;
  validate: (input: Input) => FieldError[];
  Fields: React.ComponentType<FieldsProps<Input>>;
  /** 編集したとき、既存の見積がどうなるか */
  editNote: string;
  /** 番号の右に並べる列の見出し */
  head: React.ReactNode;
  cells: (row: T, masters: Masters | null) => React.ReactNode;
}
