# Career Insights and intake screening

## Rollout

Apply supabase/migrations/20261215114303_career_insights.sql after the Job Report migrations. It creates service-only, RLS-enabled career_insights and job_intake_reviews tables keyed by jobs.id. Triggers invalidate work after material listing changes and copy ready content into private delivery payloads. No billing, pricing, entitlement or approval policy changes. No new runtime dependencies.

Deploy the app and vercel.json together. Keep secrets server-side. Reuse NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY and CRON_SECRET. Existing Job Report, Stripe and Resend settings still apply.

| Environment variable | Purpose |
| --- | --- |
| OPENAI_API_KEY | Server key for both workflows |
| CAREER_INSIGHTS_ENABLED | Set to true to drain requested insights |
| CAREER_INSIGHTS_MODEL | Structured Chat Completions model, default gpt-4.1-mini |
| JOB_SCREEN_ENABLED | Set to true to screen pending imports and separate unrelated matches |
| JOB_SCREEN_MODEL | Screening model, default gpt-4.1-mini |

All flags default off. The migration disables only the new include_insights trigger. Until QA approval, leave it disabled and leave CAREER_INSIGHTS_PUBLIC unset. After approval enable that trigger on public.job_report_deliveries in a follow-up migration and set CAREER_INSIGHTS_PUBLIC=true for the availability endpoint and subscription page. Redeploy after environment changes. Turning off intake screening restores the unfiltered queue. Turning off insight generation pauses work while retaining requests and completed content. Remove an insight to stop serving it in future reports. Already queued emails retain their snapshots.

## Operations

The authenticated /api/cron/career-insights worker runs every five minutes at minutes 2, 7 and so on. Both workflows use the stored announcement, never subscriber records. Job descriptions are untrusted inputs. Review sampled results for accuracy and inappropriate instructions before broad rollout.

* Intake scans up to ten unscreened pending imports per run, including the existing backlog. The original importer deduplication and exclusions still apply. One short model call per eligible job, capped at 128 output tokens. Gold, strong direct signals, flagged excerpts (including Adzuna), missing titles and descriptions outside 250 to 64,000 characters stay visible without a call. No external pages are fetched. Uncertain, interrupted, or failed checks stay visible. Only unrelated results move to Filtered out. Priority scores of 90 or above remain visible. Review the reason and approve or reject there as usual. No automated rejection or deletion. A source change can trigger a fresh check.
* Career Insights handles five requests per run. Select Generate Career Insight before individual or bulk approval. Clear Pending only to manage approved listings. A missing row means not requested. Review the preview or error, edit structured JSON and save to approve, remove, or explicitly regenerate. Regeneration can replace edits. A revision check prevents stale writes. Requests use unique job IDs and do not repeat for report sends. Input is limited to 64,000 serialized characters and output to 1,600 tokens. One retry on HTTP 429. Other failures require manual intervention to avoid billing twice. Processing older than three minutes becomes failed. Check worker HTTP errors and the status counts below. Model and prompt versions are stored. Update app/lib/server/eodCompetencies.ts and bump the prompt version when changing guidance.
* Reports include only validated completed content available when each delivery is queued. Pending items do not delay an initial, daily or manual send. Public cards query only matching IDs. Before launch test a staging subscriber, a mixed bulk approval, a manual edit and an uncertain intake result. Confirm private content is absent from signed-out requests.

~~~sql
select status, count(*), sum(attempts) from public.career_insights group by status;
select verdict, count(*) from public.job_intake_reviews group by verdict;
~~~

## Local tests (PowerShell)

~~~powershell
$env:NODE_PATH=(Resolve-Path node_modules/next/dist/compiled).Path
node --conditions=react-server --import tsx --test scripts/verify-career-insights.test.ts scripts/verify-job-report-billing.test.ts
node --import tsx --test scripts/verify-job-report.test.ts scripts/verify-job-priority-api.test.ts scripts/verify-admin-job-pages.test.ts scripts/verify-job-review*.test.ts scripts/verify-job-import*.test.ts scripts/verify-usajobs-intake.test.ts scripts/verify-adzuna-intake.test.ts
~~~

## Mobile email

Enhanced clients can expand a native disclosure. Other clients get a private link scoped to one delivery and one job. The view checks the paid entitlement and the saved delivery. Treat the URL like the email itself and do not forward it. Large reports fall back to links as the inline size budget is consumed. The synthetic QA preview link expires December 23, 2026 UTC and never reads subscription data.
