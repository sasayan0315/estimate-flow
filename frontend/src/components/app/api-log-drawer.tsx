"use client";

import { useState } from "react";
import { SquareTerminal, Trash2, X } from "lucide-react";
import { apiLog, type ApiLogEntry } from "@/lib/api-log";
import { logOpenStore } from "@/lib/app-state";
import { cn } from "@/lib/utils";

const METHOD_COLOR: Record<string, string> = { GET: "text-sky-300", POST: "text-emerald-300", PUT: "text-amber-300" };
const statusColor = (s: number | null) =>
  s === null || s >= 500
    ? "bg-red-500/20 text-red-300"
    : s >= 400
      ? "bg-amber-500/20 text-amber-300"
      : "bg-emerald-500/20 text-emerald-300";
const time = (at: number) => new Date(at).toLocaleTimeString("ja-JP", { hour12: false });
const ms = (v: number) => (v < 10 ? v.toFixed(1) : Math.round(v).toString());

/** 開発者向けの通信ログ。画面を覆わず、下部に並べて表示する。 */
export function ApiLogDrawer() {
  const open = logOpenStore.use();
  const logs = apiLog.use();
  // null は「常に最新を表示」
  const [selected, setSelected] = useState<number | null>(null);
  const [tab, setTab] = useState<"request" | "response">("response");
  if (!open) return null;

  const current = logs.find((l) => l.id === selected) ?? logs[0];
  return (
    <section
      aria-label="Go API 通信ログ"
      className="flex h-[316px] flex-none animate-in flex-col border-t-2 border-emerald-500/70 bg-navy text-slate-200 duration-200 slide-in-from-bottom-10 max-md:h-[62dvh]"
    >
      <div className="flex h-9 flex-none items-center gap-2 border-b border-slate-700 px-3 text-xs">
        <SquareTerminal className="size-4 text-emerald-400" />
        <b className="font-semibold whitespace-nowrap text-white">Go API 通信ログ</b>
        <span className="hidden truncate text-slate-400 sm:inline">
          この画面から Go バックエンドへ実際に送ったリクエスト（最新50件）
        </span>
        <button
          type="button"
          onClick={() => apiLog.set([])}
          className="ml-auto flex h-6 items-center gap-1 rounded px-2 whitespace-nowrap text-slate-300 hover:bg-slate-700 hover:text-white"
        >
          <Trash2 className="size-3.5" />
          クリア
        </button>
        <button
          type="button"
          onClick={() => logOpenStore.set(false)}
          aria-label="通信ログを閉じる"
          className="grid size-6 place-items-center rounded text-slate-300 hover:bg-slate-700 hover:text-white"
        >
          <X className="size-4" />
        </button>
      </div>

      {!current ? (
        <p className="p-6 text-center text-xs text-slate-400">
          まだリクエストはありません。画面を操作すると、ここに記録されます。
        </p>
      ) : (
        <div className="grid min-h-0 flex-1 max-md:grid-rows-[40%_60%] md:grid-cols-[minmax(0,46%)_minmax(0,1fr)]">
          <ul className="min-h-0 overflow-y-auto border-slate-700 font-mono text-[11.5px] max-md:border-b md:border-r">
            {logs.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  onClick={() => setSelected(l.id === logs[0].id ? null : l.id)}
                  aria-current={l.id === current.id}
                  className="flex h-7 w-full items-center gap-2 border-b border-slate-800 px-3 text-left hover:bg-slate-800 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400 aria-[current=true]:bg-slate-700/70"
                >
                  <span className={cn("w-9 flex-none font-semibold", METHOD_COLOR[l.method])}>{l.method}</span>
                  <span className={cn("w-9 flex-none rounded text-center", statusColor(l.status))}>
                    {l.status ?? "ERR"}
                  </span>
                  <span className="min-w-0 flex-1 truncate" title={decodeURIComponent(l.path)}>
                    {decodeURIComponent(l.path)}
                  </span>
                  <span className="flex-none text-right text-slate-300">{ms(l.ms)}ms</span>
                  <span className="hidden w-16 flex-none text-right text-slate-500 lg:inline">{time(l.at)}</span>
                </button>
              </li>
            ))}
          </ul>
          <Detail entry={current} tab={tab} onTab={setTab} />
        </div>
      )}
    </section>
  );
}

function Detail({
  entry: e,
  tab,
  onTab,
}: {
  entry: ApiLogEntry;
  tab: "request" | "response";
  onTab: (t: "request" | "response") => void;
}) {
  const body = tab === "request" ? e.request : e.response;
  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <div className="flex h-8 flex-none items-center gap-1 border-b border-slate-800 px-2 text-xs">
        {(["request", "response"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => onTab(t)}
            className="h-6 rounded px-2 text-slate-400 hover:text-white aria-pressed:bg-slate-700 aria-pressed:font-semibold aria-pressed:text-white"
          >
            {t === "request" ? "Request" : "Response"}
          </button>
        ))}
        <span className="ml-auto truncate font-mono text-[11px] text-slate-400">
          往復 {ms(e.ms)}ms{e.serverMs !== null && `（うち Go ${e.serverMs.toFixed(2)}ms）`}
        </span>
      </div>
      <pre
        key={`${e.id}-${tab}`}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[11.5px] leading-[1.55] focus-visible:-outline-offset-2 focus-visible:outline-emerald-400"
      >
        {body === undefined ? (
          <span className="text-slate-500">（ボディなし）</span>
        ) : typeof body === "string" ? (
          <Truncated text={body} />
        ) : (
          <Json value={body} />
        )}
      </pre>
    </div>
  );
}

const MAX_CHARS = 30_000;
const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

/** JSON以外の応答（CSVなど）。改行も含め、届いたまま見せる。 */
function Truncated({ text }: { text: string }) {
  return (
    <>
      {text.slice(0, MAX_CHARS)}
      <Rest length={text.length} />
    </>
  );
}

function Rest({ length }: { length: number }) {
  if (length <= MAX_CHARS) return null;
  return <span className="text-slate-500">{`\n… 残り ${(length - MAX_CHARS).toLocaleString()} 文字を省略`}</span>;
}

/** 整形したJSONに色を付ける。HTMLを組み立てず、要素として描画する。 */
function Json({ value }: { value: unknown }) {
  const full = JSON.stringify(value, null, 2) ?? "";
  const text = full.slice(0, MAX_CHARS);
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    out.push(text.slice(last, m.index));
    const cls = m[2] ? "text-sky-300" : m[1] ? "text-emerald-300" : m[3] ? "text-violet-300" : "text-amber-300";
    out.push(
      <span key={m.index} className={cls}>
        {m[1] ?? m[0]}
      </span>,
      m[2] ?? "",
    );
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return (
    <>
      {out}
      <Rest length={full.length} />
    </>
  );
}
