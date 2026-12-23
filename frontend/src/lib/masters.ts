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
