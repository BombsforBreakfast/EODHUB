import type { NextRequest } from "next/server";
import { reportContext, reportGuard, reportJson, reportTestAllowed } from "@/app/lib/server/jobReport";

// Only disclose the next action for the authenticated member's own verified email.
export async function GET(request: NextRequest) {
  const denied = reportGuard(request, false);
  if (denied) return denied;
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reportJson({ action: null }, 401);
  if (process.env.JOB_REPORT_MODE !== "live" || process.env.JOB_REPORT_ENABLED !== "true") {
    return reportJson({ action: null });
  }

  try {
    const { db } = reportContext();
    const {
      data: { user },
      error,
    } = await db.auth.getUser(token);
    if (error || !user?.email_confirmed_at || !user.email) return reportJson({ action: null }, 401);
    const email = user.email.trim().toLowerCase();
    if (!reportTestAllowed(email, true)) return reportJson({ action: null });

    const result = await db
      .from("job_report_subscribers")
      .select("status, paid_until")
      .eq("livemode", true)
      .eq("email", email)
      .maybeSingle();
    if (result.error) return reportJson({ action: null }, 503);
    const subscriber = result.data;
    const managing =
      subscriber &&
      (["active", "past_due", "trialing", "unpaid"].includes(subscriber.status) ||
        Date.parse(subscriber.paid_until ?? "") > Date.now());
    return reportJson({ action: managing ? "manage" : "subscribe" });
  } catch {
    return reportJson({ action: null }, 503);
  }
}
