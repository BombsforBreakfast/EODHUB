# Job Report trial and referral rollout

This branch is for review. No production settings are needed to run the local tests.

## Release scope

Keep Career Insights settings and its approval workflow unchanged during billing rollout.
Only approved insights belong in a delivery. Test signup and cancellation independently
from insight generation. Do not enable job screening.

Codes belong to Job Report subscribers only. Verify the same six-character code appears
in welcome and daily emails, including during a free trial. Check a direct referral link
and manual entry with mixed case, spaces or a dash. Verify an abandoned checkout has no
code. The displayed format is K7M-4TX and the stored format is K7M4TX.

## Trial and referral verification

Use the isolated test database, Stripe sandbox, and test recipient allowlist. Apply 20261218152125_report_trial_referrals.sql after the existing Job Report and manual-send migrations. Verify the dedicated Job Report price is USD 1.99 monthly, portal cancellation is available, webhook delivery works, and the restricted key can cancel subscriptions, read invoice payments and charges, and list and create customer balance transactions. Check Stripe's trial notification settings before rollout.

- Start a trial with a fresh address. Verify card collection, zero due today, a dated first-payment notice, welcome code, cancel link and private report links. Share only the public referral URL.
- Start a second trial through that URL. Check the code in Checkout subscription metadata. Cancel the first trial without paying. Check that the second subscription still has the original attribution.
- Test cancellation from both the email and Stripe's portal before day seven. Verify the webhook, no subsequent charge and no remaining pending reports. Emails already accepted by a provider cannot be recalled.
- Advance the second trial to the first paid invoice, then past its full monthly period. Confirm a single negative 199-cent balance transaction on the referrer's dedicated Job Report customer. Run the worker again and verify no duplicate. Check a fully credited renewal still delivers reports. An inactive referrer keeps the credit toward a future invoice and is never automatically reactivated.
- Repeat with a canceled, refunded and disputed referral. Check that no credit posts. Look for waiting or issuing records in job_report_referrals and check worker errors. Never manually duplicate an uncertain Stripe credit.
- Keep Career Insights and billing releases independent. Recheck the latest production branch before release.

Local test commands are in docs/career-insights.md. Also run node scripts/verify-job-report-db.cjs with PGLITE_MODULE pointing to an isolated PGlite install.
