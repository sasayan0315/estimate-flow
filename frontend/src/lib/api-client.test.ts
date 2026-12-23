import { expect, test } from "@playwright/test";
import { ApiError, toApiError } from "@/lib/api-client";

test("失敗の種類から、利用者が次に取れる行動を決める", () => {
  const recovery = (status: number, code: string) => new ApiError(status, code, "").recovery;
  expect(recovery(409, "version_conflict")).toBe("reload");
  expect(recovery(409, "invalid_state")).toBe("reload");
  expect(recovery(404, "not_found")).toBe("reload");
  expect(recovery(0, "network")).toBe("retry");
  expect(recovery(500, "internal")).toBe("retry");
  expect(recovery(422, "validation_failed")).toBe("fix");
  expect(recovery(409, "in_use")).toBe("fix");
  expect(recovery(409, "limit_reached")).toBe("fix"); // 同じ409でも、読み込み直しでは直らない
});

test("想定外の例外も、画面に出せる文言を持つ", () => {
  expect(toApiError(new TypeError("x is undefined"))).toMatchObject({ code: "unexpected", recovery: "fix" });
});
