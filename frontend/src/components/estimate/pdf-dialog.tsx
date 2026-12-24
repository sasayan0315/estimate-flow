"use client";

import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { EstimateSheet, type SheetData } from "@/components/estimate/estimate-sheet";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** 見積書の仕上がりを確かめ、ブラウザの印刷機能でPDFに保存する。 */
export function PdfDialog({ onClose, ...current }: SheetData & { onClose: () => void }) {
  // 開いた時点の内容で固定する。裏でAIの提案が反映されても、見ている見積書は途中で変わらない。
  const [sheet] = useState(current);

  // ブラウザはページの題名をPDFのファイル名にする。Ctrl+P で印刷しても同じ名前になるよう、開いている間だけ変える。
  const fileName = `御見積書_${sheet.id}_${sheet.customer}`;
  useEffect(() => {
    const before = document.title;
    document.title = fileName;
    return () => {
      document.title = before;
    };
  }, [fileName]);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-24px)] flex-col gap-0 overflow-hidden bg-[#e2e8f0] p-0 sm:max-w-[860px]">
        <div className="no-print flex min-h-12 flex-none items-center gap-3 border-b bg-card py-1.5 pr-12 pl-4">
          <DialogTitle className="whitespace-nowrap">PDFプレビュー</DialogTitle>
          <DialogDescription className="sr-only">顧客に提出する見積書の仕上がり</DialogDescription>
          <p className="ml-auto text-(length:--text-note) text-muted-foreground max-sm:hidden">
            送信先で「PDFに保存」を選び、「ヘッダーとフッター」は外してください
          </p>
          <Button size="sm" className="max-sm:ml-auto" onClick={() => window.print()}>
            <Printer />
            PDF保存 / 印刷
          </Button>
        </div>
        <div className="sheet-scroll min-h-0 overflow-y-auto">
          <EstimateSheet {...sheet} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
