# コレやろ！ Web MVP Scaffold

このディレクトリには、MVP実装の初期雛形を作成しています。

## 含まれているもの
- Next.js (App Router, TypeScript)
- Tailwind CSS
- ホーム画面 (YouTube風カードグリッド)
- 募集作成画面 (責任レベル 1-10)
- 募集詳細画面 (応募時責任レベル + ミスマッチ警告)
- 相談開始画面 (`/advice/new`)
- 相談セッション画面 (`/advice/[id]`)
- プロジェクト実行ルーム (`/projects/[id]/room`)
- 応募管理画面 (`/projects/[id]/applications`)
- 募集作成の確認フロー（`投稿内容を確認` -> `この内容で投稿する`）
- ログイン/新規登録画面 (`/login`) とマイページ (`/me`)
- セーフティセンター (`/safety`) 通報/ブロック管理
- APIスタブ (`/api/projects`, `/api/projects/:id/applications`)
- 相談APIスタブ (`/api/advice/sessions/*`)
- 相談セッションAPI連動（メッセージ送信、終了、レビュー、タスク化）
- ルームAPI連動（タスク作成/更新、メッセージ送信）
- 応募API連動（応募送信、承認、見送り）
- 認証API (`/api/auth/signup`, `/api/auth/login`, `/api/auth/logout`, `/api/me`)
- モデレーションAPI (`/api/moderation/reports`, `/api/moderation/blocks`, `/api/moderation/queue`)
- Supabaseクライアント雛形

## デモアカウント
```text
email: demo@koreyaro.app
password: demo1234
```

## セットアップ
1. 依存インストール
```bash
npm install
```

2. `.env.local` を作成
```bash
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
AGENT_API_KEY=your_agent_api_key
# or AGENT_API_SECRET=your_agent_hmac_secret
# optional: AGENT_CONFIRMATION_SECRET=your_confirmation_secret
```
`.env.example` も同梱しています。

3. 開発サーバー起動
```bash
npm run dev
```

スマホ実機で同一Wi-Fiから確認する場合:
```bash
npm run dev:mobile
```
起動ログに出る `Network` のURLをスマホブラウザで開いてください。

詰まったときの復旧コマンド（`.next` の破損/欠損時）:
```bash
npm run dev:reset
```
スマホ確認で復旧したい場合:
```bash
npm run dev:mobile:reset
```

4. DB作成
- `db/schema.sql` をSupabase SQL Editorで実行

## 次にやること
- APIをSupabase実接続へ置換
- 認証導線の実装
- Advice(課金)フローへStripe連携

## AIデバイス時代への対応
このプロダクトはUI依存ではなく、`Agent API` を中心にした実行基盤へ拡張済みです。

- `GET /api/agent/capabilities`: AIクライアント向け能力定義
- `POST /api/agent`: 画面を介さず業務アクションを実行

これにより、将来ユーザーがAIデバイス経由で操作しても、
責任レベル・助言課金・実行証跡を同じドメインルールで維持できます。

### Agent API運用ルール
- 認証:
  - `Authorization: Bearer <AGENT_API_KEY>` もしくは HMAC署名
  - HMAC時は `x-agent-timestamp`, `x-agent-nonce`, `x-agent-signature` が必須
  - HMAC署名対象: `${timestamp}.${nonce}.${rawBody}`
- 制限:
  - 1クライアント30req/分 (超過時429)
  - request bodyは64KBまで
- 高責任案件:
  - `project.create` で責任レベル8以上は `CONFIRMATION_REQUIRED` を返す
  - 明示確認トークン付きで再送した場合のみ受理
- 永続化:
  - 実行ログは `agent_command_logs` と `domain_events` へ保存
  - 保存失敗時は `agent_persistence_failures` へ記録

### Agentクライアントサンプル
```bash
node scripts/agent-client-example.mjs
```
詳細は [docs/integration/agent-client.md](./docs/integration/agent-client.md) を参照。

### Securityスモークテスト
```bash
./scripts/security-smoke.sh
```

## Security
- セキュリティ基準と運用要件: [docs/security.md](./docs/security.md)
- Supabase RLSポリシー: `db/rls.sql`

## 運用ドキュメント
- 決済設定手順（Stripe / Apple Pay / PayPay）: [docs/payments-setup.md](./docs/payments-setup.md)
