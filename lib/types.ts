export type ProjectStatus = "open" | "in_progress" | "completed";

export type ProjectCardData = {
  id: string;
  title: string;
  summary: string;
  category: string;
  region: string;
  budgetYen: number;
  deadline: string;
  requiredCommitmentLevel: number;
  status: ProjectStatus;
  allowsAdvice: boolean;
  cover: string;
};

export type Lane = {
  key: string;
  title: string;
  projects: ProjectCardData[];
};
