"use client";

import { useEffect } from "react";
import { loadMasters, mastersCache, mastersRevision } from "@/lib/masters";
import type { Masters } from "@/lib/types";

/** マスタの選択肢。取得は1回で済ませて使い回し、失効したら（lib/masters.ts）取り直して表示に反映する。 */
export function useMasters() {
  const revision = mastersRevision.use();
  useEffect(() => void loadMasters(), [revision]);
  return mastersCache.use();
}

/** 取引先の選択肢。よみがなとコードでも探せるようにする。 */
export const customerOptions = (customers: Pick<Masters["customers"][number], "id" | "name" | "kana">[]) =>
  customers.map((c) => ({ value: c.id, label: c.name, keywords: `${c.kana} ${c.id}` }));

/** 担当者の選択肢。 */
export const assigneeOptions = (assignees: Masters["assignees"]) =>
  assignees.map((a) => ({ value: a.id, label: a.name }));
