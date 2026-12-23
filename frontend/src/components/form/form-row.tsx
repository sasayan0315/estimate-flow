import { cn } from "@/lib/utils";

/** ダイアログの入力欄1つ分。上に項目名、下にエラー文を出す。2列の grid の中に置く。 */
export function FormRow({
  label,
  id,
  error,
  wide,
  children,
}: {
  label: string;
  /** 入力欄の id */
  id: string;
  error?: string;
  /** 2列分の幅を使う */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold">
        {label}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
