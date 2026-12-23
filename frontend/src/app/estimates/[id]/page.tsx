import type { Metadata } from "next";
import { EstimateLoader } from "@/components/estimate/estimate-loader";

export async function generateMetadata({ params }: PageProps<"/estimates/[id]">): Promise<Metadata> {
  return { title: decodeURIComponent((await params).id) };
}

export default async function Page({ params }: PageProps<"/estimates/[id]">) {
  return <EstimateLoader id={decodeURIComponent((await params).id)} />;
}
