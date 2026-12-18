# Job Report trial and referral rollout

This branch is for review. No production settings are needed to run the local tests.

## Career Insights preview

1. Create a dedicated EOD-HUB project at https://platform.openai.com/ and enable API billing. Generate a server-side project key permitted to create Chat Completions. Never put the key in client code, a screenshot, or a chat.
2. In the Vercel eodhub project, open Settings → Environment Variables. Add OPENAI_API_KEY as sensitive, CAREER_INSIGHTS_ENABLED=true and CAREER_INSIGHTS_MODEL=gpt-4.1-mini. Leave JOB_SCREEN_ENABLED off unless screening is also intended. Leave CAREER_INSIGHTS_PUBLIC off and the include_insights trigger disabled. Redeploy the intended baseline after environment changes. Avoid pointing preview deployments at production data.
3. The existing worker runs every five minutes, processing at most five requests per invocation. In Admin → Jobs use Generate Career Insight. Inspect each preview for supported qualifications, gaps, and defensible resume examples. Edit and use Save and approve where needed. Some rows become completed automatically, so check all completed rows before enabling report inclusion.
4. Before public launch, test the email and private link with an isolated subscriber. After approval, enable the include_insights trigger on public.job_report_deliveries in a follow-up migration and set CAREER_INSIGHTS_PUBLIC=true in the intended environment. Redeploy. Only future deliveries pick up the new content. The public setting also changes the signup page and job badges.

## Trial and referral verification

Use the isolated test database, Stripe sandbox, and test recipient allowlist. Apply 20261218152125_report_trial_referrals.sql after the existing Job Report and manual-send migrations. Verify the dedicated Job Report price is USD 1.99 monthly, portal cancellation is available, webhook delivery works, and the restricted key can cancel subscriptions, read invoice payments and charges, and list and create customer balance transactions. Check Stripe's trial notification settings before rollout.

- Start a trial with a fresh address. Verify card collection, zero due today, a dated first-payment notice, welcome code, cancel link and private report links. Share only the public referral URL.
- Start a second trial through that URL. Check the code in Checkout subscription metadata. Cancel the first trial without paying. Check that the second subscription still has the original attribution.
- Test cancellation from both the email and Stripe's portal before day seven. Verify the webhook, no subsequent charge and no remaining pending reports. Emails already accepted by a provider cannot be recalled.
- Advance the second trial to the first paid invoice, then past its full monthly period. Confirm a single negative 199-cent balance transaction on the referrer's dedicated Job Report customer. Run the worker again and verify no duplicate. Check a fully credited renewal still delivers reports. An inactive referrer keeps the credit toward a future invoice and is never automatically reactivated.
- Repeat with a canceled, refunded and disputed referral. Check that no credit posts. Look for waiting or issuing records in job_report_referrals and check worker errors. Never manually duplicate an uncertain Stripe credit.
- Keep Career Insights and billing releases independent. Recheck the latest production branch before release.

Local test commands are in docs/career-insights.md. Also run node scripts/verify-job-report-db.cjs with PGLITE_MODULE pointing to an isolated PGlite install.
