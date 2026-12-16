import { latestImports } from "../../../lib/server/jobImportHealth";
import { matchesJobReviewSearch } from "../../../lib/jobReviewSearch";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { scoreJobReview, jobReviewPage, type JobReviewFilter } from "../../../lib/jobReviewPriority";
import { loadJobReviewPreferences } from "../../../lib/server/jobReviewPreferences";

const JOB_ADMIN_COLUMNS =
  "id, created_at, title, company_name, location, category, description, og_description, apply_url, pay_min, pay_max, clearance, is_approved, applications_under_review, source_type, reliefweb_job_id, relevance_score, import_metadata, filter_overrides, gold_highlight, gold_tags, gold_revision, gold_updated_at";
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

function parseBoundedInt(value: string | null, fallback: number, min: number, max: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("Authorization") ?? req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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

  const pendingOnly = req.nextUrl.searchParams.get("pendingOnly") === "true";
  const offset = parseBoundedInt(req.nextUrl.searchParams.get("offset"), 0, 0, 100_000);
  const limit = parseBoundedInt(req.nextUrl.searchParams.get("limit"), DEFAULT_LIMIT, 1, MAX_LIMIT);

  const adminClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const search=(req.nextUrl.searchParams.get("q")??"").trim();
  if(search.length>200)return NextResponse.json({error:"Search must be 200 characters or fewer."},{status:400});
  const priority = req.nextUrl.searchParams.get("priority") ?? (search ? "all" : null);
  if (priority !== null) {
    if (!["high", "possible", "low", "all", "gold", "filtered"].includes(priority)) return NextResponse.json({ error: "Invalid priority filter" }, { status: 400 });
    const screening = process.env.JOB_SCREEN_ENABLED === "true";
    const rows = [];
    for (let start = 0; ; start += 500) {
      let query = adminClient.from("jobs").select(screening ? JOB_ADMIN_COLUMNS + ",job_intake_reviews(verdict,reason)" : JOB_ADMIN_COLUMNS).neq("is_rejected", true).order("id").range(start, start + 499);
      if (pendingOnly) query = query.neq("is_approved", true);
      const { data, error } = await query;
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      rows.push(...((data ?? []) as unknown as Array<{id:string;title:string;is_approved:boolean;job_intake_reviews?:{verdict:string;reason:string}}>));
      if ((data ?? []).length < 500) break;
    }
    try {
      const preferences = await loadJobReviewPreferences(adminClient);
      const matching = rows.filter(row=>matchesJobReviewSearch(row,search));
      const hidden = new Set(matching.filter(row => screening && !row.is_approved &&
        row.job_intake_reviews?.verdict === "unrelated" && scoreJobReview(row, preferences).band !== "high"));
      const filtered = priority === "filtered";
      const page = jobReviewPage(matching.filter(row=>!hidden.has(row)), filtered ? "all" : priority as JobReviewFilter, offset, limit, preferences);
      if (filtered) {
        const subset = jobReviewPage([...hidden], "all", offset, limit, preferences);
        page.jobs = subset.jobs;
        page.totalCount = subset.totalCount;
      }
      const imports = req.nextUrl.searchParams.get("health") === "1" ? await latestImports(adminClient) : undefined;
      return NextResponse.json({...page, filteredCount:hidden.size, imports});
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Preferences unavailable" }, { status: 503 });
    }
  }

  let reliefWebCountQuery = adminClient
    .from("jobs")
    .select("id", { count: "exact", head: true })
    .neq("is_rejected", true)
    .eq("source_type", "reliefweb");
  let nonReliefCountQuery = adminClient
    .from("jobs")
    .select("id", { count: "exact", head: true })
    .neq("is_rejected", true)
    .or("source_type.is.null,source_type.neq.reliefweb");

  if (pendingOnly) {
    reliefWebCountQuery = reliefWebCountQuery.neq("is_approved", true);
    nonReliefCountQuery = nonReliefCountQuery.neq("is_approved", true);
  }

  const [reliefWebCountRes, nonReliefCountRes] = await Promise.all([
    reliefWebCountQuery,
    nonReliefCountQuery,
  ]);

  if (reliefWebCountRes.error) {
    return NextResponse.json({ error: reliefWebCountRes.error.message }, { status: 500 });
  }
  if (nonReliefCountRes.error) {
    return NextResponse.json({ error: nonReliefCountRes.error.message }, { status: 500 });
  }

  const reliefWebCount = reliefWebCountRes.count ?? 0;
  const nonReliefCount = nonReliefCountRes.count ?? 0;
  const totalCount = reliefWebCount + nonReliefCount;

  const jobs = [];

  if (offset < reliefWebCount && jobs.length < limit) {
    const reliefFrom = offset;
    const reliefTo = Math.min(reliefWebCount - 1, offset + limit - 1);
    let reliefWebQuery = adminClient
      .from("jobs")
      .select(JOB_ADMIN_COLUMNS)
      .neq("is_rejected", true)
      .eq("source_type", "reliefweb")
      .order("relevance_score", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(reliefFrom, reliefTo);
    if (pendingOnly) {
      reliefWebQuery = reliefWebQuery.neq("is_approved", true);
    }
    const { data, error } = await reliefWebQuery;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    jobs.push(...(data ?? []));
  }

  if (jobs.length < limit && offset + jobs.length < totalCount) {
    const nonReliefOffset = Math.max(0, offset - reliefWebCount);
    const nonReliefLimit = limit - jobs.length;
    let nonReliefQuery = adminClient
      .from("jobs")
      .select(JOB_ADMIN_COLUMNS)
      .neq("is_rejected", true)
      .or("source_type.is.null,source_type.neq.reliefweb")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(nonReliefOffset, nonReliefOffset + nonReliefLimit - 1);
    if (pendingOnly) {
      nonReliefQuery = nonReliefQuery.neq("is_approved", true);
    }
    const { data, error } = await nonReliefQuery;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    jobs.push(...(data ?? []));
  }

  return NextResponse.json({ jobs, totalCount });
}
