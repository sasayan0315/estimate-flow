"use client";

import { useState } from "react";
import { PencilLine, Plus } from "lucide-react";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { matches, yen } from "@/lib/format";
import type { Masters } from "@/lib/types";

/** 行の追加。商品マスタから検索して選ぶか、検索した文字をそのまま品名にして空の行を足す。 */
export function ProductPicker({ masters, kind, category, onPick }: {
  masters: Masters | null;
  kind: string;
  category: number;
  onPick: (choice: { productId: string } | { name: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const pick = (c: { productId: string } | { name: string }) => {
    setOpen(false);
    setQ("");
    onPick(c);
  };
  const hit = (masters?.products ?? []).filter((p) => matches(`${p.name} ${p.spec} ${p.id}`, q));
  const here = hit.filter((p) => p.kind === kind && p.category === category);
  const others = hit.filter((p) => !(p.kind === kind && p.category === category));
  const item = (p: (typeof hit)[number]) => (
    <CommandItem key={p.id} value={p.id} onSelect={() => pick({ productId: p.id })}>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{p.name}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{p.spec}</span>
      </span>
      <span className="flex-none text-right text-xs">¥{yen(p.unitPrice)}<span className="text-muted-foreground"> /{p.unit}</span></span>
    </CommandItem>
  );
  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) setQ(""); }}>
      <PopoverTrigger type="button" className="ml-2.5 inline-flex h-[21px] items-center gap-0.5 rounded border border-input bg-card px-2 align-middle text-(length:--t-s) font-normal text-primary shadow-btn transition hover:border-primary hover:bg-accent active:scale-[0.98]">
        <Plus className="size-3" />行を追加
      </PopoverTrigger>
      {/* 閉じた後は、追加した行の品名へフォーカスを移すため、ボタンへ戻さない */}
      <PopoverContent align="start" className="w-[340px] max-w-[calc(100vw-20px)] p-0 font-normal" onCloseAutoFocus={(e) => e.preventDefault()}>
        <Command shouldFilter={false}>
          <CommandInput value={q} onValueChange={setQ} placeholder="商品マスタを検索（例：デスク）" />
          <CommandList className="max-h-80">
            {here.length > 0 && <CommandGroup heading="この分類の商品">{here.map(item)}</CommandGroup>}
            {others.length > 0 && <CommandGroup heading="そのほかの商品">{others.map(item)}</CommandGroup>}
            <CommandGroup heading="マスタにない品目">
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
