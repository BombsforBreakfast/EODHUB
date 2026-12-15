import { requestInsight } from "@/app/lib/server/careerInsights";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isReliefWebJobSuppressed } from "@/app/lib/reliefweb/publicVisibility";

type ReliefWebImportMeta = {
  suppressed?: boolean;
  relevance_confidence?: "high" | "possible" | "low";
} | null;

function toReliefWebImportMeta(value: unknown): ReliefWebImportMeta {
  if (!value || typeof value !== "object") return null;
  const metadata = value as { suppressed?: unknown; relevance_confidence?: unknown };
  const confidence = metadata.relevance_confidence;

  return {
    suppressed: metadata.suppressed === true,
    relevance_confidence:
      confidence === "high" || confidence === "possible" || confidence === "low"
        ? confidence
        : undefined,
  };
}

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("Authorization") ?? req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const token = authHeader.slice(7);
  const userClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );

  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: adminProfile } = await userClient
    .from("profiles")
    .select("is_admin")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!adminProfile?.is_admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const adminClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: jobRow, error: jobErr } = await adminClient
    .from("jobs")
    .select("id, source_type, import_metadata")
    .eq("id", id)
    .maybeSingle();

  if (jobErr) return NextResponse.json({ error: jobErr.message }, { status: 500 });
  if (!jobRow) return NextResponse.json({ error: "Job not found" }, { status: 404 });

  if (
    isReliefWebJobSuppressed(
      jobRow.source_type,
      toReliefWebImportMeta(jobRow.import_metadata)
    )
  ) {
    return NextResponse.json(
      { error: "This ReliefWeb listing is suppressed (low relevance). Delete it or re-import after tuning." },
      { status: 409 }
    );
  }

  const { data: approvedId, error } = await adminClient.rpc("record_job_review_decision", { target_job_id: id, review_decision: "approved" });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!approvedId) return NextResponse.json({ error: "Job was removed. Refresh the queue." }, { status: 409 });

  if (req.nextUrl.searchParams.get("insight") === "1") {
    try { await requestInsight(adminClient, approvedId); }
    catch { return NextResponse.json({ ok: true, insightFailed: true }); }
  }
  return NextResponse.json({ ok: true });
}
