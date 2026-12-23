import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { parseDocument } from "yaml";

// docs/openapi.yaml が壊れていないことと、Go のルートとの過不足を確かめる。
// 応答の中身が定義と合っているかは、サーバーが要るので e2e/openapi.spec.ts で確かめる。

interface Operation {
  operationId: string;
  parameters?: object[];
  responses: Record<string, object>;
}
type PathItem = Record<string, Operation> & { parameters?: object[] };

const root = path.join(process.cwd(), "..");
const doc = parseDocument(readFileSync(path.join(root, "docs/openapi.yaml"), "utf8"));
const spec = doc.toJS() as { openapi: string; paths: Record<string, PathItem> };
const METHODS = ["get", "post", "put", "delete", "patch"];

const operations = Object.entries(spec.paths).flatMap(([url, item]) =>
  METHODS.filter((m) => item[m]).map((m) => ({
    key: `${m.toUpperCase()} ${url}`,
    url,
    op: item[m],
    params: [...(item.parameters ?? []), ...(item[m].parameters ?? [])],
  })),
);

function resolve(ref: string): unknown {
  return ref
    .replace(/^#\//, "")
    .split("/")
    .reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], spec);
}

test("openapi.yaml：YAMLとして正しく、OpenAPI 3.1 の必須項目がそろう", () => {
  expect(doc.errors.map(String)).toEqual([]); // 重複したキーもここで見つかる
  expect(doc.warnings.map(String)).toEqual([]);
  expect(spec.openapi).toMatch(/^3\.1\./);
  const ids = operations.map(({ op }) => op.operationId);
  expect(new Set(ids).size).toBe(ids.length);
  for (const { key, op } of operations) {
    expect(op.operationId, key).toBeTruthy();
    expect(
      Object.keys(op.responses).some((s) => s.startsWith("2")),
      key,
    ).toBe(true);
  }
});

test("openapi.yaml：Go のルートと過不足がない", () => {
  const source = readFileSync(path.join(root, "backend/internal/handler/handler.go"), "utf8");
  const routes = [...source.matchAll(/mux\.HandleFunc\("([A-Z]+ [^"]+)"/g)].map((m) => m[1]);
  expect(routes.length).toBeGreaterThan(0);
  expect(operations.map((o) => o.key).sort()).toEqual(routes.sort());
});

test("openapi.yaml：$ref の先があり、パスの変数が定義されている", () => {
  const missing: string[] = [];
  JSON.stringify(spec, (key, value) => {
    if (key === "$ref" && resolve(value) === undefined) missing.push(value);
    return value;
  });
  expect(missing).toEqual([]);
  for (const { key, url, params } of operations) {
    const declared = params
      .map((p) => ("$ref" in p ? resolve(p.$ref as string) : p) as { name: string; in: string })
      .filter((p) => p.in === "path")
      .map((p) => p.name);
    expect(declared, key).toEqual([...url.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
  }
});
