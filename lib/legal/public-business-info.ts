function normalizeMaybe(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

export type PublicBusinessInfo = {
  businessName: string | null;
  operatorName: string | null;
  address: string | null;
  supportEmail: string | null;
};

export function getPublicBusinessInfo(): PublicBusinessInfo {
  return {
    businessName: normalizeMaybe(process.env.BUSINESS_NAME),
    operatorName: normalizeMaybe(process.env.BUSINESS_OPERATOR_NAME),
    address: normalizeMaybe(process.env.BUSINESS_ADDRESS),
    supportEmail: normalizeMaybe(process.env.SUPPORT_EMAIL)
  };
}
