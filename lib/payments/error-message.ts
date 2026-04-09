export type CheckoutErrorCode =
  | "PAYMENT_NOT_CONFIGURED"
  | "STRIPE_ERROR"
  | "DB_ERROR"
  | "CHECKOUT_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | string;

export function pickApiErrorMessage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

export function resolveCheckoutErrorMessage(input: {
  code: CheckoutErrorCode | undefined;
  message: string | null;
  fallback: string;
}): string {
  if (input.code === "PAYMENT_NOT_CONFIGURED") {
    const details = input.message ? ` 詳細: ${input.message}` : "";
    return `決済設定が未完了です。『決済設定チェックを見る』から設定を確認してください。${details}`;
  }

  if (input.code === "STRIPE_ERROR") {
    return "決済サービス側でエラーが発生しました。時間をおいて再試行してください。";
  }

  if (input.code === "DB_ERROR") {
    return "決済準備の内部処理に失敗しました。時間をおいて再試行してください。";
  }

  if (input.code === "CHECKOUT_ERROR") {
    return "支払い準備中にエラーが発生しました。時間をおいて再試行してください。";
  }

  if (input.code === "UNAUTHORIZED") {
    return "ログインが必要です。ログインしてから再試行してください。";
  }

  if (input.code === "FORBIDDEN") {
    return "この相談の支払いを開始する権限がありません。";
  }

  if (input.code === "NOT_FOUND") {
    return "相談セッションが見つかりません。画面を再読み込みしてください。";
  }

  return input.message ?? input.fallback;
}
