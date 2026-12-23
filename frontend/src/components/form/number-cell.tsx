"use client";

import { useState } from "react";
import { parseNumber } from "@/lib/format";

/** 数値の入力欄。既定は表のセルの見た目で、フォームに置くときは className で変える。入力中は打った文字をそのまま見せ、離れるとカンマ区切りに整える。 */
export function NumberCell({
  value,
  onChange,
  decimals = 0,
  className = "cell",
  ...props
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  decimals?: number;
} & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const [text, setText] = useState<string | null>(null);
  const shown = value === null ? "" : value.toLocaleString("ja-JP", { maximumFractionDigits: decimals });
  return (
    <input
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={className}
      value={text ?? shown}
      onFocus={(e) => {
        setText(shown); // 表示を変えると選択範囲が外れるため、カンマ付きのまま編集に入る
        const el = e.currentTarget;
        requestAnimationFrame(() => document.activeElement === el && el.select());
      }}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseNumber(e.target.value);
        const unit = 10 ** decimals;
        onChange(v === null ? null : Math.round(v * unit) / unit);
      }}
      onBlur={() => setText(null)}
    />
  );
}
