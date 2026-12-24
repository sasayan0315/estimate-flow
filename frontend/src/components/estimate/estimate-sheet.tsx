import { amountOf, sum } from "@/lib/estimate";
import { fromISO } from "@/lib/dates";
import { yen } from "@/lib/format";
import { ISSUER, PAYMENT_TERMS, REMARKS } from "@/lib/issuer";
import type { Line } from "@/lib/types";

export interface SheetData {
  id: string;
  title: string;
  customer: string;
  assignee: string;
  issueDate: string;
  validUntil: string;
  categories: string[];
  lines: Line[];
}

const longDate = (iso: string) => {
  const d = fromISO(iso);
  return d ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日` : "—";
};

/**
 * 顧客に渡すA4の見積書。原価・粗利・根拠など、社内の情報は載せない。
 * 見た目は styles/estimate-sheet.css、印刷時の制御は styles/print.css にある。
 */
export function EstimateSheet({ id, title, customer, assignee, issueDate, validUntil, categories, lines }: SheetData) {
  const t = sum(lines);
  let no = 0;
  return (
    <article className="sheet" aria-label="見積書">
      <h2 className="sheet-title">御見積書</h2>

      <div className="sheet-head">
        <div className="sheet-to">
          <p className="sheet-customer">
            <span>{customer}</span>
            <span>御中</span>
          </p>
          <dl className="sheet-facts">
            <dt>件名</dt>
            <dd className="font-semibold">{title}</dd>
            <dt>有効期限</dt>
            <dd>{longDate(validUntil)}</dd>
          </dl>
          <p className="mt-3">下記のとおり、お見積り申し上げます。</p>
        </div>
        <div className="sheet-from">
          <dl className="sheet-facts">
            <dt>見積番号</dt>
            <dd>{id}</dd>
            <dt>発行日</dt>
            <dd>{longDate(issueDate)}</dd>
          </dl>
          <address className="sheet-issuer">
            <p className="text-[14px] font-semibold">{ISSUER.name}</p>
            {ISSUER.address.map((v) => (
              <p key={v}>{v}</p>
            ))}
            <p>TEL {ISSUER.tel}</p>
            <p>担当：{assignee}</p>
            <span className="sheet-seal" role="img" aria-label={`${ISSUER.name}の角印`}>
              {ISSUER.seal.map((column) => (
                <span key={column} aria-hidden>
                  {column}
                </span>
              ))}
            </span>
          </address>
        </div>
      </div>

      <p className="sheet-total">
        <span>御見積金額（税込）</span>
        <b data-testid="sheet-total">¥{yen(t.total)}</b>
      </p>

      <table className="sheet-lines">
        <thead>
          <tr>
            <th className="w-8">No.</th>
            <th className="text-left!">品名・仕様</th>
            <th>数量</th>
            <th>単位</th>
            <th>単価</th>
            <th>金額</th>
          </tr>
        </thead>
        {categories.map((name, c) => {
          const rows = lines.filter((l) => l.category === c);
          if (!rows.length) return null;
          return (
            <tbody key={name}>
              <tr className="sheet-category">
                <th scope="rowgroup" colSpan={5}>
                  {name}
                </th>
                <td className="num">{yen(sum(rows).subtotal)}</td>
              </tr>
              {rows.map((l) => (
                <tr key={l.id} data-sheet-line>
                  <td className="text-center">{++no}</td>
                  <td className="sheet-name">
                    {l.name}
                    {l.spec && <small>{l.spec}</small>}
                  </td>
                  <td className="num">{(l.quantity ?? 0).toLocaleString("ja-JP")}</td>
                  <td className="text-center whitespace-nowrap">{l.unit}</td>
                  <td className="num">{yen(l.unitPrice ?? 0)}</td>
                  <td className="num">{yen(amountOf(l))}</td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>

      <div className="sheet-foot">
        <div className="sheet-notes">
          <section aria-label="お支払条件">
            <h3>お支払条件</h3>
            {PAYMENT_TERMS.map((v) => (
              <p key={v}>{v}</p>
            ))}
          </section>
          <section aria-label="備考">
            <h3>備考</h3>
            {REMARKS.map((v) => (
              <p key={v}>{v}</p>
            ))}
          </section>
        </div>
        <table className="sheet-sums">
          <tbody>
            <tr>
              <th scope="row">小計（税抜）</th>
              <td className="num">{yen(t.subtotal)}</td>
            </tr>
            <tr>
              <th scope="row">消費税（10%）</th>
              <td className="num">{yen(t.tax)}</td>
            </tr>
            <tr>
              <th scope="row">合計（税込）</th>
              <td className="num">{yen(t.total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  );
}
