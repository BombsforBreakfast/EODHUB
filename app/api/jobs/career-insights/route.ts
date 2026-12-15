import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
export async function GET(req: Request) {
  if (process.env.CAREER_INSIGHTS_PUBLIC !== "true") return Response.json([]);
  const ids = z
    .array(z.uuid())
    .max(24)
    .safeParse(new URL(req.url).searchParams.getAll("id"));
  if (!ids.success || !ids.data.length) return Response.json([]);
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
  const { data } = await db
    .from("career_insights")
    .select("job_id,jobs!inner(id)")
    .eq("status", "completed")
    .eq("jobs.is_approved", true)
    .eq("jobs.is_rejected", false)
    .in("job_id", ids.data);
  return Response.json(data?.map((row) => row.job_id) ?? []);
}
