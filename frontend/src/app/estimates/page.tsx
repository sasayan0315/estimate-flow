import type { Metadata } from "next";
import { Suspense } from "react";
import { EstimateListView } from "@/components/list/estimate-list";

export const metadata: Metadata = { title: "見積一覧" };

export default function Page() {
  // 一覧はURLの検索条件を読むため、静的に出力するときは Suspense で区切る必要がある。
  return (
    <Suspense>
      <EstimateListView />
    </Suspense>
  );
}
