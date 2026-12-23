"use client";

import { useState } from "react";
import { CircleAlert } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * 入力欄に検証メッセージを添える。フォーカス中とホバー中だけ吹き出しを出す。
 * メッセージの有無で要素構造を変えない（変えると入力中のフォーカスが外れる）。
 */
export function CellTip({
  message,
  children,
  className,
}: {
  message?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  return (
    <Tooltip open={!!message && (hover || focus)}>
      <TooltipTrigger asChild>
        <span
          className={className ?? "block"}
          onPointerEnter={() => setHover(true)}
          onPointerLeave={() => setHover(false)}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
        >
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        sideOffset={6}
        className="bg-red-700 text-white [&>span>svg]:bg-red-700! [&>span>svg]:fill-red-700!"
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <CircleAlert className="size-3.5 flex-none" />
        {message}
      </TooltipContent>
    </Tooltip>
  );
}
