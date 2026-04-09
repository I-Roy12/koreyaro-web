export type LaunchEnvTemplatePreset = "production" | "development";

export function buildLaunchEnvTemplate(preset: LaunchEnvTemplatePreset = "production"): string {
  if (preset === "development") {
    return [
      "# --- Launch Required (Development preset) ---",
      "SESSION_SECRET=dev-session-secret-change-me",
      "NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY=replace-with-anon-key",
      "SUPABASE_SERVICE_ROLE_KEY=replace-with-service-role-key",
      "NEXT_PUBLIC_APP_URL=http://192.168.0.21:3000",
      "STRIPE_SECRET_KEY=sk_test_xxx",
      "STRIPE_WEBHOOK_SECRET=whsec_test_xxx",
      "SUPPORT_EMAIL=support@example.local",
      "BUSINESS_NAME=コレやろ運営",
      "BUSINESS_OPERATOR_NAME=運営責任者名",
      "BUSINESS_ADDRESS=東京都〇〇区...",
      "",
      "# --- Optional / Recommended ---",
      "APP_BASE_URL=http://192.168.0.21:3000",
      "# STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES=card,paypay",
      "# NEXT_PUBLIC_TERMS_URL=/legal/terms",
      "# NEXT_PUBLIC_PRIVACY_URL=/legal/privacy",
      ""
    ].join("\n");
  }

  return [
    "# --- Launch Required (Production preset) ---",
    "SESSION_SECRET=replace-with-long-random-secret",
    "NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY=replace-with-anon-key",
    "SUPABASE_SERVICE_ROLE_KEY=replace-with-service-role-key",
    "NEXT_PUBLIC_APP_URL=https://your-domain.example",
    "STRIPE_SECRET_KEY=sk_live_xxx",
    "STRIPE_WEBHOOK_SECRET=whsec_xxx",
    "SUPPORT_EMAIL=support@your-domain.example",
    "BUSINESS_NAME=Your Business Name",
    "BUSINESS_OPERATOR_NAME=Your Operator Name",
    "BUSINESS_ADDRESS=Your Business Address",
    "",
    "# --- Optional / Recommended ---",
    "# APP_BASE_URL=https://your-domain.example",
    "# STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES=card,paypay",
    "# NEXT_PUBLIC_TERMS_URL=/legal/terms",
    "# NEXT_PUBLIC_PRIVACY_URL=/legal/privacy",
    ""
  ].join("\n");
}
