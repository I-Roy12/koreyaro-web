# Agent Client Integration Example

`/scripts/agent-client-example.mjs` は、外部AIデバイスやアシスタント側から
`/api/agent` を実行する最小サンプルです。

## 使い方

1. サーバー起動
```bash
npm run dev
```

2. 環境変数設定
```bash
export AGENT_ENDPOINT=http://localhost:3000/api/agent
export AGENT_API_KEY=your_agent_api_key
# or
export AGENT_API_SECRET=your_hmac_secret
```

3. 実行
```bash
node scripts/agent-client-example.mjs
```

## 何を確認できるか
- 認証ヘッダが正しく通る
- HMAC時の `x-agent-nonce` が付与される
- `project.create` で責任レベル8以上の場合、
  1回目は `CONFIRMATION_REQUIRED` が返る
- 確認トークン付き再送で受理される
