import { readFileSync } from "node:fs";
import path from "node:path";
import { Ajv2020 } from "ajv/dist/2020";
import { parse } from "yaml";
import { expect, test } from "./fixtures";

type Json = Record<string, unknown>;
const spec = parse(readFileSync(path.join(process.cwd(), "../docs/openapi.yaml"), "utf8")) as {
  paths: Record<string, Json>;
  components: { schemas: Json };
};

/** 応答の定義に書いていない項目も見つけるため、確かめるときだけ余分な項目を禁じる。 */
function strict(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strict);
  if (node === null || typeof node !== "object") return node;
  const out = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, strict(v)]));
  return "properties" in out && !("additionalProperties" in out) ? { ...out, additionalProperties: false } : out;
}

const ajv = new Ajv2020({ strict: false, validateFormats: false, allErrors: true });
ajv.addSchema(strict({ $id: "spec", ...spec }) as Json);
const pointer = (keys: string[]) =>
  `spec#/${keys.map((k) => encodeURIComponent(k.replaceAll("~", "~0").replaceAll("/", "~1"))).join("/")}`;

/** $ref をたどりながら、応答1つ分のスキーマの場所を探す。 */
function schemaOf(route: string, method: string, status: number): string {
  let keys = ["paths", route, method, "responses", String(status)];
  const at = () => keys.reduce<unknown>((n, k) => (n as Json | undefined)?.[k], spec) as Json | undefined;
  const ref = at()?.$ref as string | undefined;
  if (ref) keys = ref.slice(2).split("/");
  expect(at(), `${method} ${route} ${status} の定義`).toBeTruthy();
  return pointer([...keys, "content", "application/json", "schema"]);
}

test("openapi.yaml：すべてのAPIの実際の応答が、定義と一致する", async ({ request }) => {
  const covered = new Set<string>();
  async function check(method: string, route: string, status: number, id = "", data?: unknown, query = "") {
    const url = route.replace("{id}", id) + query;
    const res = await request.fetch(url, { method, data });
    const body = await res.json();
    expect(res.status(), `${method} ${url}: ${JSON.stringify(body)}`).toBe(status);
    const valid = ajv.validate(schemaOf(route, method.toLowerCase(), status), body);
    expect(valid ? [] : ajv.errors, `${method} ${url}`).toEqual([]);
    covered.add(`${method.toLowerCase()} ${route}`);
    return body;
  }

  const clients = "/api/masters/clients";
  const items = "/api/masters/items";
  const estimates = "/api/estimates";
  const one = `${estimates}/{id}`;

  await check("GET", "/api/health", 200);
  await check("GET", "/api/dashboard", 200);
  await check("GET", "/api/masters", 200);

  await check("GET", clients, 200);
  await check("POST", clients, 201, "", { name: "株式会社ミホン", kana: "みほん" });
  await check("POST", clients, 422, "", { name: "" });
  await check("GET", `${clients}/{id}`, 200, "C009");
  await check("GET", `${clients}/{id}`, 404, "C999");
  await check("PUT", `${clients}/{id}`, 200, "C009", { version: 1, name: "ミホン商会" });
  await check("PUT", `${clients}/{id}`, 409, "C009", { version: 1, name: "ミホン商会" });
  await check("DELETE", `${clients}/{id}`, 409, "C001", undefined, "?version=1");
  await check("DELETE", `${clients}/{id}`, 200, "C009", undefined, "?version=2");

  const product = { kind: "office", category: 0, name: "集音パネル", unit: "枚", unitCost: 1, unitPrice: 2 };
  await check("GET", items, 200);
  await check("GET", items, 422, "", undefined, "?kind=x");
  await check("POST", items, 201, "", product);
  await check("GET", `${items}/{id}`, 200, "P050");
  await check("PUT", `${items}/{id}`, 200, "P050", { ...product, version: 1, spec: "白" });
  await check("DELETE", `${items}/{id}`, 409, "office-01", undefined, "?version=1");
  await check("DELETE", `${items}/{id}`, 200, "P050", undefined, "?version=2");

  await check("GET", estimates, 200);
  await check("GET", estimates, 422, "", undefined, "?page=0");
  const csv = await request.get(`${estimates}/export.csv`);
  const definition = spec.paths[`${estimates}/export.csv`] as { get: { responses: Record<string, { content: Json }> } };
  expect(Object.keys(definition.get.responses["200"].content)).toEqual([csv.headers()["content-type"].split(";")[0]]);
  await check("GET", `${estimates}/export.csv`, 422, "", undefined, "?status=x");
  const dates = { issueDate: "2026-04-01", validUntil: "2026-04-30" };
  const refs = { customerId: "C001", assigneeId: "U01" };
  const created = await check("POST", estimates, 201, "", { title: "新規", kind: "office", ...refs, ...dates });
  await check("PUT", one, 409, created.id, { version: 9 });
  await check("PUT", one, 200, created.id, {
    version: 1,
    title: "保存",
    status: "draft",
    lines: [],
    ...refs,
    ...dates,
  });
  await check("POST", `${one}/submit`, 422, created.id, { version: 2 });

  for (const id of ["EST-2026-0418", "EST-2026-0414", "EST-2026-0412", "EST-2026-0406"])
    await check("GET", one, 200, id);
  for (const data of [
    { action: "extract_pdf" },
    { action: "propose_prices" },
    { action: "adjust_margin", targetMargin: 0.4 },
    { action: "free_text", prompt: "要確認を見せて" },
  ])
    await check("POST", `${one}/ai-suggest`, 200, "EST-2026-0418", data);
  await check("POST", `${one}/ai-suggest`, 409, "EST-2026-0417", { action: "extract_pdf" });
  await check("POST", `${one}/approval-preview`, 200, "EST-2026-0418", { lines: [] });
  await check("POST", `${one}/submit`, 422, "EST-2026-0398", { version: 1 });
  await check("POST", `${one}/submit`, 200, "EST-2026-0398", { version: 1, exceptionReason: "継続取引のため" });
  await check("POST", `${one}/reject`, 422, "EST-2026-0398", { version: 2 });
  await check("POST", `${one}/reject`, 200, "EST-2026-0398", { version: 2, comment: "要再検討" });
  await check("POST", `${one}/withdraw`, 200, "EST-2026-0417", { version: 1 });
  await check("POST", `${one}/approve`, 200, "EST-2026-0408", { version: 1 });
  await check("POST", `${one}/mark-sent`, 200, "EST-2026-0408", { version: 2 });
  await check("POST", "/api/demo/reset", 200);

  const all = Object.entries(spec.paths).flatMap(([route, item]) =>
    Object.keys(item)
      .filter((k) => k !== "parameters")
      .map((m) => `${m} ${route}`),
  );
  expect([...covered].sort(), "確かめていないAPI").toEqual(all.sort());
});
