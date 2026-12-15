import { screenIntake } from "@/app/lib/server/screenIntake";
import { createClient } from "@supabase/supabase-js";
import { drainInsights } from "@/app/lib/server/careerInsights";
export const maxDuration = 60;
export async function GET(req: Request) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 401 });
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
  const [selected, screened] = await Promise.all([drainInsights(db), screenIntake(db)]);
  return Response.json({ selected, screened });
}
