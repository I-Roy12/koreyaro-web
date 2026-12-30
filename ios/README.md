# コレやろ！ iOS — 読み取り専用 PoC

既存 Web 版を変更せず、SwiftUI から共通の募集 API を利用する最初のネイティブアプリです。
iOS 17 以上を暫定対象とし、外部 Swift パッケージや追加ツールは不要です。

## 今回できること

- 募集一覧、検索、47都道府県フィルタ、募集状況のフィルタ
- 募集詳細（責任レベル1〜10、地域、カテゴリ、予算・締切、説明）
- 読み込み中、空の検索結果、通信失敗、再試行、手動更新
- 初期状態は明示的なサンプルデータ。検証用API設定時のみ実際のGETを送信

ログイン・新規登録・書き込み・応募・実行ルーム・相談・決済は未実装です。
本番データ、Supabase、認証、Stripe、Agent APIには変更や書き込みをしていません。

## Macで開く

1. GitHubからこの専用ブランチを取得する（mainにマージ不要）。
2. Macのターミナルで、リポジトリ内から実行:

    git fetch origin
    git switch feature/ios-native-mvp
    open ios/Koreyaro.xcodeproj

3. Xcodeのスキームを **Koreyaro**、任意のiOS 17以上のiPhone Simulatorにして Run (⌘R)。
4. Product > Test (⌘U) でモデルとAPIクライアントのテストを実行。
5. 実機の場合は iPhone を接続し、Signing & Capabilities で自分の Team を設定。
   Bundle ID は開発用の暫定値 (app.iroy.koreyaro.dev) なので、必要なら自分の一意なIDに変更。
   iPhoneの開発者モードや端末信頼が求められた場合はXcodeの指示に従う。

Xcodeで最初にビルド・署名を確認するまでは、iPhoneにインストールできる状態とは見なさない。
正式なアプリアイコン、リリース用署名、App Store用情報は後続フェーズ。

## 接続先設定

デフォルトは完全にローカルのサンプルモードです。
HTTPSでアクセスできる**検証専用のバックエンド**が準備できたら、Xcodeで
Koreyaro / Info.plist の KoreyaroAPIBaseURL にそのURLを入れ、再ビルドしてください。

例: https://staging.example.com（説明用の例。実在のサーバーではありません）

- 値を空にする → サンプルモード。
- 有効なHTTPSのオリジンを指定する → API接続モード（ホスト名を画面に表示）。
- 不正な設定 → エラー表示。サンプルへの自動フォールバックなし。
- リダイレクトを追跡しない。直接利用できるHTTPSオリジンを使用する。
- API接続に失敗しても、サンプルで成功したかのように表示しない。
- APIへの送信は既存GET /api/projects と GET /api/projects/{id} のみ。
- iOS側にService Role、Stripe、Agent API、OpenAI等の秘密鍵を含めない。

Web側にはスキーマの差異、永続化、アクセス制御の課題が残るため、
検証環境のデータが本当に永続保存されているかは別途サーバー側で確認してください。

## テスト

ProjectAPITests は、ネットワークスタブを使うため実際のAPI接続・アカウント作成・課金は行いません。

- 既存 JSON スキーマの復号と想定外の状態値
- 地域と検索・募集状況の絞り込み
- HTTPS設定・入力検証
- GETのURL・クエリ・認証ヘッダー不使用
- 詳細レスポンス復号、HTTPエラー、壊れたJSON
- サンプルデータと実APIを混同しないこと

コマンドラインから試す場合:

    xcodebuild -list -project ios/Koreyaro.xcodeproj
    xcrun simctl list devices available
    xcodebuild -project ios/Koreyaro.xcodeproj -scheme Koreyaro -destination 'platform=iOS Simulator,name=<利用可能な機種名>' test

## リポジトリの構成

- Koreyaro.xcodeproj: Xcodeプロジェクト/共有スキーム
- Koreyaro/App: アプリの起点
- Koreyaro/Core: GETクライアント・サンプルAPI・環境設定
- Koreyaro/Models: WebのProjectCardDataに対応するデータモデル
- Koreyaro/Features/Projects: 募集一覧・詳細・カード画面
- KoreyaroTests: XCTest
- scripts/verify_project.py: Xcodeがない環境で実行可能な静的構成検証

## 次の段階（公開と書き込み前）

1. Mac上でビルド・Simulator・単体テスト。
2. Webのベースライン（npm ci / typecheck / test:security / build）を別途実行。
3. 永続認証、メンバー権限、DBエラー時の保存保証、通報・ブロックの永続化をステージングで整備。
4. 同期とWeb回帰テストを確認してから、募集作成・応募・実行ルームへ拡張。
5. 必要な安全機能・アカウント削除・審査条件を揃え、TestFlightへ。

## 静的検証（Macがない場合）

    python3 ios/scripts/verify_project.py

プロジェクト/テストターゲットの参照、共有スキーム、Info.plist、既定値、GET限定、47県、テストメソッド数を検証します。SwiftのコンパイルやXCTest実行の代替ではありません。

## 検証範囲

開発時点のCloud環境にはSwiftコンパイラ、iOS SDK、Xcodeがないため、Xcodeでのビルド・テストは未実施です。
既存Webリポジトリの直接クローンもTLS証明書検証エラーで失敗しているため、
既存npmテスト・型チェック・ビルドも未実施です。安全な検証を省略せず、Macまたは適切なCodex環境で実施してください。
