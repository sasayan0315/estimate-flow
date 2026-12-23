"use client";

import { useState } from "react";
import { PencilLine, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { matches, yen } from "@/lib/format";
import type { Masters } from "@/lib/types";
import { cn } from "@/lib/utils";

export type LineChoice = { productId: string } | { name: string };

const LOOK = {
  /** 分類見出しの小さいボタン */
  inline:
    "ml-2.5 inline-flex h-[21px] items-center gap-0.5 rounded border border-input bg-card px-2 align-middle text-(length:--t-s) font-normal text-primary shadow-btn transition hover:border-primary hover:bg-accent active:scale-[0.98]",
  /** 明細カード右上 */
  toolbar: cn(
    buttonVariants({ variant: "outline", size: "sm" }),
    "border-primary bg-accent font-semibold text-primary-strong hover:bg-primary hover:text-white aria-expanded:bg-primary aria-expanded:text-white",
  ),
  /** 表の最下部いっぱい */
  bottom:
    "flex h-10 w-full items-center justify-center gap-1.5 rounded-md border-[1.5px] border-dashed border-primary/60 bg-[#f6faff] text-(length:--t-m) font-semibold text-primary-strong transition hover:border-solid hover:border-primary hover:bg-accent active:scale-[0.995]",
};

/**
 * 行の追加。商品マスタから検索して選ぶか、検索した文字をそのまま品名にして空の行を足す。
 * look が inline 以外のときは、どの分類に入れるかも選べる。
 */
export function ProductPicker({
  masters,
  kind,
  categories,
  category,
  look,
  onPick,
}: {
  masters: Masters | null;
  kind: string;
  categories: string[];
  /** 最初に選んでおく分類 */
  category: number;
  look: keyof typeof LOOK;
  onPick: (category: number, choice: LineChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [target, setTarget] = useState(category);
  const change = (v: boolean) => {
    setOpen(v);
    if (v) setTarget(category);
    else setQ("");
  };
  const pick = (c: LineChoice) => {
    change(false);
    onPick(target, c);
  };
  const hit = (masters?.products ?? []).filter((p) => matches(`${p.name} ${p.spec} ${p.id}`, q));
  const here = hit.filter((p) => p.kind === kind && p.category === target);
  const others = hit.filter((p) => !(p.kind === kind && p.category === target));
  const item = (p: (typeof hit)[number]) => (
    <CommandItem key={p.id} value={p.id} onSelect={() => pick({ productId: p.id })}>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{p.name}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{p.spec}</span>
      </span>
      <span className="flex-none text-right text-xs">
        ¥{yen(p.unitPrice)}
        <span className="text-muted-foreground"> /{p.unit}</span>
      </span>
    </CommandItem>
  );
  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger type="button" className={LOOK[look]}>
        <Plus className={look === "inline" ? "size-3" : "size-3.5"} />
        {look === "inline" ? "行を追加" : "明細行を追加"}
      </PopoverTrigger>
      {/* 閉じた後は、追加した行の入力欄へフォーカスを移すため、ボタンへ戻さない */}
      <PopoverContent
        align={look === "toolbar" ? "end" : look === "bottom" ? "center" : "start"}
        className="w-[360px] max-w-[calc(100vw-20px)] gap-0 p-0 font-normal"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {look !== "inline" && (
          <div
            role="group"
            aria-label="追加先の分類"
            className="flex flex-wrap items-center gap-1.5 border-b p-2 text-xs"
          >
            <span className="text-muted-foreground">追加先</span>
            {categories.map((name, i) => (
              <button
                key={name}
                type="button"
                aria-pressed={target === i}
                onClick={() => setTarget(i)}
                className="rounded-full border border-input bg-card px-2 py-0.5 transition hover:border-primary aria-pressed:border-primary aria-pressed:bg-[#dbeafe] aria-pressed:font-semibold aria-pressed:text-primary-strong"
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <Command shouldFilter={false}>
          <CommandInput autoFocus value={q} onValueChange={setQ} placeholder="商品マスタを検索（例：デスク）" />
          <CommandList className="max-h-80 scroll-pb-12">
            {here.length > 0 && <CommandGroup heading="この分類の商品">{here.map(item)}</CommandGroup>}
            {others.length > 0 && <CommandGroup heading="そのほかの商品">{others.map(item)}</CommandGroup>}
            {/* マスタにない品目の入口は、一覧をスクロールしなくても見えるよう下端に固定する。
                CommandList を分けると Enter の選択先がこちらに移るため、同じリストに置く */}
            <CommandGroup className="sticky bottom-0 border-t bg-popover">
              <CommandItem value="__blank__" onSelect={() => pick({ name: q.trim() })}>
                <PencilLine className="size-3.5" />
                {q.trim() ? `「${q.trim()}」を手入力で追加` : "空の行を追加"}
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
