# Pending Payment Env Checklist

後で本番相当の決済を有効化する時は、`.env.local` に以下を設定する:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `NEXT_PUBLIC_APP_URL`

反映手順:

1. `.env.local` を更新
2. 開発サーバーを再起動
   - `npm run dev`
   - モバイル確認時は `npm run dev:mobile`

注意:

- 秘密鍵はGitにコミットしない
- `NEXT_PUBLIC_APP_URL` は実際にアクセスするURLを設定する
