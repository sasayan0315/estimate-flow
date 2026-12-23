const pad = (n: number) => String(n).padStart(2, "0");

export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** YYYY-MM-DD を端末の時差に影響されない日付として読む。 */
export function fromISO(s: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

export const today = () => toISO(new Date());

export function addDays(iso: string, days: number) {
  const d = fromISO(iso) ?? new Date();
  return toISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
}

/** 翌月末。 */
export function endOfNextMonth(iso: string) {
  const d = fromISO(iso) ?? new Date();
  return toISO(new Date(d.getFullYear(), d.getMonth() + 2, 0));
}

export const showDate = (iso: string) => iso.replaceAll("-", "/");

export function showDateTime(iso: string) {
  const d = new Date(iso);
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
