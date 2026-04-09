import type { ProjectCardData } from "@/lib/types";

export const PREFECTURES = [
  "北海道",
  "青森県",
  "岩手県",
  "宮城県",
  "秋田県",
  "山形県",
  "福島県",
  "茨城県",
  "栃木県",
  "群馬県",
  "埼玉県",
  "千葉県",
  "東京都",
  "神奈川県",
  "新潟県",
  "富山県",
  "石川県",
  "福井県",
  "山梨県",
  "長野県",
  "岐阜県",
  "静岡県",
  "愛知県",
  "三重県",
  "滋賀県",
  "京都府",
  "大阪府",
  "兵庫県",
  "奈良県",
  "和歌山県",
  "鳥取県",
  "島根県",
  "岡山県",
  "広島県",
  "山口県",
  "徳島県",
  "香川県",
  "愛媛県",
  "高知県",
  "福岡県",
  "佐賀県",
  "長崎県",
  "熊本県",
  "大分県",
  "宮崎県",
  "鹿児島県",
  "沖縄県"
] as const;

export const REGION_ALL = "all";
export const REGION_UNSET = "未設定";

export type Prefecture = (typeof PREFECTURES)[number];
export type RegionFilter = Prefecture | typeof REGION_ALL;

const PREFECTURE_SET = new Set<string>(PREFECTURES);

export function normalizeRegionInput(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function isSupportedRegion(value: string): boolean {
  return PREFECTURE_SET.has(value);
}

export function normalizeRegionQuery(value: string | null): RegionFilter {
  const normalized = normalizeRegionInput(value);
  if (!normalized) return REGION_ALL;
  return isSupportedRegion(normalized) ? (normalized as Prefecture) : REGION_ALL;
}

export function toProjectRegion(project: Pick<ProjectCardData, "region">): string {
  const normalized = normalizeRegionInput(project.region);
  if (!normalized) return REGION_UNSET;
  return isSupportedRegion(normalized) ? normalized : REGION_UNSET;
}

export function matchesRegion(project: Pick<ProjectCardData, "region">, region: RegionFilter): boolean {
  if (region === REGION_ALL) return true;
  return toProjectRegion(project) === region;
}
