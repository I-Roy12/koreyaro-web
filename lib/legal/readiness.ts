import { getPublicBusinessInfo } from "@/lib/legal/public-business-info";

export type LegalReadiness = {
  termsUrl: string;
  privacyUrl: string;
  termsUrlValid: boolean;
  privacyUrlValid: boolean;
  supportEmail: string | null;
  supportEmailValid: boolean;
  businessName: string | null;
  businessNameValid: boolean;
  operatorName: string | null;
  operatorNameValid: boolean;
  address: string | null;
  addressValid: boolean;
  termsUrlIssue: string | null;
  privacyUrlIssue: string | null;
};

function validatePolicyUrl(value: string, mode: string): { valid: boolean; issue: string | null } {
  if (value.startsWith("/")) {
    return { valid: true, issue: null };
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, issue: "UNSUPPORTED_PROTOCOL" };
    }
    if (mode === "production" && parsed.protocol !== "https:") {
      return { valid: false, issue: "HTTPS_REQUIRED_IN_PRODUCTION" };
    }
    return { valid: true, issue: null };
  } catch {
    return { valid: false, issue: "MALFORMED_URL" };
  }
}

function validateSupportEmail(value: string | null): boolean {
  if (!value) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function getLegalReadiness(mode: string = process.env.NODE_ENV ?? "development"): LegalReadiness {
  const termsUrl = process.env.NEXT_PUBLIC_TERMS_URL?.trim() || "/legal/terms";
  const privacyUrl = process.env.NEXT_PUBLIC_PRIVACY_URL?.trim() || "/legal/privacy";
  const businessInfo = getPublicBusinessInfo();

  const termsValidation = validatePolicyUrl(termsUrl, mode);
  const privacyValidation = validatePolicyUrl(privacyUrl, mode);

  return {
    termsUrl,
    privacyUrl,
    termsUrlValid: termsValidation.valid,
    privacyUrlValid: privacyValidation.valid,
    supportEmail: businessInfo.supportEmail,
    supportEmailValid: validateSupportEmail(businessInfo.supportEmail),
    businessName: businessInfo.businessName,
    businessNameValid: Boolean(businessInfo.businessName),
    operatorName: businessInfo.operatorName,
    operatorNameValid: Boolean(businessInfo.operatorName),
    address: businessInfo.address,
    addressValid: Boolean(businessInfo.address),
    termsUrlIssue: termsValidation.issue,
    privacyUrlIssue: privacyValidation.issue
  };
}
