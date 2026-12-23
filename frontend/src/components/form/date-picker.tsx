"use client";

import { useState } from "react";
import { ja } from "date-fns/locale";
import { CalendarDays } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addDays, endOfNextMonth, fromISO, showDate, today, toISO } from "@/lib/dates";
import { cn } from "@/lib/utils";

/** カレンダー付きの日付欄。base を渡すと「30日後」「翌月末」をその日付から数える。 */
export function DatePicker({
  value,
  onChange,
  base,
  baseLabel,
  min,
  className,
  disabled,
  ...aria
}: {
  value: string;
  onChange: (iso: string) => void;
  base?: string;
  baseLabel?: string;
  min?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "data-cell"?: string;
}) {
  const [open, setOpen] = useState(false);
  const pick = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        disabled={disabled}
        className={cn("field", !value && "text-muted-foreground", className)}
        {...aria}
      >
        <CalendarDays className="size-3.5 flex-none text-primary" />
        <span className="truncate">{value ? showDate(value) : "日付を選択"}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto gap-0 p-0">
        {open && <PickerBody value={value} base={base || today()} baseLabel={baseLabel} min={min} onPick={pick} />}
      </PopoverContent>
    </Popover>
  );
}

function PickerBody({
  value,
  base,
  baseLabel,
  min,
  onPick,
}: {
  value: string;
  base: string;
  baseLabel?: string;
  min?: string;
  onPick: (iso: string) => void;
}) {
  const quick = [
    { label: "今日", iso: today() },
    { label: "30日後", iso: addDays(base, 30) },
    { label: "翌月末", iso: endOfNextMonth(base) },
  ];
  const selected = fromISO(value);
  const minDate = min ? fromISO(min) : undefined;
  return (
    <>
      <div className="border-b p-2">
        <div className="grid grid-cols-3 gap-1.5">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              disabled={!!min && q.iso < min}
              onClick={() => onPick(q.iso)}
              className="rounded-md border border-input bg-card py-1 text-center text-xs leading-tight shadow-btn transition hover:border-primary hover:bg-accent active:scale-[0.98] disabled:opacity-40"
            >
              <span className="block font-semibold">{q.label}</span>
              <span className="text-[10.5px] text-muted-foreground">{showDate(q.iso).slice(5)}</span>
            </button>
          ))}
        </div>
        {baseLabel && (
          <p className="mt-1.5 text-[11px] text-muted-foreground">30日後・翌月末は{baseLabel}から数えます</p>
        )}
      </div>
      <Calendar
        mode="single"
        locale={ja}
        selected={selected}
        defaultMonth={selected}
        disabled={minDate && { before: minDate }}
        onSelect={(d) => d && onPick(toISO(d))}
        className="[--cell-size:--spacing(8)]"
      />
    </>
  );
}
