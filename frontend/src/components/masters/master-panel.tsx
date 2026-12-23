"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { MasterDefinition, MasterRow } from "@/components/masters/definition";
import { DeleteDialog } from "@/components/masters/delete-dialog";
import { MasterDialog } from "@/components/masters/master-dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/patterns/page-state";
import { SectionCard } from "@/components/patterns/section-card";
import { Button } from "@/components/ui/button";
import { useApiQuery } from "@/hooks/use-api-query";
import { useMasters } from "@/hooks/use-masters";
import { showDateTime } from "@/lib/dates";
import { updateMasterFilter } from "@/lib/master-filter";
import { mastersRevision } from "@/lib/masters";

/** マスタ1種類分の一覧と、登録・編集・削除。種類ごとの違いは def で受け取る。 */
export function MasterPanel<T extends MasterRow, Input extends object>({
  def,
  query,
  creating,
  onCreateEnd,
}: {
  def: MasterDefinition<T, Input>;
  /** 絞り込みのクエリ文字列 */
  query: string;
  creating: boolean;
  onCreateEnd: () => void;
}) {
  const masters = useMasters();
  // 選択肢と同じ合図で取り直す。更新した側は invalidateMasters を1回呼べば、一覧も選択肢も新しくなる。
  const revision = mastersRevision.use();
  const { data, error, reload } = useApiQuery(`${revision}:${query}`, (signal) => def.api.list(query, signal), {
    delayMs: query ? 200 : 0,
  });
  const [editing, setEditing] = useState<T | null>(null);
  const [deleting, setDeleting] = useState<T | null>(null);

  return (
    <div className="page flex min-h-0 flex-1 flex-col px-(--space-page) py-(--space-gap)">
      <SectionCard
        title={def.label}
        label={`${def.label}マスタ`}
        plain
        meta={
          data && (
            <span data-testid="master-count">
              {data.items.length === data.total ? "" : `${data.items.length}件 / `}全{data.total}件（上限{data.limit}
              件）
            </span>
          )
        }
      >
        <div className="min-h-0 flex-1 overflow-auto">
          {error ? (
            <ErrorState title={`${def.label}を読み込めませんでした`} message={error.message} onRetry={reload} />
          ) : !data ? (
            <LoadingState />
          ) : data.items.length === 0 ? (
            <EmptyState message={`条件に合う${def.label}はありません。`}>
              <Button variant="link" onClick={() => updateMasterFilter({ q: "", kind: "" })}>
                検索条件をクリア
              </Button>
            </EmptyState>
          ) : (
            <table className="list-table">
              <thead>
                <tr>
                  <th>番号</th>
                  {def.head}
                  <th className="max-[1100px]:hidden">使用中の見積</th>
                  <th className="max-[1100px]:hidden">更新</th>
                  <th aria-label="操作" />
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr key={row.id} onClick={(e) => !(e.target as HTMLElement).closest("button") && setEditing(row)}>
                    <td className="c-id">{row.id}</td>
                    {def.cells(row, masters)}
                    <td className="hide-sp max-[1100px]:hidden">
                      {data.usage[row.id] ? (
                        `${data.usage[row.id]}件`
                      ) : (
                        <span className="text-muted-foreground">なし</span>
                      )}
                    </td>
                    <td className="hide-sp max-[1100px]:hidden">{showDateTime(row.updatedAt)}</td>
                    <td className="c-status w-px">
                      <span className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`${row.name}を編集`}
                          onClick={() => setEditing(row)}
                        >
                          <Pencil />
                          編集
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`${row.name}を削除`}
                          onClick={() => setDeleting(row)}
                        >
                          <Trash2 />
                        </Button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </SectionCard>

      {(creating || editing) && (
        <MasterDialog
          def={def}
          row={editing}
          onClose={() => {
            setEditing(null);
            onCreateEnd();
          }}
          // 絞り込んだままだと、登録したものが一覧に出ないことがある
          onCreated={() => updateMasterFilter({ q: "", kind: "" })}
        />
      )}
      {deleting && (
        <DeleteDialog
          def={def}
          row={deleting}
          usedBy={data?.usage[deleting.id] ?? 0}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
