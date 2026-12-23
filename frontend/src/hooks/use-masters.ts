"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Masters } from "@/lib/types";

let cache: Promise<Masters> | null = null;

/** マスタは一度だけ取得して使い回す。失敗したときは次の表示で取り直す。 */
function loadMasters() {
  cache ??= api.masters().catch((e) => {
    cache = null;
    throw e;
  });
  return cache;
}

export function useMasters() {
  const [masters, setMasters] = useState<Masters | null>(null);
  useEffect(() => {
    let alive = true;
    loadMasters().then(
      (m) => alive && setMasters(m),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  return masters;
}

/** 取引先の選択肢。よみがなとコードでも探せるようにする。 */
export const customerOptions = (customers: Masters["customers"]) =>
  customers.map((c) => ({ value: c.id, label: c.name, keywords: `${c.kana} ${c.id}` }));

/** 担当者の選択肢。 */
export const assigneeOptions = (assignees: Masters["assignees"]) =>
  assignees.map((a) => ({ value: a.id, label: a.name }));
