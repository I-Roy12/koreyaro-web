export type AdviceType = "ai" | "human";

export type AdviceStatus = "awaiting_payment" | "active" | "answered" | "closed";

export type AdviceSenderRole = "requester" | "advisor";

export type AdviceSessionDraft = {
  type: AdviceType;
  projectId?: string;
  advisorId?: string;
  title: string;
  promptContext: string;
  commitmentLevelSnapshot?: number;
  priceYen?: number;
};

export type AdviceMessage = {
  id: string;
  role: AdviceSenderRole;
  body: string;
  createdAt: string;
};

export type AdviceReview = {
  id: string;
  rating: number;
  usefulnessScore: number;
  commitmentAlignmentScore: number;
  comment: string;
  createdAt: string;
};

export type AdviceSession = {
  id: string;
  requesterId?: string;
  type: AdviceType;
  status: AdviceStatus;
  title: string;
  promptContext: string;
  priceYen: number;
  projectId?: string;
  advisorId?: string;
  commitmentLevelSnapshot?: number;
  checkoutStatus?: "created" | "paid";
  messages: AdviceMessage[];
  review?: AdviceReview;
  createdAt: string;
  updatedAt: string;
};
