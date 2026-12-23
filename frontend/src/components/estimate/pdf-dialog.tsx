"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { amountOf, sum } from "@/lib/estimate";
import { showDate } from "@/lib/dates";
import { yen } from "@/lib/format";
import type { Line } from "@/lib/types";

/** 顧客に渡す見積書。原価・粗利・根拠は載せない。 */
export function PdfDialog({
  id,
  title,
  customer,
  assignee,
  issueDate,
  validUntil,
  categories,
  lines: current,
  onClose,
}: {
  id: string;
  title: string;
  customer: string;
  assignee: string;
  issueDate: string;
  validUntil: string;
  categories: string[];
  lines: Line[];
  onClose: () => void;
}) {
  // 開いた時点の明細で固定する。裏でAIの提案が反映されても、見ている見積書は途中で変わらない。
  const [lines] = useState(current);
  const t = sum(lines);
  const cell = "border-b border-slate-300 px-1.5 py-1";
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-24px)] flex-col gap-0 overflow-hidden bg-[#e2e8f0] p-0 sm:max-w-3xl">
        <div className="no-print flex h-12 flex-none items-center gap-3 border-b bg-card pr-12 pl-4">
          <DialogTitle>PDFプレビュー</DialogTitle>
          <DialogDescription className="sr-only">顧客に提出する見積書の仕上がり</DialogDescription>
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => window.print()}>
            <Printer />
            印刷・PDF保存
          </Button>
        </div>
        <div className="sheet-scroll min-h-0 overflow-y-auto">
          <article className="sheet m-3 border border-slate-300 bg-white px-4 py-6 text-[12px] leading-relaxed text-slate-900 shadow-md sm:m-5 sm:px-10 sm:py-9">
            <h2 className="mb-5 text-center text-xl font-semibold tracking-[.4em]">御見積書</h2>
            <div className="flex flex-wrap justify-between gap-x-6 gap-y-3">
              <div className="min-w-52 flex-1">
                <p className="mb-2 border-b border-slate-900 pb-0.5 text-sm">{customer}　御中</p>
                <p>件名：{title}</p>
                <p>有効期限：{showDate(validUntil)}</p>
              </div>
              <div>
                <p>見積番号：{id}</p>
                <p>見積日：{showDate(issueDate)}</p>
                <p className="mt-1.5 font-semibold">EstimateFlow Demo</p>
                <p>担当：{assignee}</p>
              </div>
            </div>
            <div className="my-4 flex items-baseline justify-between border border-slate-900 px-3.5 py-1.5 text-[13px]">
              <span>御見積金額（税込）</span>
              <b className="text-lg">¥{yen(t.total)}</b>
            </div>
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-y border-slate-900 [&>th]:px-1.5 [&>th]:py-1 [&>th]:font-semibold">
                  <th className="text-left">品名・詳細</th>
                  <th className="text-right">数量</th>
                  <th>単位</th>
                  <th className="text-right">単価</th>
                  <th className="text-right">金額</th>
                </tr>
              </thead>
              {categories.map((name, c) => {
                const rows = lines.filter((l) => l.category === c);
                if (!rows.length) return null;
                return (
                  <tbody key={name}>
                    <tr className="bg-slate-50 font-semibold">
                      <td colSpan={4} className={cell}>
                        {c + 1}. {name}
                      </td>
                      <td className={`${cell} text-right`}>{yen(sum(rows).subtotal)}</td>
                    </tr>
                    {rows.map((l) => (
                      <tr key={l.id} className="break-inside-avoid">
                        <td className={cell}>
                          {l.name}　<span className="text-slate-500">{l.spec}</span>
                        </td>
                        <td className={`${cell} text-right whitespace-nowrap`}>
                          {(l.quantity ?? 0).toLocaleString("ja-JP")}
                        </td>
                        <td className={`${cell} text-center whitespace-nowrap`}>{l.unit}</td>
                        <td className={`${cell} text-right whitespace-nowrap`}>{yen(l.unitPrice ?? 0)}</td>
                        <td className={`${cell} text-right whitespace-nowrap`}>{yen(amountOf(l))}</td>
                      </tr>
                    ))}
                  </tbody>
                );
              })}
              <tbody className="[&_td]:px-1.5 [&_td]:py-1 [&_td]:text-right">
                <tr>
                  <td colSpan={4}>小計（税抜）</td>
                  <td>{yen(t.subtotal)}</td>
                </tr>
                <tr>
                  <td colSpan={4}>消費税（10%）</td>
                  <td>{yen(t.tax)}</td>
                </tr>
                <tr className="border-t border-slate-900 font-semibold">
                  <td colSpan={4}>合計（税込）</td>
                  <td>{yen(t.total)}</td>
                </tr>
              </tbody>
            </table>
          </article>
        </div>
      </DialogContent>
    </Dialog>
  );
}
