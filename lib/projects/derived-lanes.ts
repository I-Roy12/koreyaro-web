import { Lane, ProjectCardData } from "@/lib/types";

function parseDeadlineValue(deadline: string): number {
  const time = Date.parse(deadline);
  return Number.isFinite(time) ? time : Number.MAX_SAFE_INTEGER;
}

export function buildProjectLanes(projects: ProjectCardData[]): Lane[] {
  const items = [...projects];
  const open = items.filter((project) => project.status === "open");

  const newest = [...items].reverse();
  const highCommitment = open.filter((project) => project.requiredCommitmentLevel >= 8);

  const quickJoin = [...open]
    .sort((a, b) => parseDeadlineValue(a.deadline) - parseDeadlineValue(b.deadline))
    .slice(0, 6);

  const forYou = [...open]
    .sort((a, b) => b.requiredCommitmentLevel - a.requiredCommitmentLevel)
    .slice(0, 6);

  return [
    { key: "for-you", title: "あなた向け", projects: forYou.length > 0 ? forYou : newest.slice(0, 6) },
    { key: "new", title: "新着", projects: newest.slice(0, 6) },
    { key: "high-commitment", title: "高責任プロジェクト", projects: highCommitment.slice(0, 6) },
    { key: "quick-join", title: "すぐ参加できる", projects: quickJoin }
  ];
}
