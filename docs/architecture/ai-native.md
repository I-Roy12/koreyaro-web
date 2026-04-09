# AI-Native対応アーキテクチャ

## 問題設定
UI中心のアプリは、AIデバイスがユーザーの代わりに操作する時代に置き換えられやすい。
このため「画面そのもの」ではなく「実行ネットワークと取引ルール」を価値の中心に置く。

## コア方針
- UIを主役にしない
- どのクライアント(web/mobile/assistant/device)からでも同じ業務操作ができる
- 責任レベル、支払い、レビュー、証跡を一貫して保持する

## 実装方針
1. Agent APIを公開
- `GET /api/agent/capabilities`
- `POST /api/agent`
- Action契約で操作を統一
- APIキー/HMAC認証 + レート制限を適用
- 高責任案件(8-10)は確認トークン付き二段階実行

2. ドメインイベントを蓄積
- `domain_events` に業務イベントを保存
- 将来の監査/自動化/レコメンドに再利用

3. 責任と信頼のデータを標準化
- required_commitment_level
- application.commitment_level
- commitment_fulfillment_score
- advice履歴/レビュー

4. マルチチャネル展開
- Webは1クライアントに過ぎない設計
- iOS/Android/AIデバイスは同じAPIで利用

## この設計で残る価値
- 誰が何をどの責任で引き受けたかの履歴
- 有料助言と実行結果の接続
- 評価と証跡による信頼ネットワーク

## 次の拡張
- Agent API認証(署名付きトークン)
- 外部AI向けレート制限と課金
- ツール実行ポリシー(高責任案件は二重確認)
