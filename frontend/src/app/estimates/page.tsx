import type { Metadata } from "next";
import { EstimateListView } from "@/components/list/estimate-list";

export const metadata: Metadata = { title: "見積一覧" };

export default function Page() {
  return <EstimateListView />;
}
