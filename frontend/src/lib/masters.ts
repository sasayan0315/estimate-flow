import { api } from "@/lib/api";
import { createStore } from "@/lib/store";
import type { Masters } from "@/lib/types";

// 選択肢（取引先・商品・担当者など）のキャッシュ。画面からは hooks/use-masters.ts を通して使う。
//
// 「いつ古くなるか」を版の番号1つで表す。マスタを変えた側は番号を進めるだけでよく、
// どの画面が何を表示しているかを知らなくてよい。

const mastersStore = createStore<Masters | null>(null);
/** 選択肢の版。進むと、表示中の画面は取り直し、ほかの画面は次に開いたときに取り直す。 */
export const mastersRevision = createStore(0);

/** 取得済み、または取得中の版 */
let loaded: number | null = null;

/** キャッシュを失効させる。マスタの登録・変更・削除、デモ初期化のあとに必ず呼ぶ。 */
export const invalidateMasters = () => mastersRevision.set((n) => n + 1);

/**
 * いまの版を取得済みでなければ取得する。同時に何か所から呼ばれても、リクエストは版ごとに1回。
 * 取り直している間は前の選択肢を残す。失敗したときは、次に呼ばれたときに取り直す。
 */
export async function loadMasters() {
  const revision = mastersRevision.get();
  if (loaded === revision) return;
  loaded = revision;
  try {
    const masters = await api.masters();
    // 取得中にさらに失効していたら、この結果はもう古い。新しい版の取得に任せる。
    if (mastersRevision.get() === revision) mastersStore.set(masters);
  } catch {
    if (loaded === revision) loaded = null;
  }
}

export const mastersCache = { get: mastersStore.get, use: mastersStore.use };
