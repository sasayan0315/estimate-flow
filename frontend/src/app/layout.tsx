import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/app/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "EstimateFlow", template: "%s | EstimateFlow" },
  description: "AIがPDF資料と過去案件から下書きする、見積管理システムのデモ（すべて架空データ）",
};

export const viewport: Viewport = { themeColor: "#ffffff" };

// 描画前に表示密度を復元し、読み込み時のちらつきを防ぐ。
const restoreDensity = `try{if(localStorage.getItem("estimateflow:density")==="relaxed")document.documentElement.dataset.density="relaxed"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: restoreDensity }} />
      </head>
      <body className="antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
