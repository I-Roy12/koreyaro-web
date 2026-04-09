# 実行ルーム用 参加可能時間カレンダー 実装仕様

最終更新: 2026-04-03

## 前提

実行ルームは現在、以下の構成で動いている。

- タスク
- メッセージ

ここに第三の要素として、`参加可能時間` を追加する。

最初の実装では、**個人の予定詳細は扱わない**。
扱うのは「この時間なら参加できる」という枠だけにする。

## 目的

1. 誰がいつ動けるかを実行ルーム内で即確認できる
2. タスク分担や打ち合わせ時間を決めやすくする
3. 外部カレンダー連携なしで、軽く始められるようにする

## 画面追加方針

`ProjectRoomClient` に、既存のタスク・メッセージと並ぶ第三セクションを追加する。

初期実装では、完全なタブUIではなく、以下の順がよい。

1. プロジェクトタイトル
2. 参加可能時間
3. タスク
4. メッセージ

理由:

- 実行判断に必要な情報なので、タスクより前の方が役に立つ
- タブ実装を急がず、まず機能を出せる

## UI構成

### 1. サマリーカード

表示項目:

- `今週登録済みメンバー数`
- `未登録メンバー数`
- `一番重なっている時間`

例:

- 今週登録済み: 3人
- 未登録: 2人
- 一番重なっている時間: 水 20:00-22:00

### 2. 自分の登録フォーム

見出し:

- `今週の参加可能時間を登録`

入力行:

- 曜日
- 開始時刻
- 終了時刻

操作:

- `追加`
- `保存`
- `削除`

ルール:

- 1日複数枠可
- 終了は開始より後であること
- 同一ユーザー内で完全重複は防ぐ

### 3. 週カレンダー

横軸:

- 月
- 火
- 水
- 木
- 金
- 土
- 日

縦軸:

- 6:00〜24:00

粒度:

- 1時間単位

表示:

- 空き枠があるマスに色をつける
- 重なり人数で濃さを変える
- タップ/クリックで参加可能メンバー名を表示

### 4. 下部リスト

表示項目:

- `この時間に参加できるメンバー`
- `未登録メンバー`
- `自分の登録済み枠`

## データモデル

### テーブル名

`project_availability_slots`

### カラム案

- `id uuid primary key`
- `project_id uuid not null references projects(id) on delete cascade`
- `user_id uuid not null references users(id) on delete cascade`
- `day_of_week smallint not null`
- `start_hour smallint not null`
- `end_hour smallint not null`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`

### 制約

- `day_of_week between 1 and 7`
- `start_hour between 6 and 23`
- `end_hour between 7 and 24`
- `end_hour > start_hour`

### 推奨ユニーク制約

最初は複雑な排他制御はしない。

ただし最低限、同一の完全重複を防ぐため:

- `unique(project_id, user_id, day_of_week, start_hour, end_hour)`

## 型定義案

### ProjectRoomAvailabilitySlot

```ts
type ProjectRoomAvailabilitySlot = {
  id: string;
  projectId: string;
  userId: string;
  userName: string;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startHour: number;
  endHour: number;
  createdAt: string;
  updatedAt: string;
};
```

### ProjectRoom 拡張案

```ts
type ProjectRoom = {
  projectId: string;
  title: string;
  tasks: ProjectRoomTask[];
  messages: ProjectRoomMessage[];
  availabilitySlots: ProjectRoomAvailabilitySlot[];
  updatedAt: string;
};
```

## API設計

### 1. 一覧取得

`GET /api/projects/[id]/availability`

返すもの:

- 実行ルームの参加可能時間一覧

### 2. 追加

`POST /api/projects/[id]/availability`

入力:

```json
{
  "dayOfWeek": 3,
  "startHour": 20,
  "endHour": 22
}
```

### 3. 削除

`DELETE /api/projects/[id]/availability/[slotId]`

### 4. 更新

MVPでは必須ではない。

実装を軽くするため、最初は:

- 編集 = 削除して再追加

でも良い。

## 権限制御

### 読み取り

以下の人のみ可:

- プロジェクトオーナー
- 参加メンバー

### 書き込み

以下の人のみ可:

- 自分自身の枠だけ登録・削除可

## 実装方針

### ステップ1

DB:

- `project_availability_slots` テーブル追加
- RLS追加

### ステップ2

サーバー:

- `mock-room-store.ts` に availability 読み書きを追加
- `ProjectRoom` 型を拡張
- ルーム取得時に availability を含める

### ステップ3

API:

- 一覧取得
- 追加
- 削除

### ステップ4

UI:

- `ProjectRoomClient` に参加可能時間セクション追加
- 自分の枠登録フォーム追加
- 週カレンダー表示追加

## 最初の表示ルール

### 重なり判定

1つの時間マスに含まれる参加可能人数を数える。

例:

- 0人: 背景なし
- 1人: 薄い色
- 2人: 中間色
- 3人以上: 濃い色

### 表示テキスト

- `参加可能時間`
- `今週の参加可能枠`
- `この時間に参加できるメンバー`
- `まだ登録がありません`
- `自分の参加可能時間を追加`

## 先送りにするもの

以下はMVPでは見送る。

1. 30分単位
2. 月カレンダー
3. 通知
4. 自動提案
5. 外部カレンダー同期
6. 予定のタイトルや内容の表示

## 判断

今回の最初の実装としては、以下を採用する。

1. 実行ルーム内に直接表示する
2. `参加可能時間` という名称にする
3. 1時間単位
4. 1日複数枠あり
5. 編集は「削除して再追加」で始める
6. 空き時間のみ共有する
