# LinkedIn job import (local machine)

LinkedIn has no public Jobs API. EOD-HUB uses a **local Playwright script** on your computer that searches with your logged-in session and POSTs results to `/api/import-linkedin`. Jobs land in the admin queue (`is_approved = false`) like USAJobs/Adzuna.

**Legal note:** LinkedIn restricts automated access. Run low-frequency, on your own machine, with your own account. Re-auth when sessions expire.

## Prerequisites

- Node.js 20+ and this repo cloned
- Playwright Chromium: `npx playwright install chromium`
- `.env.local` with `CRON_SECRET` (same as other crons)
- Optional: `LINKEDIN_IMPORT_API_BASE=https://eod-hub.com` (defaults to production)

Apply migration `supabase/migrations/20260714120000_jobs_linkedin_import.sql` before first import.

## One-time LinkedIn login

```bash
npx tsx scripts/linkedin-jobs-import.ts --login
```

Log in in the browser window, press Enter in the terminal. Session saves to `~/.eod-hub/linkedin-auth.json`.

## Manual runs

```bash
# Inspect the schedule without network access
npx tsx scripts/linkedin-jobs-import.ts --plan

# Scrape only (still consumes the three-day interval)
npx tsx scripts/linkedin-jobs-import.ts --dry-run --force

# Full import (bypasses only the morning window)
npx tsx scripts/linkedin-jobs-import.ts --force

# Normal guarded run (4:30–8 AM local, at most every third day)
npx tsx scripts/linkedin-jobs-import.ts
```

**Do not re-run with `--force` the same day if LinkedIn shows a rate / plugin warning.** Cool down at least a few days.

## Run-on-wake (recommended)

The script only runs when **local time is 4:30 AM – before 8:00 AM** and **at most once every third calendar day** (`LINKEDIN_MIN_DAYS_BETWEEN_RUNS = 3`). It reserves the next eligible date before accessing LinkedIn, including failed attempts.

### Windows (Task Scheduler)

From the repo root in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/register-linkedin-import-task.ps1
```

This creates:

- **EOD-HUB LinkedIn Import Daily** — triggers at **5:30, 6:15, and 7:00 AM** (script still runs at most every third day)
- **Restart on failure** — up to 3 retries, 10 minutes apart
- **Wake + run on battery** — enabled; wrapper also holds a sleep lock while scraping
- **Startup shortcut** — backup if you log in during 4:30–8 AM

Guards inside the script prevent daytime or too-frequent runs.

**Hands-off checklist:** stay signed in overnight (lock screen is fine), leave the laptop plugged in when possible, and re-auth with `npm run linkedin:login` if scrapes start failing.

Logs: `%USERPROFILE%\.eod-hub\linkedin-import.log`

```powershell
npm run linkedin:install-task
npm run linkedin:uninstall-task
```

### macOS (launchd)

Install the launchd agent:

1. Copy `scripts/linkedin-jobs-import.launchd.plist.example` to `~/Library/LaunchAgents/com.eodhub.linkedin-jobs-import.plist`
2. Edit paths (`/Users/YOU/...`)
3. `launchctl load ~/Library/LaunchAgents/com.eodhub.linkedin-jobs-import.plist`

`RunAtLoad` triggers on login/wake; guards inside the script prevent daytime runs.

## Searches

Configured in [`app/lib/linkedin/intakeConfig.ts`](../app/lib/linkedin/intakeConfig.ts). Each category runs as its own LinkedIn keyword search (acronym + expanded forms where applicable):

| Category | Search terms | Locations |
|----------|--------------|-----------|
| EOD / UXO / C-IED / UAS / C-UAS / CWMD / safety | Lean US core set (see intakeConfig) | United States |
| HMA | demining, mine action, humanitarian mine action, UXO clearance | US, UK, Australia, Ukraine |
| EOD / UXO (lean intl) | EOD, UXO, Explosive Ordnance Disposal | Same intl list (non-US) |

Each run checks the nationwide EOD search plus three rotating terms. The importer opens at most two detail pages per search, eight total. Searches pause 60–90 seconds, detail requests 30–45 seconds. The first recovery rotation uses the configured recoverySince date in ~/.eod-hub/linkedin-last-run.json. Later rotations cover 40 days to overlap the full cycle. Only verified open jobs with descriptions are sent for manual review. The dashboard receives a final run summary even when no jobs are submitted. Offline summaries are retried by the next scheduler trigger.

## API

`POST /api/import-linkedin` using a Bearer token and this body

```json
{
  "jobs": [
    {
      "linkedinJobId": "1234567890",
      "title": "EOD Technician",
      "companyName": "Example Co",
      "location": "Virginia",
      "description": "Snippet text",
      "applyUrl": "https://www.linkedin.com/jobs/view/1234567890/",
      "searchQuery": "EOD",
      "relevanceScore": 75
    }
  ]
}
```

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| Outside import window or within cooldown | Check --plan for the next eligible date. |
| Session expired | Re-run --login |
| Unreadable results | Check app/lib/linkedin/searchCards.ts against the current layout |
| Import API 401 | Verify CRON_SECRET matches production |
