# Payments Setup (Stripe / Apple Pay / PayPay)

このドキュメントは「コレやろ！」の相談課金フロー (`/api/advice/sessions/[id]/checkout` + `/api/stripe/webhook`) を
新メンバーでも有効化できるようにするための運用手順です。

## 1. クレカ対応の現状

- 本実装の決済プロバイダは Stripe Checkout。
- クレジットカード (`card`) は常時有効（サーバー側で常に `card` を含める実装）。
- `STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES` が未設定でもカード決済は動作する。
- Apple Pay は `payment_method_types` に `apple_pay` を直接指定する方式ではなく、`card` のウォレットとして Stripe 側設定により表示される。
- PayPay は `payment_method_types=paypay` を有効にした場合のみ Checkout に表示される。

## 2. Apple Pay 有効化手順

前提: Stripe アカウントで Apple Pay 利用が可能な状態であること。

1. Stripe ダッシュボードで Apple Pay を有効化
- Stripe Dashboard > Payment methods > Wallets > Apple Pay で有効化する。

2. 本番ドメインを Stripe に登録
- Stripe Dashboard > Settings > Payment methods > Apple Pay > Add new domain。
- 公開ドメイン（例: `app.example.com`）を登録する。

3. ドメイン検証ファイルを配置
- Stripe が提示する `apple-developer-merchantid-domain-association` を取得。
- このプロジェクトでは `public/.well-known/apple-developer-merchantid-domain-association` に配置してデプロイする。

4. 配置確認
- 以下コマンドで 200 が返ることを確認:
```bash
curl -i https://<your-domain>/.well-known/apple-developer-merchantid-domain-association
```
- 失敗時は CDN/リバースプロキシで `/.well-known/` が遮断されていないか確認する。

5. 表示確認
- iPhone の Safari で Checkout を開き、Apple Pay ボタンが表示されることを確認する。
- Apple Pay は端末条件・ブラウザ条件を満たさないと表示されないため、対応端末で確認する。

## 3. PayPay 有効化手順

前提: Stripe アカウント側で PayPay が有効化済みであること。

1. Stripe 側で PayPay を有効化
- Stripe Dashboard > Payment methods で PayPay を有効にする。

2. アプリ環境変数を設定
- `STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES=card,paypay`
- `card` は実装上自動的に追加されるが、運用上は明示推奨。

3. サーバー再起動
```bash
npm run dev
```

4. APIレスポンス確認
- Checkout 作成 API のレスポンス `paymentMethodTypes` に `paypay` が含まれることを確認する。

## 4. 必須環境変数一覧

決済機能を動かすために最低限必要な環境変数:

- `STRIPE_SECRET_KEY`
  - Stripe API 呼び出し（Checkout セッション作成）に使用。
- `STRIPE_WEBHOOK_SECRET`
  - `/api/stripe/webhook` の署名検証に使用。
- `NEXT_PUBLIC_APP_URL` または `APP_BASE_URL`
  - Checkout の `success_url` / `cancel_url` 生成に使用。

推奨/任意:

- `STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES`
  - 例: `card,paypay`
  - 未設定時は `card` のみ。

## 5. 動作確認手順（ローカル / 本番）

### ローカル

1. 環境変数設定
```bash
cp .env.example .env.local
```
- `.env.local` に `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_APP_URL` を設定。
- `NEXT_PUBLIC_APP_URL=http://localhost:3000` を推奨。

2. Webhook転送の開始（Stripe CLI を使う場合）
```bash
stripe listen --forward-to http://localhost:3000/api/stripe/webhook
```
- 表示された webhook secret を `STRIPE_WEBHOOK_SECRET` に設定。

3. アプリ起動
```bash
npm run dev
```

4. 画面操作で確認
- ログイン
- `/advice/new` から相談セッションを作成
- Checkout 開始

5. 確認ポイント
- Checkout 作成成功時、APIレスポンスに `checkoutUrl` が返る。
- `paymentMethodTypes` が設定値どおり（例: `card,paypay`）。
- 支払い成功後、Webhook が 200 を返し、`advice_sessions.status` が `active` に更新される。

### 本番

1. 本番環境変数を設定
- `STRIPE_SECRET_KEY`（本番キー）
- `STRIPE_WEBHOOK_SECRET`（本番Webhookエンドポイントの署名シークレット）
- `NEXT_PUBLIC_APP_URL`（本番URL）
- 必要なら `STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES=card,paypay`

2. Stripe Webhook エンドポイント設定
- エンドポイント: `https://<your-domain>/api/stripe/webhook`
- 対象イベント:
  - `checkout.session.completed`
  - `checkout.session.async_payment_succeeded`

3. Apple Pay 検証
- `/.well-known/apple-developer-merchantid-domain-association` が本番ドメインで配信されること。
- iPhone Safari で Apple Pay 表示を確認。

4. PayPay 検証
- Checkout 画面で PayPay 選択肢が表示されること。

5. 監視ポイント
- `/api/stripe/webhook` の 4xx/5xx を監視。
- `advice_payments.payment_status` が `paid` に更新されること。

## 補足

- Apple Pay はローカル `localhost` では通常検証できない。検証は公開HTTPSドメインで行う。
- Webhook未設定のままだと、決済完了後に `advice_sessions.status` が `active` へ遷移しない。
