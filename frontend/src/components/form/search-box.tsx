import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** 一覧の検索欄。打つたびに onChange を呼ぶので、APIを呼ぶ側で打ち終わりを待つ（useApiQuery の delayMs）。 */
export function SearchBox({
  value,
  onChange,
  label,
  placeholder,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  /** 読み上げ用の名前 */
  label: string;
  placeholder: string;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex h-(--control-height) w-72 items-center gap-1.5 rounded-(--radius-control) border border-input bg-card px-2.5 text-muted-foreground shadow-[inset_0_1px_2px_rgb(15_23_42/.08)] focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20 hover:border-primary max-sm:w-auto max-sm:min-w-0 max-sm:flex-1",
        className,
      )}
    >
      <Search className="size-3.5 flex-none" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-(length:--text-data) text-foreground outline-none placeholder:text-[#6b7a8f]"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="検索文字を消す">
          <X className="size-3.5" />
        </button>
      )}
    </label>
  );
}
