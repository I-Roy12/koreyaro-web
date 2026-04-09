# 本番決済有効化チェックリスト

対象フロー:
- `POST /api/advice/sessions/[id]/checkout`
- `POST /api/stripe/webhook`

このチェックリストは、現行コード（Stripe Checkout + Webhook）に合わせた本番有効化手順です。

## 1. 必須環境変数

以下は本番で必須:

- [ ] `STRIPE_SECRET_KEY`
  - Checkout作成APIで使用。
- [ ] `STRIPE_WEBHOOK_SECRET`
  - `/api/stripe/webhook` の署名検証で使用。
- [ ] `NEXT_PUBLIC_APP_URL`
  - Checkoutの `success_url` / `cancel_url` 生成で使用。

補足:
- `STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES` は任意（未設定時は `card` のみ）。
- `paypay` を使う場合は `STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES=card,paypay` を設定。
- Apple Pay は `card` のウォレットとして Stripe 側設定で表示される（APIで `apple_pay` を直接指定しない）。

## 2. 有効化手順

1. 本番環境に上記3つの必須環境変数を設定。
2. 必要に応じて `STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES` を設定。
3. デプロイ反映後、以下の検証を実施。

## 3. 検証手順

### 3-1. Checkout作成確認

1. ログイン済みユーザーで相談セッションを作成。
2. `/api/advice/sessions/[id]/checkout` を実行。
3. レスポンス確認:
   - `checkoutUrl` が返る
   - `provider` が `stripe`
   - `paymentMethodTypes` に `card` が含まれる
   - (`paypay` 設定時) `paymentMethodTypes` に `paypay` が含まれる

### 3-2. Webhook受信確認

1. Stripe Dashboard の Webhook endpoint を `https://<your-domain>/api/stripe/webhook` に設定。
2. イベント `checkout.session.completed` または `checkout.session.async_payment_succeeded` を受信させる。
3. endpoint レスポンスが `200` であることを確認（`received: true`）。

### 3-3. payment_status更新確認

1. 決済成功後、`advice_payments.payment_status` が `paid` へ更新されることを確認。
2. あわせて `advice_sessions.status` が `active` に遷移することを確認。

## 4. 失敗時の切り分け

### A. URL不一致（`NEXT_PUBLIC_APP_URL`）

症状:
- Checkout遷移先のURLが意図しないドメイン/プロトコルになる
- 成功/キャンセル遷移が壊れる

確認:
- `NEXT_PUBLIC_APP_URL` が本番公開URLと一致しているか（`https://...`）
- 末尾スラッシュやプロトコル違いがないか

対応:
- 正しい `NEXT_PUBLIC_APP_URL` に修正して再デプロイ。

### B. 秘密鍵未設定（`STRIPE_SECRET_KEY`）

症状:
- Checkout作成APIが `503 PAYMENT_NOT_CONFIGURED` を返す
- または `500 CHECKOUT_ERROR` / `502 STRIPE_ERROR`

確認:
- 実行環境に `STRIPE_SECRET_KEY` が設定されているか
- Stripeキーがテスト用/本番用で取り違えていないか

対応:
- 正しい本番 `STRIPE_SECRET_KEY` を設定して再デプロイ。

### C. Webhook secret不一致（`STRIPE_WEBHOOK_SECRET`）

症状:
- `/api/stripe/webhook` が `400 INVALID_SIGNATURE` または `500 WEBHOOK_ERROR`
- 決済後も `advice_payments.payment_status` が `paid` にならない

確認:
- Stripe Dashboard の対象 endpoint の Signing secret と、環境変数 `STRIPE_WEBHOOK_SECRET` が一致しているか
- 別環境（staging/prod）の secret を混在させていないか

対応:
- 正しい Signing secret に更新して再デプロイ。
- 再送可能なイベントを Stripe 側から再送して更新を確認。
