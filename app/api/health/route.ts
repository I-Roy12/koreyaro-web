import { NextResponse } from "next/server";
import { getLaunchReadiness } from "@/lib/launch/readiness";
import { applyNoStore } from "@/lib/server/no-store";
import { createInternalErrorResponse } from "@/lib/server/api-error";
import { getRequestRateLimitMetrics } from "@/lib/server/request-rate-limit";

type HealthStatus = "ok" | "degraded";
type HealthDegradedReason = "launch_not_ready" | "rate_limit_spike";

function resolveRateLimitBlockedThreshold(): number {
  const parsed = Number.parseInt(process.env.HEALTH_RATE_LIMIT_BLOCKED_DEGRADED_THRESHOLD ?? "", 10);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return 20;
}

function resolveRateLimitNamespacesLimit(): number {
  const parsed = Number.parseInt(process.env.HEALTH_RATE_LIMIT_NAMESPACES_LIMIT ?? "", 10);
  if (!Number.isFinite(parsed)) return 20;
  return Math.max(1, Math.min(100, parsed));
}

function resolveHealthAssessment(mode: string, launchReady: boolean, recentBlocked: number): {
  status: HealthStatus;
  reasons: HealthDegradedReason[];
} {
  const threshold = resolveRateLimitBlockedThreshold();
  const reasons: HealthDegradedReason[] = [];

  if (mode === "production" && !launchReady) {
    reasons.push("launch_not_ready");
  }
  if (mode === "production" && recentBlocked >= threshold) {
    reasons.push("rate_limit_spike");
  }

  return {
    status: reasons.length > 0 ? "degraded" : "ok",
    reasons
  };
}

export async function GET(request: Request) {
  try {
    const launch = getLaunchReadiness();
    const rateLimitMetrics = getRequestRateLimitMetrics();
    const namespacesLimit = resolveRateLimitNamespacesLimit();
    const namespaces = rateLimitMetrics.namespaces.slice(0, namespacesLimit);
    const namespacesTruncated = rateLimitMetrics.namespaces.length > namespaces.length;
    const assessment = resolveHealthAssessment(launch.mode, launch.ready, rateLimitMetrics.recent.blockedTotal);
    return applyNoStore(
      NextResponse.json(
        {
          health: {
            status: assessment.status,
            reasons: assessment.reasons,
            mode: launch.mode,
            timestamp: new Date().toISOString(),
            launchReady: launch.ready,
            requiredRemaining: launch.requiredRemaining,
            rateLimit: {
              blockedDegradedThreshold: resolveRateLimitBlockedThreshold(),
              namespacesLimit,
              namespacesTruncated,
              totals: rateLimitMetrics.totals,
              recent: rateLimitMetrics.recent,
              namespaces
            }
          }
        },
        { status: 200 }
      )
    );
  } catch (error) {
    return applyNoStore(
      createInternalErrorResponse({
        route: "/api/health",
        request,
        error,
        message: "ヘルスチェックの取得に失敗しました。",
        code: "INTERNAL_ERROR"
      })
    );
  }
}
