import { monitorImport } from "../../lib/server/jobImportHealth";
import { adzunaFilterSource } from "../../lib/adzuna/api";
import { NextRequest, NextResponse } from "next/server";
import { autoApproveAfterImport } from "../../lib/server/autoApproveExplicitJobs";
import { filterRememberedJobs } from "../../lib/server/jobImportMemory";
import { createClient } from "@supabase/supabase-js";
import {
  fetchAdzunaCategoryPage,
  fetchAdzunaCompanyPage,
  fetchAdzunaKeywordPage,
  fetchAdzunaPhrasePage,
  roundAdzunaSalary,
  type AdzunaApiJob,
} from "../../lib/adzuna/api";
import {
  ADZUNA_CATEGORY_CHANNELS,
  ADZUNA_DISCOVERY_CHANNELS,
  adzunaIndexedPhrase,
  ADZUNA_COMPANY_CHANNELS,
  ADZUNA_COUNTRIES,
  ADZUNA_PRIMARY_COUNTRY,
  ADZUNA_RESULTS_PER_PAGE,
  adzunaKeywordChannelsForCountry,
} from "../../lib/adzuna/intakeConfig";
import { detectAdzunaCategory, scoreAdzunaJob } from "../../lib/adzuna/relevance";
import { canonicalAdzunaDetailsUrl, parseAdzunaAdIdFromUrl } from "../../lib/adzunaJob";
import { jobListingCutoffIso } from "../../lib/jobRetention";
import {
  chunkArray,
  JOB_IMPORT_LOOKUP_CHUNK,
  JOB_IMPORT_WRITE_CHUNK,
} from "../../lib/jobImportBatch";

// Multi-channel intake issues many sequential Adzuna API calls; give the cron
// room to finish so DB writes/last_seen refresh aren't dropped to a timeout.
// 800s is the Pro + Fluid Compute ceiling (default without this is 300s).
export const runtime = "nodejs";
export const maxDuration = 800;

type AdzunaCandidate = {
  filterSource: ReturnType<typeof adzunaFilterSource>;
  posted: string;
  adId: string;
  title: string;
  companyName: string;
  location: string;
  description: string;
  applyUrl: string;
  payMin: number | null;
  payMax: number | null;
  intakeChannel: string;
  adzunaCountry: string;
  relevanceScore: number;
};

function toCandidate(
  job: AdzunaApiJob,
  intakeChannel: string,
  adzunaCountry: string,
  relevanceScore: number,
): AdzunaCandidate | null {
  const adId = parseAdzunaAdIdFromUrl(job.redirect_url) ?? String(job.id);
  if (!/^\d+$/.test(adId)) return null;

  return {
    posted: job.created,
    adId,
    filterSource: adzunaFilterSource(job, adzunaCountry),
    title: job.title,
    companyName: job.company.display_name,
    location: job.location.display_name,
    description: job.description,
    applyUrl: canonicalAdzunaDetailsUrl(adId),
    payMin: roundAdzunaSalary(job.salary_min),
    payMax: roundAdzunaSalary(job.salary_max),
    intakeChannel,
    adzunaCountry,
    relevanceScore,
  };
}

function considerJob(
  job: AdzunaApiJob,
  intakeChannel: string,
  adzunaCountry: string,
  seenAdzunaIds: Set<string>,
  candidates: AdzunaCandidate[]
): "added" | "duplicate" | "skipped" {
  if (!job || typeof job.title !== "string" || !job.title.trim()) return "skipped";
  // Some indexed employers have no display_name. Keep the source URL as
  // identity and never merge unrelated anonymous employers by a placeholder.
  job = {
    ...job,
    company: { display_name: typeof job.company?.display_name === "string" ? job.company.display_name : "" },
    location: { ...job.location, display_name: typeof job.location?.display_name === "string" ? job.location.display_name : "" },
    description: typeof job.description === "string" ? job.description : "",
    redirect_url: typeof job.redirect_url === "string" ? job.redirect_url : "",
  };
  const adId = parseAdzunaAdIdFromUrl(job.redirect_url) ?? String(job.id);
  if (!/^\d+$/.test(adId)) return "skipped";

  if (seenAdzunaIds.has(adId)) return "duplicate";

  const relevance = scoreAdzunaJob(
    {
      title: job.title,
      description: job.description,
      companyName: job.company.display_name,
    },
    { intakeChannel }
  );

  if (!relevance.relevant) return "skipped";

  const candidate = toCandidate(job, intakeChannel, adzunaCountry, relevance.score);
  if (!candidate) return "skipped";

  // Rejected snippets must be reconsidered if a later exact phrase query matches.
  seenAdzunaIds.add(adId);
  candidates.push(candidate);
  return "added";
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("Authorization") ?? req.headers.get("authorization");
  const querySecret = req.nextUrl.searchParams.get("secret");
  const cronSecret = process.env.CRON_SECRET;

  const authorized =
    (cronSecret && authHeader === `Bearer ${cronSecret}`) ||
    (cronSecret && querySecret === cronSecret);

  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return monitorImport("adzuna", runImport);
}

async function runImport() {
  if (!process.env.ADZUNA_APP_ID || !process.env.ADZUNA_APP_KEY) {
    return NextResponse.json(
      { error: "ADZUNA_APP_ID and ADZUNA_APP_KEY env vars are required" },
      { status: 500 }
    );
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const cutoff = jobListingCutoffIso();
  // Keep raw exceptions, provider URLs and database messages out of runtime logs.
  function logDatabaseError(stage: string, code?: string, rows?: number) {
    console.warn("Adzuna database error", {
      stage, rows, code: code && /^(?:[0-9A-Z]{5}|PGRST[0-9A-Z]{3})$/.test(code) ? code : "unknown",
    });
  }

  const { count: purged, error: purgeErr } = await supabase
    .from("jobs")
    .delete({ count: "exact" })
    .eq("source_type", "adzuna")
    .neq("is_rejected", true)
    .lt("created_at", cutoff);

  if (purgeErr) logDatabaseError("retention", purgeErr.code);

  const seenAdzunaIds = new Set<string>();
  const candidates: AdzunaCandidate[] = [];
  const errors: string[] = [];
  let skipped = 0;
  let apiCalls = 0;

  function recordSearchError(channel: string, page: number, reason: string) {
    // The API adapter returns fixed error labels or an HTTP status, never response text.
    console.warn("Adzuna search failed", { channel, page, apiCall: apiCalls, reason });
    errors.push("[" + channel + " p" + page + "] " + reason);
  }

  for (const country of ADZUNA_COUNTRIES) {
    const keywordChannels = adzunaKeywordChannelsForCountry(country);
    for (const channel of keywordChannels) {
      const channelKey = `${channel.id}@${country}`;
      for (let page = 1; page <= channel.maxPages; page++) {
        const { jobs: items, error } = await fetchAdzunaKeywordPage(
          channel.what,
          page,
          channel.maxDaysOld,
          country,
        );
        apiCalls++;
        if (error) {
          recordSearchError(channelKey, page, error);
          break;
        }
        if (items.length === 0) break;

        for (const job of items) {
          const result = considerJob(job, channelKey, country, seenAdzunaIds, candidates);
          if (result === "skipped") skipped++;
          else if (result === "duplicate") skipped++;
        }

        if (items.length < ADZUNA_RESULTS_PER_PAGE) break;
      }
    }

    // Company + category channels are US taxonomy / employer names only.
    if (country !== ADZUNA_PRIMARY_COUNTRY) continue;

    for (const channel of ADZUNA_COMPANY_CHANNELS) {
      const channelKey = `${channel.id}@${country}`;
      for (let page = 1; page <= channel.maxPages; page++) {
        const { jobs: items, error } = await fetchAdzunaCompanyPage(
          channel.company,
          channel.what,
          page,
          channel.maxDaysOld,
          country,
        );
        apiCalls++;
        if (error) {
          recordSearchError(channelKey, page, error);
          break;
        }
        if (items.length === 0) break;

        for (const job of items) {
          const result = considerJob(job, channelKey, country, seenAdzunaIds, candidates);
          if (result === "skipped") skipped++;
          else if (result === "duplicate") skipped++;
        }

        if (items.length < ADZUNA_RESULTS_PER_PAGE) break;
      }
    }

    for (const channel of ADZUNA_CATEGORY_CHANNELS) {
      const channelKey = `${channel.id}@${country}`;
      for (let page = 1; page <= channel.maxPages; page++) {
        const { jobs: items, error } = await fetchAdzunaCategoryPage(
          channel.category,
          channel.what,
          page,
          channel.maxDaysOld,
          country,
        );
        apiCalls++;
        if (error) {
          recordSearchError(channelKey, page, error);
          break;
        }
        if (items.length === 0) break;

        for (const job of items) {
          const result = considerJob(job, channelKey, country, seenAdzunaIds, candidates);
          if (result === "skipped") skipped++;
          else if (result === "duplicate") skipped++;
        }

        if (items.length < ADZUNA_RESULTS_PER_PAGE) break;
      }
    }
  }

  const truncatedChannels: { channel: string; matches: number; scanned: number }[] = [];
  for (const channel of ADZUNA_DISCOVERY_CHANNELS) {
    for (const country of channel.countries) {
      const channelKey = channel.id + "@" + country;
      for (let page = 1; page <= channel.maxPages; page++) {
        const { jobs: items, count, error } = await fetchAdzunaPhrasePage(channel.phrase, page, country);
        apiCalls++;
        if (error) {
          recordSearchError(channelKey, page, error);
          break;
        }
        for (const job of items) {
          if (considerJob(job, channelKey, country, seenAdzunaIds, candidates) !== "added") skipped++;
        }
        const scanned = page * ADZUNA_RESULTS_PER_PAGE;
        if (page === channel.maxPages && count !== undefined && count > scanned) {
          truncatedChannels.push({ channel: channelKey, matches: count, scanned });
        }
        if (items.length < ADZUNA_RESULTS_PER_PAGE || (count !== undefined && scanned >= count)) break;
      }
    }
  }

  let remembered;
  try {
    remembered = await filterRememberedJobs(supabase, candidates, candidate => candidate);
  } catch (error) {
    logDatabaseError("review memory");
    return NextResponse.json({ stage: "review memory", error: error instanceof Error ? error.message : "Job memory unavailable" }, { status: 503 });
  }
  candidates.splice(0, candidates.length, ...remembered.candidates);
  skipped += remembered.skipped;
  const adIds = candidates.map((c) => c.adId);
  const existingByAdId = new Map<
    string,
    { id: string; is_rejected: boolean; is_approved: boolean | null }
  >();

  for (const idChunk of chunkArray(adIds, JOB_IMPORT_LOOKUP_CHUNK)) {
    const { data, error: lookupErr } = await supabase
      .from("jobs")
      .select("id, adzuna_ad_id, is_rejected, is_approved")
      .eq("source_type", "adzuna")
      .in("adzuna_ad_id", idChunk);
    if (lookupErr) {
      logDatabaseError("duplicate lookup", lookupErr.code, idChunk.length);
      return NextResponse.json({ stage: "duplicate lookup", error: "Adzuna lookup failed" }, { status: 503 });
    }
    for (const row of data ?? []) {
      if (row.adzuna_ad_id) {
        existingByAdId.set(row.adzuna_ad_id, {
          id: row.id,
          is_rejected: row.is_rejected === true,
          is_approved: row.is_approved ?? null,
        });
      }
    }
  }

  let imported = 0;
  let refreshed = remembered.refreshed;
  const importedTitles: string[] = [];
  const inserts: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const now = new Date().toISOString();

  for (const candidate of candidates) {
    const existing = existingByAdId.get(candidate.adId);
    if (existing?.is_rejected) {
      skipped++;
      continue;
    }

    const rowPayload = {
      title: candidate.title,
      company_name: candidate.companyName.trim() || "Employer not disclosed",
      location: candidate.location,
      apply_url: candidate.applyUrl,
      adzuna_ad_id: candidate.adId,
      description: candidate.description,
      og_description: candidate.description,
      og_site_name: "Adzuna",
      pay_min: candidate.payMin,
      pay_max: candidate.payMax,
      category: detectAdzunaCategory(candidate.title, candidate.description, candidate.intakeChannel),
      relevance_score: candidate.relevanceScore,
      import_metadata: {
        posted_at: candidate.posted,
        intake_channel: candidate.intakeChannel,
        adzuna_country: candidate.adzunaCountry,
        filter_source: candidate.filterSource,
        indexed_phrase: adzunaIndexedPhrase(candidate.intakeChannel) ?? null,
        description_is_excerpt: true,
        relevance_score: candidate.relevanceScore,
      },
      last_seen_at: now,
    };

    if (existing) {
      updates.push({ id: existing.id, ...rowPayload });
      refreshed++;
      continue;
    }

    inserts.push({
      ...rowPayload,
      is_approved: false,
      source_type: "adzuna",
    });
    importedTitles.push(candidate.title);
  }

  for (const insertChunk of chunkArray(inserts, JOB_IMPORT_WRITE_CHUNK)) {
    const { error: insErr } = await supabase.from("jobs").insert(insertChunk);
    if (insErr) {
      logDatabaseError("insert", insErr.code, insertChunk.length);
      errors.push(`[insert adzuna batch] ${insErr.message}`);
      continue;
    }
    imported += insertChunk.length;
  }

  for (const updateChunk of chunkArray(updates, JOB_IMPORT_WRITE_CHUNK)) {
    const { error: upErr } = await supabase
      .from("jobs")
      .upsert(updateChunk, { onConflict: "id" });
    if (upErr) {
      logDatabaseError("update", upErr.code, updateChunk.length);
      errors.push(`[update adzuna batch] ${upErr.message}`);
      refreshed -= updateChunk.length;
    }
  }

  const autoApproved = await autoApproveAfterImport(supabase, "adzuna", errors);
  return NextResponse.json({
    imported,
    autoApproved,
    refreshed,
    purged: purged ?? 0,
    skipped,
    candidates: candidates.length,
    apiCalls,
    countries: [...ADZUNA_COUNTRIES],
    discoveryChannels: ADZUNA_DISCOVERY_CHANNELS.length,
    truncatedChannels: truncatedChannels.length ? truncatedChannels : undefined,
    companyChannels: ADZUNA_COMPANY_CHANNELS.length,
    categoryChannels: ADZUNA_CATEGORY_CHANNELS.length,
    sample: importedTitles.slice(0, 10),
    errors: errors.length > 0 ? errors : undefined,
  });
}
