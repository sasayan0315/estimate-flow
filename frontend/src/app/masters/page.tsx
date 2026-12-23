import type { Metadata } from "next";
import { Suspense } from "react";
import { MastersView } from "@/components/masters/masters-view";

export const metadata: Metadata = { title: "マスタ管理" };

export default function Page() {
  // 検索条件をURLから読むため、見積一覧と同じく Suspense で区切る。
  return (
    <Suspense>
      <MastersView />
    </Suspense>
  );
}
