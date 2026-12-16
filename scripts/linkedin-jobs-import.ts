/**
 * Local LinkedIn job importer (Playwright + saved session).
 *
 * Usage:
 *   npx tsx scripts/linkedin-jobs-import.ts --login     # one-time LinkedIn login
 *   npx tsx scripts/linkedin-jobs-import.ts --dry-run   # scrape only, no API POST
 *   npx tsx scripts/linkedin-jobs-import.ts --force     # allow outside morning window (cooldown still applies)
 *   npx tsx scripts/linkedin-jobs-import.ts             # normal run (guarded)
 */
import { unlinkSync, renameSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { homedir } from "os";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { READ_SEARCH, type SearchResult } from "../app/lib/linkedin/searchCards";
import { chromium, type Page } from "playwright";
import {
  LINKEDIN_DELAY_BETWEEN_DETAILS_MS,
  LINKEDIN_DELAY_BETWEEN_SEARCHES_MS,
  LINKEDIN_IMPORT_WINDOW_END_MINUTES,
  LINKEDIN_IMPORT_WINDOW_START_MINUTES,
  linkedInPlan, nextLinkedInDate, ROTATION_RUNS,
  LINKEDIN_MAX_JOBS_PER_QUERY,
  LINKEDIN_MAX_JOBS_PER_RUN,
  LINKEDIN_MIN_DAYS_BETWEEN_RUNS,
} from "../app/lib/linkedin/intakeConfig";
import {
  linkedInSearchUrl,
  parseLinkedInJobIdFromUrl,
} from "../app/lib/linkedin/linkedinJob";
import { scoreLinkedInJob } from "../app/lib/linkedin/relevance";
import { cleanLinkedInJobTitle, scrapeLinkedInJobDetailPage } from "../app/lib/linkedin/scrapeJobDetail";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const stateDir = join(homedir(), ".eod-hub");
const authPath = join(stateDir, "linkedin-auth.json");
const reportPath = join(stateDir, "linkedin-unsent-report.json");
const lastRunPath = join(stateDir, "linkedin-last-run.json");

type ScrapedJob = {
  linkedinJobId: string;
  title: string;
  companyName: string;
  location: string;
  description: string;
  applyUrl: string;
  searchQuery: string;
  relevanceScore: number;
};

function randomDelayMs(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

type CliFlags = {
  login: boolean;
  dryRun: boolean;
  force: boolean;
};

function loadEnvLocal() {
  const path = join(root, ".env.local");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

function parseFlags(argv: string[]): CliFlags {
  return {
    login: argv.includes("--login"),
    dryRun: argv.includes("--dry-run"),
    force: argv.includes("--force"),
  };
}

function localMinutesNow(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

function isInImportWindow(): boolean {
  const minutes = localMinutesNow();
  return (
    minutes >= LINKEDIN_IMPORT_WINDOW_START_MINUTES &&
    minutes < LINKEDIN_IMPORT_WINDOW_END_MINUTES
  );
}

function todayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

type Schedule = {
  date?: string;
  nextRun?: string;
  recoverySince?: string;
  pass?: number;
  seen?: string[];
};

function schedule(): Schedule {
  if (!existsSync(lastRunPath)) return {};
  const saved: Schedule = JSON.parse(readFileSync(lastRunPath, "utf8").replace(/^\uFEFF/, ""));
  if (!saved.date && !saved.nextRun) throw new Error("Invalid LinkedIn schedule");
  return saved;
}

function saveSchedule(state: Schedule) {
  mkdirSync(stateDir, {recursive:true});
  const tmp = lastRunPath + "." + process.pid + ".tmp";
  writeFileSync(tmp, JSON.stringify(state, null, 2));
  renameSync(tmp, lastRunPath);
}

async function runLogin() {
  mkdirSync(stateDir, { recursive: true });
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("https://www.linkedin.com/login", { waitUntil: "domcontentloaded" });
  console.log("Log in to LinkedIn in the browser window…");
  console.log("Session saves automatically once login completes (or press Enter here to save now).");

  const saveAndClose = async () => {
    await context.storageState({ path: authPath });
    await browser.close();
    console.log(`Saved session to ${authPath}`);
  };

  let saved = false;
  const saveOnce = async () => {
    if (saved) return;
    saved = true;
    await saveAndClose();
  };

  process.stdin.resume();
  process.stdin.once("data", () => {
    void saveOnce();
  });

  const deadline = Date.now() + 5 * 60_000;
  while (Date.now() < deadline && !saved) {
    await page.waitForTimeout(2_000);
    const url = page.url();
    const loggedIn =
      !url.includes("/login") &&
      !url.includes("/checkpoint") &&
      (url.includes("linkedin.com/feed") ||
        url.includes("linkedin.com/jobs") ||
        url.includes("linkedin.com/in/"));
    if (loggedIn) {
      await page.waitForTimeout(2_000);
      await saveOnce();
      return;
    }
  }

  if (!saved) {
    await browser.close();
    throw new Error("Login timed out after 5 minutes. Re-run: npm run linkedin:login");
  }
}

type Stage = "session" | "network" | "search" | "unreadable results" | "unrecognized search" | "detail" | "submission" | "complete" | "browser";
const totals = { imported: 0, refreshed: 0, skipped: 0, errors: 0 };
let stage: Stage = "session";
let firstIssue: Stage | undefined;
function issue(reason: Stage) {
  firstIssue ??= reason;
  totals.errors++;
  console.warn("LinkedIn intake issue:", reason);
}

async function submit(payload: unknown, report = false) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) throw new Error("Missing CRON_SECRET");
  const base = process.env.LINKEDIN_IMPORT_API_BASE?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://eod-hub.com";
  const url = new URL("/api/import-linkedin", base);
  if (report) url.searchParams.set("report", "1");
  const response = await fetch(url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(125000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + secret },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error("LinkedIn import HTTP " + response.status);
  return response.json();
}

function checkSession(page: Page) {
  if (/\/(login|authwall|checkpoint|challenge|signup)\b/.test(new URL(page.url()).pathname)) {
    stage = "session";
    throw new Error("LinkedIn login or verification required");
  }
}

const important = /\b(?:eod|uxo|explosives?|ordnance|deminer|demining|mine action|munitions response|bomb tech\w*|iedd|c-ied|counter[- ]ied|cwmd|c-wmd|eore)\b/i;
async function collect(page: Page, since: number, dry: boolean, state: Schedule) {
  const seen = new Set(state.seen ?? []);
  let details = 0;
  let submitted = 0;
  let searches = 0;
  let completedSearches = 0;
  const queries = linkedInPlan(state.pass ?? 0);
  for (const query of queries) {
    if (details >= LINKEDIN_MAX_JOBS_PER_RUN) break;
    if (searches++) await page.waitForTimeout(randomDelayMs(LINKEDIN_DELAY_BETWEEN_SEARCHES_MS.min, LINKEDIN_DELAY_BETWEEN_SEARCHES_MS.max));
    stage = "search";
    const url = linkedInSearchUrl(query.keywords, query.location, since);
    console.log("Searching", query.keywords, query.location);
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => null);
    checkSession(page);
    if (response && [403,429].includes(response.status())) throw new Error("LinkedIn restricted the search. Stopping.");
    if (!response?.ok()) {
      issue(response ? "search" : "network");
      break;
    }
    await page.waitForTimeout(3500);
    let result: SearchResult = await page.evaluate(READ_SEARCH);
    if (result.issue) {
      await page.waitForTimeout(5000);
      checkSession(page);
      result = await page.evaluate(READ_SEARCH);
    }
    console.log("Results", result.count, "cards", result.cards.length);
    if (result.issue) {
      issue(result.issue);
      break;
    }
    completedSearches++;
    const rank = (s: string) => important.test(s) ? 2 : scoreLinkedInJob({title:s,companyName:"",description:""}).score ? 1 : 0;
    const cards = result.cards.filter(c => !seen.has(c.linkedinJobId))
      .sort((a,b) => rank(b.title) - rank(a.title));
    const batch: ScrapedJob[] = [];
    for (const card of cards.slice(0, LINKEDIN_MAX_JOBS_PER_QUERY)) {
      if (details >= LINKEDIN_MAX_JOBS_PER_RUN) break;
      details++;
      stage = "detail";
      await page.waitForTimeout(randomDelayMs(LINKEDIN_DELAY_BETWEEN_DETAILS_MS.min, LINKEDIN_DELAY_BETWEEN_DETAILS_MS.max));
      const detail = await scrapeLinkedInJobDetailPage(page, card.applyUrl).catch(error => {
        if (error.message === "LinkedIn restricted access") throw error;
        return null;
      });
      checkSession(page);
      if (!detail) { issue("detail"); continue; }
      if (detail.availability === "closed") { seen.add(card.linkedinJobId); totals.skipped++; continue; }
      if (detail.availability !== "open" || !detail.description || parseLinkedInJobIdFromUrl(page.url()) !== card.linkedinJobId) {
        issue("detail"); continue;
      }
      seen.add(card.linkedinJobId);
      const title = cleanLinkedInJobTitle(card.title.endsWith("...") && detail.title ? detail.title : card.title);
      const companyName = detail.companyName || card.companyName;
      const description = detail.description;
      const relevance = scoreLinkedInJob({ title, description, companyName }, {searchQuery:query.id});
      if (!relevance.relevant || (!relevance.score && !important.test(title + " " + description))) {
        totals.skipped++;
        continue;
      }
      batch.push({ ...card, title, companyName, description, location:detail.location || card.location,
        searchQuery:query.id, relevanceScore:relevance.score });
    }
    if (!batch.length) continue;
    for (const job of batch) console.log("Active:",job.title,"—",job.companyName);
    submitted += batch.length;
    if (dry) continue;
    stage = "submission";
    const saved = await submit({ jobs:batch });
    if (saved.autoApproved !== 0 || !Number.isInteger(saved.imported)) throw new Error("Unexpected import result");
    totals.imported += saved.imported;
    totals.refreshed += saved.refreshed;
    totals.skipped += saved.skipped;
    if (saved.errors?.length) issue("submission");
    console.log("Cumulative", JSON.stringify(totals));
  }
  if (!dry) {
    state.seen = [...seen].slice(-500);
    if (completedSearches === queries.length && !totals.errors) state.pass = (state.pass ?? 0) + 1;
    if ((state.pass ?? 0) >= ROTATION_RUNS) delete state.recoverySince;
    saveSchedule(state);
  }
  console.log("Completed", searches, "searches;", submitted, "active candidates");
}

async function main() {
  loadEnvLocal();
  const flags = parseFlags(process.argv.slice(2));
  if (flags.login) return runLogin();
  const state = schedule();
  const today = todayKey();
  const due = state.nextRun ?? (state.date && nextLinkedInDate(state.date));
  const since = state.recoverySince ? Date.parse(state.recoverySince + "T00:00:00Z") :
    Date.now() - (ROTATION_RUNS * LINKEDIN_MIN_DAYS_BETWEEN_RUNS + 1) * 86400000;
  if (process.argv.includes("--plan")) {
    console.log({ due, since: new Date(since).toISOString(), queries: linkedInPlan(state.pass ?? 0) });
    return;
  }
  // A later scheduler trigger can deliver offline failures without visiting LinkedIn.
  if (!flags.dryRun && existsSync(reportPath)) {
    try {
      await submit(JSON.parse(readFileSync(reportPath, "utf8")), true);
      unlinkSync(reportPath);
    } catch { console.warn("Previous LinkedIn report still pending"); }
  }
  if ((due && today < due) || (!flags.force && !isInImportWindow())) {
    console.log("Outside import window or within cooldown", due);
    return;
  }
  // Claim before network access so failed and interrupted runs also cool down.
  state.date = today;
  state.nextRun = nextLinkedInDate(today);
  mkdirSync(stateDir, {recursive:true});
  const claim = join(stateDir, "linkedin-attempt-" + today);
  try { writeFileSync(claim, today, { flag: "wx" }); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return;
    throw error;
  }
  saveSchedule(state);
  try {
    if (!existsSync(authPath)) throw new Error("No LinkedIn session");
    stage = "browser";
    const browser = await chromium.launch({headless:true});
    try {
      stage = "session";
      const context = await browser.newContext({storageState:authPath});
      const page = await context.newPage();
      await collect(page, since, flags.dryRun, state);
    } finally { await browser.close(); }
  } catch (error) {
    issue(stage);
    console.warn(error instanceof Error ? error.message.split("\n")[0] : "Importer failed");
  }
  const status = totals.errors ? (totals.imported || totals.refreshed ? "partial" : "failed") :
    totals.imported || totals.refreshed ? "ok" : "empty";
  const report = { ...totals, status, stage: firstIssue ?? "complete" };
  console.log("LinkedIn summary", JSON.stringify(report));
  if (!flags.dryRun) {
    writeFileSync(reportPath, JSON.stringify(report));
    await submit(report,true);
    unlinkSync(reportPath);
  }
  if (totals.errors) process.exitCode = 1;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
