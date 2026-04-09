# API仕様 (バックエンド)

## Projects

### GET /api/projects
- 説明: 募集一覧を取得する
- query:
  - `region` (optional, string): 都道府県で絞り込み
- 挙動:
  - `region` 未指定: 全件返却
  - `region=all`: 全件返却（クライアント互換）
  - `region` 指定: `project.region` が完全一致する募集のみ返却
  - `region` に都道府県以外の値を指定した場合: `400 VALIDATION_ERROR`
- response `200`:
```json
{
  "items": [
    {
      "id": "uuid",
      "title": "string",
      "summary": "string",
      "category": "string",
      "budgetYen": 120000,
      "deadline": "2026-03-21",
      "requiredCommitmentLevel": 8,
      "status": "open",
      "allowsAdvice": true,
      "cover": "linear-gradient(...)",
      "region": "東京都"
    }
  ]
}
```

### POST /api/projects
- 説明: 募集を作成する
- body:
  - `title` (required, string)
  - `summary` (required, string)
  - `requiredCommitmentLevel` (required, number 1..10)
  - `category` (optional, string)
  - `budgetYen` (optional, number)
  - `deadline` (optional, string)
  - `region` (optional, string): 都道府県。未指定時は `"未設定"` で保存
- バリデーション:
  - `region` を指定する場合は都道府県のみ受理（それ以外は `400 VALIDATION_ERROR`）
- response `201`:
```json
{
  "project": {
    "id": "uuid",
    "title": "string",
    "summary": "string",
    "category": "string",
    "budgetYen": 120000,
    "deadline": "2026-03-21",
    "requiredCommitmentLevel": 8,
    "status": "open",
    "allowsAdvice": true,
    "cover": "linear-gradient(...)",
    "region": "東京都"
  }
}
```

### GET /api/projects/:id
- 説明: 募集詳細を取得する
- response `200`: `project` に `region` を含む
