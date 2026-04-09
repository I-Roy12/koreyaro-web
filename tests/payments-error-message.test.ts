import assert from "node:assert/strict";
import test from "node:test";
import { pickApiErrorMessage, resolveCheckoutErrorMessage } from "../lib/payments/error-message";

test("pickApiErrorMessage trims string and returns null for invalid values", () => {
  assert.equal(pickApiErrorMessage("  エラーです  "), "エラーです");
  assert.equal(pickApiErrorMessage("   "), null);
  assert.equal(pickApiErrorMessage(123), null);
});

test("resolveCheckoutErrorMessage returns mapped message for payment configuration error", () => {
  const message = resolveCheckoutErrorMessage({
    code: "PAYMENT_NOT_CONFIGURED",
    message: "未設定: STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET",
    fallback: "fallback"
  });
  assert.equal(
    message,
    "決済設定が未完了です。『決済設定チェックを見る』から設定を確認してください。 詳細: 未設定: STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET"
  );
});

test("resolveCheckoutErrorMessage returns mapped message for stripe/db/checkout errors", () => {
  assert.equal(
    resolveCheckoutErrorMessage({ code: "STRIPE_ERROR", message: "raw", fallback: "fallback" }),
    "決済サービス側でエラーが発生しました。時間をおいて再試行してください。"
  );
  assert.equal(
    resolveCheckoutErrorMessage({ code: "DB_ERROR", message: "raw", fallback: "fallback" }),
    "決済準備の内部処理に失敗しました。時間をおいて再試行してください。"
  );
  assert.equal(
    resolveCheckoutErrorMessage({ code: "CHECKOUT_ERROR", message: "raw", fallback: "fallback" }),
    "支払い準備中にエラーが発生しました。時間をおいて再試行してください。"
  );
});

test("resolveCheckoutErrorMessage returns mapped message for auth/ownership/not-found errors", () => {
  assert.equal(
    resolveCheckoutErrorMessage({ code: "UNAUTHORIZED", message: "raw", fallback: "fallback" }),
    "ログインが必要です。ログインしてから再試行してください。"
  );
  assert.equal(
    resolveCheckoutErrorMessage({ code: "FORBIDDEN", message: "raw", fallback: "fallback" }),
    "この相談の支払いを開始する権限がありません。"
  );
  assert.equal(
    resolveCheckoutErrorMessage({ code: "NOT_FOUND", message: "raw", fallback: "fallback" }),
    "相談セッションが見つかりません。画面を再読み込みしてください。"
  );
});

test("resolveCheckoutErrorMessage falls back to API message then fallback", () => {
  assert.equal(
    resolveCheckoutErrorMessage({ code: "SOME_UNKNOWN_CODE", message: "API message", fallback: "fallback" }),
    "API message"
  );
  assert.equal(
    resolveCheckoutErrorMessage({ code: "SOME_UNKNOWN_CODE", message: null, fallback: "fallback" }),
    "fallback"
  );
});
