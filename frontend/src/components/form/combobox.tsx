"use client";

import { useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { matches } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface ComboOption {
  value: string;
  label: string;
  /** よみがな・コードなど、検索だけに使う文字 */
  keywords?: string;
}

/** 検索付きの選択欄。入力で絞り込み、上下キーとEnterで選ぶ。 */
export function Combobox({
  value,
  options,
  onChange,
  placeholder,
  searchPlaceholder,
  className,
  disabled,
  ...aria
}: {
  value: string;
  options: ComboOption[];
  onChange: (v: string) => void;
  placeholder: string;
  searchPlaceholder: string;
  className?: string;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "data-cell"?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        role="combobox"
        aria-expanded={open}
        disabled={disabled}
        className={cn("field justify-between", !selected && "text-muted-foreground", className)}
        {...aria}
      >
        <span className="truncate">{selected?.label ?? placeholder}</span>
        {!disabled && <ChevronsUpDown className="size-3.5 flex-none text-slate-500" />}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[max(var(--radix-popover-trigger-width),260px)] p-0">
        <Command
          defaultValue={value}
          filter={(_, search, keywords) => (matches(keywords?.join(" ") ?? "", search) ? 1 : 0)}
        >
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList className="p-1">
            <CommandEmpty>該当する候補がありません</CommandEmpty>
            {options.map((o) => (
              <CommandItem
                key={o.value}
                value={o.value}
                keywords={[o.label, o.keywords ?? ""]}
                data-checked={o.value === value}
                onSelect={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
              >
                {o.label}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
