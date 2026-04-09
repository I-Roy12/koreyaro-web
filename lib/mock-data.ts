import type { Lane, ProjectCardData } from "@/lib/types";
import { SEED_PROJECT_IDS } from "@/lib/projects/seed-project-ids";

export const seedProjects: ProjectCardData[] = [
  {
    id: SEED_PROJECT_IDS.p1,
    title: "地域マルシェを2週間で立ち上げる",
    summary: "出店者募集、運営導線、当日スタッフの実行計画を組みます。",
    category: "イベント",
    region: "東京都",
    budgetYen: 120000,
    deadline: "2026-03-21",
    requiredCommitmentLevel: 8,
    status: "open",
    allowsAdvice: true,
    cover: "linear-gradient(135deg, #f46036, #f0a202)"
  },
  {
    id: SEED_PROJECT_IDS.p2,
    title: "プロダクトLPの改善とCVR検証",
    summary: "ファーストビュー改善、導線改善、ABテスト仮説まで。",
    category: "マーケ",
    region: "大阪府",
    budgetYen: 60000,
    deadline: "2026-03-15",
    requiredCommitmentLevel: 6,
    status: "open",
    allowsAdvice: true,
    cover: "linear-gradient(135deg, #1b998b, #2d3047)"
  },
  {
    id: SEED_PROJECT_IDS.p3,
    title: "ノーコードで予約管理ミニアプリ制作",
    summary: "個人店向けの予約管理を短期で実装したい案件です。",
    category: "開発",
    region: "福岡県",
    budgetYen: 90000,
    deadline: "2026-03-26",
    requiredCommitmentLevel: 7,
    status: "in_progress",
    allowsAdvice: false,
    cover: "linear-gradient(135deg, #2d3047, #419d78)"
  },
  {
    id: SEED_PROJECT_IDS.p4,
    title: "地方移住体験ツアー企画",
    summary: "3自治体を連携して、募集から当日運営まで設計します。",
    category: "企画",
    region: "北海道",
    budgetYen: 180000,
    deadline: "2026-04-02",
    requiredCommitmentLevel: 9,
    status: "open",
    allowsAdvice: true,
    cover: "linear-gradient(135deg, #ff7f50, #1b998b)"
  }
];

export const lanes: Lane[] = [
  { key: "for-you", title: "あなた向け", projects: [seedProjects[0], seedProjects[1], seedProjects[2]] },
  { key: "new", title: "新着", projects: [seedProjects[3], seedProjects[1], seedProjects[0]] },
  { key: "high-commitment", title: "高責任プロジェクト", projects: [seedProjects[0], seedProjects[3]] },
  { key: "quick-join", title: "すぐ参加できる", projects: [seedProjects[1], seedProjects[2]] }
];
