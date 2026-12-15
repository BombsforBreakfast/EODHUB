import type { NextRequest } from "next/server";
import { z } from "zod";
import { authenticateAdminApiRequest } from "@/app/lib/server/adminApiAuth";
import { requestInsight } from "@/app/lib/server/careerInsights";
import { guidance } from "@/app/lib/careerInsight";

const action = z.object({
  id: z.uuid(),
  action: z.enum(["request", "regenerate", "remove", "save"]),
  revision: z.uuid().optional(),
  content: guidance.optional(),
});
export async function POST(req: NextRequest) {
  const auth = await authenticateAdminApiRequest(req);
  if (!auth.ok)
    return Response.json({ error: auth.error }, { status: auth.status });
  const db = auth.admin;
  const body = await req.json().catch(() => null);
  const ids = z.array(z.uuid()).max(100).safeParse(body?.ids);
  if (ids.success) {
    const { data, error } = await db
      .from("career_insights")
      .select("*")
      .in("job_id", ids.data);
    return Response.json(
      { rows: data, enabled: process.env.CAREER_INSIGHTS_ENABLED === "true" },
      { status: error ? 503 : 200 },
    );
  }
  const parsed = action.safeParse(body);
  if (!parsed.success)
    return Response.json(
      {
        error:
          parsed.error.issues[0].path.join(".") +
          " " +
          parsed.error.issues[0].message,
      },
      { status: 400 },
    );
  const { id, revision, action: op, content } = parsed.data;
  const { data: job } = await db
    .from("jobs")
    .select("id")
    .eq("id", id)
    .eq("is_approved", true)
    .eq("is_rejected", false)
    .maybeSingle();
  if (!job)
    return Response.json({ error: "Approved job required" }, { status: 409 });
  if (op === "request") {
    await requestInsight(db, id);
    return Response.json({ ok: true });
  }
  if (!revision || (op === "save" && !content))
    return new Response(null, { status: 400 });
  const table = db.from("career_insights");
  const query =
    op === "remove"
      ? table.delete()
      : table
          .update(
            op === "save"
              ? {
                  content,
                  status: "completed",
                  error: null,
                  edited_at: new Date().toISOString(),
                  revision: crypto.randomUUID(),
                }
              : {
                  status: "pending",
                  revision: crypto.randomUUID(),
                  attempts: 0,
                  error: null,
                  requested_at: new Date().toISOString(),
                },
          )
          .not("status", "in", "(pending,processing)");
  const { data, error } = await query
    .eq("job_id", id)
    .eq("revision", revision)
    .select("job_id")
    .maybeSingle();
  if (error || !data)
    return Response.json(
      { error: "Could not update. Refresh and check the latest version." },
      { status: 409 },
    );
  return Response.json({ ok: true });
}
