import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NextResponse } from "next/server";

const feeds = ["usajobs", "adzuna", "reliefweb", "linkedin"] as const;
type Feed = typeof feeds[number];

export async function monitorImport(source: Feed, run: () => Promise<NextResponse>) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const id = crypto.randomUUID();
  // A timed-out function leaves a running record. Monitoring failures must
  // never prevent manual intake or turn a failed import into a success.
  async function record(values?: Record<string, unknown>) {
    try {
      const result = values
        ? await db.from("job_import_runs").update(values).eq("id", id)
        : await db.from("job_import_runs").insert({ id, source });
      if (result.error) throw result.error;
    } catch {
      console.error("Import monitoring unavailable", { source, id });
    }
  }
  await record();
  try {
    const response = await run();
    const body = await response.clone().json();
    const { imported = 0, refreshed = 0, skipped = 0 } = body;
    const errors = body.errors?.length || (!response.ok || body.skippedRun ? 1 : 0);
    const status = !response.ok || body.skippedRun ? "failed" : errors ? "partial" : imported || refreshed ? "ok" : "empty";
    const stage = body.stage ?? (body.skippedRun ? "configuration" : errors ? "import" : null);
    const summary = { source, status, imported, refreshed, skipped, errors, stage };
    if (status === "ok") console.info("Job intake", summary);
    else console.warn("Job intake needs attention", summary);
    await record({ ...summary, finished_at: new Date().toISOString() });
    return response;
  } catch (error) {
    await record({ status: "failed", stage: "exception", errors: 1, finished_at: new Date().toISOString() });
    throw error;
  }
}

export async function latestImports(db: SupabaseClient) {
  return Promise.all(feeds.map(async source => {
    const { data, error } = await db.from("job_import_runs")
      .select("started_at,finished_at,status,stage,imported,refreshed,skipped,errors")
      .eq("source", source).order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (error) return { source, status: "unavailable" };
    if (!data) return { source, status: "no runs recorded" };
    const age = Date.now() - Date.parse(data.started_at);
    const stale = data.status === "running" ? age > 20 * 60000 : age > (source === "linkedin" ? 96 : 26) * 3600000;
    return { source, ...data, status: stale ? "overdue" : data.status };
  }));
}
