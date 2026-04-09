export type ManualLaunchChecklistItem = {
  label: string;
  description: string;
};

export type ManualLaunchChecklistSection = {
  id: string;
  label: string;
  tone: "required" | "recommended" | "later";
  description: string;
  items: ManualLaunchChecklistItem[];
};

export const MANUAL_LAUNCH_CHECKLIST: ManualLaunchChecklistSection[] = [
  {
    id: "required",
    label: "必須",
    tone: "required",
    description: "公開前にここは通しておきたい項目です。止まる可能性があるものを優先しています。",
    items: [
      {
        label: "主要導線の実機確認",
        description: "ホーム → 募集作成 → 参加申込み → 実行ルーム → マイページをスマホで一通り触って崩れや行き止まりがないか確認します。"
      },
      {
        label: "保存の通し確認",
        description: "タスク、メッセージ、参加可能時間が保存され、再読み込み後も残ることを確認します。"
      },
      {
        label: "法務ページの最終見直し",
        description: "利用規約、プライバシーポリシー、特商法表示の未確定項目を確認し、公開して問題ない文面に整えます。"
      },
      {
        label: "決済の表示確認",
        description: "相談購入導線で、購入手続き・利用可能な支払手段・失敗時の案内が分かりやすいかを確認します。"
      },
      {
        label: "サポート窓口の確定",
        description: "SUPPORT_EMAIL や公開する窓口情報を実値でそろえます。"
      }
    ]
  },
  {
    id: "recommended",
    label: "あると良い",
    tone: "recommended",
    description: "公開品質を上げる項目です。最初のベータ公開なら後ろに回しても大丈夫です。",
    items: [
      {
        label: "実行ルームの説明補強",
        description: "保存状態やおすすめ時間の意味が初見でも伝わるよう、短い補助文やガイドを追加します。"
      },
      {
        label: "未登録メンバーへの導線調整",
        description: "参加可能時間が未登録の人に、入力してもらう案内をもう少し分かりやすくします。"
      },
      {
        label: "エラー・一時保存メッセージの最終調整",
        description: "赤すぎる表現や不安を煽る表現を減らし、何が起きたか分かる言い回しに整えます。"
      },
      {
        label: "ダミーデータの整理",
        description: "デモ表示が必要な画面と、本番で空表示にすべき画面を分けて整えます。"
      }
    ]
  },
  {
    id: "later",
    label: "後回し",
    tone: "later",
    description: "初回公開を止めない範囲で、後から追加していける項目です。",
    items: [
      {
        label: "おすすめ時間から行動導線",
        description: "おすすめ時間から打ち合わせ候補やタスク作成へ直接つなぐ機能です。"
      },
      {
        label: "外部カレンダー連携",
        description: "Google Calendar などとの同期は、実行ルームの運用が固まってからでも十分です。"
      },
      {
        label: "高度な通知・リマインド",
        description: "参加可能時間の重なりや更新通知を自動で出す機能は、初回公開後でも進められます。"
      }
    ]
  }
];

