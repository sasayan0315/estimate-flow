"use client";

import { useState } from "react";

/**
 * ダイアログを閉じたとき、開く前にいたボタンへフォーカスを戻す。戻り値を DialogContent に渡す。
 * DialogTrigger を使わず、条件つきの描画で開くダイアログでは、Radix は戻り先を知らないため。
 */
export function useReturnFocus() {
  const [opener] = useState(() => document.activeElement);
  return {
    onCloseAutoFocus: (e: Event) => {
      e.preventDefault();
      if (opener instanceof HTMLElement) opener.focus();
    },
  };
}
