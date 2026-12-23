"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { densityStore, editorStore, setDensity, tourStore, type EditorHandle } from "@/lib/app-state";
import { cn } from "@/lib/utils";

interface Step {
  title: string;
  body: string;
  /** data-tour の値。複数あれば全部を照らし、吹き出しは最初の要素に付ける */
  targets: string[];
  prepare?: (e: EditorHandle) => void;
  action?: { label: string; run: (e: EditorHandle | null) => void };
}

const STEPS: Step[] = [
  {
    title: "PDF資料から明細を作成",
    body: "AIがサンプルのPDF資料を読み取り、数量・単価つきで明細に入れます。追加した行は青く光り、いつでも元に戻せます。",
    targets: ["extract"],
    prepare: (e) => e.showChat(),
    action: { label: "PDF資料を読み込む", run: (e) => e?.extract() },
  },
  {
    title: "根拠バッジで出どころを確認",
    body: "明細ごとに「PDF資料」「過去案件」などの印が付きます。押すと、資料の読取位置や過去単価との比較が右側に出ます。",
    targets: ["evidence"],
    action: { label: "根拠を開く", run: (e) => e?.openEvidence() },
  },
  {
    title: "粗利率30%へ調整し、警告を確認",
    body: "粗利の低い行から売価を引き上げます。過去最高単価を超えた行には警告が付き、申請時に例外承認の理由が必要になります。",
    targets: ["margin", "kpi-margin"],
    prepare: (e) => e.showChat(),
    action: { label: "30%に調整する", run: (e) => e?.adjustMargin() },
  },
  {
    title: "表示の切り替えとPDF出力",
    body: "入力中は高密度、確認や打ち合わせではゆったり表示に。編集内容はそのままです。最後にPDFで見積書の仕上がりを確認できます。",
    targets: ["density", "pdf"],
    action: { label: "表示を切り替える", run: () => setDensity(densityStore.get() === "dense" ? "relaxed" : "dense") },
  },
];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const PAD = 5;
const CARD_W = 330;

export function GuideTour() {
  const step = tourStore.use();
  return step === null ? null : <TourStep key={step} index={step} />;
}

function TourStep({ index }: { index: number }) {
  const step = STEPS[index];
  const editor = editorStore.use();
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [cardH, setCardH] = useState(200);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const editorId = editor?.estimateId;
  // 共有データなので、代表案件をほかの人が申請済みにしていることがある。
  const blocked = !!editor?.locked && index < 3;

  // 編集画面の準備ができたら、対象を見える位置へ移す。
  useEffect(() => {
    const e = editorStore.get();
    if (!editorId || !e) return;
    step.prepare?.(e);
    const t = setTimeout(() => {
      find(step.targets[0])?.scrollIntoView({ block: "center" });
      next.current?.focus({ preventScroll: true });
    }, 30);
    return () => clearTimeout(t);
  }, [editorId, step]);

  // 密度の切り替えやスクロールで対象が動くため、表示中は毎フレーム位置を追う。
  useEffect(() => {
    let raf = 0;
    let last = "";
    const tick = () => {
      const found = step.targets
        .map(find)
        .filter((el) => el !== null)
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x - PAD, y: r.y - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 };
        });
      const h = card.current?.offsetHeight ?? 200;
      const key = JSON.stringify([found, h, innerWidth, innerHeight]);
      if (key !== last) {
        last = key;
        setBoxes(found);
        setCardH(h);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [step]);

  const close = () => tourStore.set(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!boxes.length) return null;
  const last = index === STEPS.length - 1;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const main = boxes[0];
  const width = Math.min(CARD_W, vw - 24);
  // 左に置けるなら左、だめなら下、それも無理なら上。
  const left = main.x - width - 16;
  const pos =
    left > 12
      ? { left, top: clamp(main.y + main.h / 2 - cardH / 2, 12, vh - cardH - 12) }
      : {
          left: clamp(main.x, 12, vw - width - 12),
          top: main.y + main.h + 12 + cardH < vh ? main.y + main.h + 12 : Math.max(12, main.y - cardH - 12),
        };
  const holes = boxes
    .map(
      (b) =>
        `M${b.x + 6} ${b.y}h${b.w - 12}a6 6 0 0 1 6 6v${b.h - 12}a6 6 0 0 1-6 6h${12 - b.w}a6 6 0 0 1-6-6v${12 - b.h}a6 6 0 0 1 6-6z`,
    )
    .join("");

  return (
    <>
      {/* くり抜いた部分はクリックを通すので、照らした対象をそのまま操作できる */}
      <svg
        className="pointer-events-none fixed inset-0 z-[60] size-full animate-in duration-200 fade-in"
        aria-hidden="true"
      >
        <path
          d={`M0 0H${vw}V${vh}H0z${holes}`}
          fill="#0f172a"
          fillOpacity=".58"
          fillRule="evenodd"
          className="pointer-events-auto"
        />
        {boxes.map((b, i) => (
          <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx="6" fill="none" stroke="#38bdf8" strokeWidth="2" />
        ))}
      </svg>
      <div
        ref={card}
        role="dialog"
        aria-label={`30秒ガイド ${index + 1}/${STEPS.length}`}
        style={{ ...pos, width }}
        className="fixed z-[61] animate-in rounded-xl bg-white p-4 shadow-2xl ring-1 ring-slate-900/10 duration-200 fade-in zoom-in-95"
      >
        <div className="flex items-start gap-2">
          <span className="grid size-6 flex-none place-items-center rounded-full bg-primary text-xs font-semibold text-white">
            {index + 1}
          </span>
          <h2 className="flex-1 text-sm leading-6 font-semibold">{step.title}</h2>
          <button
            type="button"
            onClick={close}
            aria-label="ガイドを閉じる"
            className="grid size-6 place-items-center rounded text-slate-500 hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-slate-600">{step.body}</p>
        {blocked && (
          <p className="mt-2 rounded bg-warn-soft px-2 py-1 text-xs text-warn">
            この案件は申請済みのため試せません。「デモ初期化」を押すと最初の状態に戻ります。
          </p>
        )}
        {step.action && (
          <Button
            variant="outline"
            className="mt-3 h-8 w-full border-sky-300 bg-sky-50 text-xs text-primary-strong"
            disabled={blocked}
            onClick={() => step.action?.run(editor)}
          >
            {step.action.label}
          </Button>
        )}
        <div className="mt-3 flex items-center gap-2">
          <div className="flex gap-1" aria-hidden="true">
            {STEPS.map((_, i) => (
              <span
                key={i}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === index ? "w-4 bg-primary" : "w-1.5 bg-slate-300",
                )}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={close}
            className="ml-auto rounded px-2 py-1 text-xs text-slate-500 hover:text-slate-900 hover:underline"
          >
            スキップ
          </button>
          {index > 0 && (
            <Button variant="outline" className="h-7 px-2.5 text-xs" onClick={() => tourStore.set(index - 1)}>
              戻る
            </Button>
          )}
          <Button
            ref={next}
            className="h-7 px-3 text-xs"
            onClick={() => {
              if (!last) return tourStore.set(index + 1);
              close();
              editorStore.get()?.openPdf();
            }}
          >
            {last ? "PDFを見て終了" : "次へ"}
          </Button>
        </div>
      </div>
    </>
  );
}

function find(name: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour~="${name}"]`)) {
    if (el.getClientRects().length) return el;
  }
  return null;
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
