# Security Baseline

## 実装済みコントロール
- Agent API認証
  - API Key (`Authorization: Bearer ...`) または HMAC
  - HMACは `x-agent-timestamp` + `x-agent-nonce` + `x-agent-signature`
- リプレイ攻撃対策
  - nonceのワンタイム消費 (`lib/agent/replay-protection.ts`)
- レート制限
  - 30 req/min/client (`lib/agent/rate-limit.ts`)
- CSRF対策（更新系API）
  - `Origin` / `Referer` を検証し、外部オリジンの更新リクエストを 403 で拒否
  - `CSRF_TRUSTED_ORIGINS` で許可オリジンを明示追加可能
- 高責任案件の二段階確認
  - `requiredCommitmentLevel >= 8` で確認トークン必須
- 入力制限
  - `Content-Type: application/json` 必須
  - ボディサイズ 64KB 制限
  - UUID形式、文字列長、コミットメント範囲を検証
- ログ保護
  - token/signature/secret などを保存前にマスキング
- HTTPセキュリティヘッダ
  - CSP, X-Frame-Options, HSTS(HTTPS時), COOP/CORP など
- DBアクセス制御
  - `db/rls.sql` で主要テーブルのRLSポリシー定義

## 運用で必須
- `AGENT_API_KEY` または `AGENT_API_SECRET` の設定
- 本番は `AGENT_CONFIRMATION_SECRET` を別管理
- Supabaseで `db/schema.sql` -> `db/rls.sql` の順で適用
- Service Role Keyはサーバー側のみで使用
- 複数ドメイン運用時は `CSRF_TRUSTED_ORIGINS` に許可オリジンを設定（カンマ区切り）

## 次の推奨強化
- nonce保管をRedis等の共有ストア化（現状はプロセス内メモリ）
- 監査ログのSIEM連携
- 依存パッケージの定期脆弱性スキャン
