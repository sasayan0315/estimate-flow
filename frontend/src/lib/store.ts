import { useSyncExternalStore } from "react";

/** コンポーネントの外から更新できる最小限のストア。serverValue は SSR とハイドレーション時の値。 */
export function createStore<T>(initial: T, serverValue: T = initial) {
  let value = initial;
  const listeners = new Set<() => void>();
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  };
  const get = () => value;
  return {
    get,
    set(next: T | ((prev: T) => T)) {
      value = typeof next === "function" ? (next as (prev: T) => T)(value) : next;
      listeners.forEach((fn) => fn());
    },
    use: () => useSyncExternalStore(subscribe, get, () => serverValue),
  };
}
