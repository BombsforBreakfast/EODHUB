/**
 * LinkedIn job search queries for the local Playwright importer.
 *
 * Each run uses a bounded subset of the catalog.
 */

export type LinkedInSearchQuery = {
  id: string;
  keywords: string;
  location: string;
};

/**
 * US + high-signal markets for HMA / demining LinkedIn searches.
 * Kept lean after LinkedIn rate warnings — expand only if runs stay clean.
 */
export const LINKEDIN_HMA_LOCATIONS = [
  "United States",
  "United Kingdom",
  "Australia",
  "Ukraine",
] as const;

const LINKEDIN_HMA_KEYWORD_SEEDS: ReadonlyArray<{ id: string; keywords: string }> = [
  { id: "hma-demining", keywords: "demining" },
  { id: "hma-mine-action", keywords: "mine action" },
  { id: "hma-humanitarian", keywords: "humanitarian mine action" },
  { id: "hma-uxo-clearance", keywords: "UXO clearance" },
];

function hmaQueriesForLocations(): LinkedInSearchQuery[] {
  const out: LinkedInSearchQuery[] = [];
  for (const loc of LINKEDIN_HMA_LOCATIONS) {
    const locSlug = loc.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    for (const seed of LINKEDIN_HMA_KEYWORD_SEEDS) {
      out.push({
        id: `${seed.id}@${locSlug}`,
        keywords: seed.keywords,
        location: loc,
      });
    }
  }
  return out;
}

/** Core US contractor / federal-adjacent LinkedIn searches. */
const LINKEDIN_US_CORE_QUERIES: LinkedInSearchQuery[] = [
  // EOD
  { id: "eod", keywords: "EOD", location: "United States" },
  { id: "eod-full", keywords: "Explosive Ordnance Disposal", location: "United States" },
  { id: "direct-action-eod", keywords: "Direct Action EOD", location: "United States" },

  // UXO
  { id: "uxo", keywords: "UXO", location: "United States" },
  { id: "uxo-full", keywords: "Unexploded Ordnance", location: "United States" },

  // C-IED / CIED (one acronym + one expanded form)
  { id: "cied", keywords: "C-IED", location: "United States" },
  { id: "cied-full", keywords: "Counter IED", location: "United States" },

  // UAS / C-UAS
  { id: "uas", keywords: "UAS", location: "United States" },
  { id: "cuas", keywords: "C-UAS", location: "United States" },

  // CWMD / WMD
  { id: "cwmd", keywords: "CWMD", location: "United States" },
  { id: "wmd", keywords: "WMD", location: "United States" },

  // Explosive safety
  { id: "explosive-safety", keywords: "Explosive Safety", location: "United States" },
];

/**
 * Lean EOD/UXO searches for the same intl markets as HMA (not the full US set).
 * Keeps multi-country coverage without exploding scrape time.
 */
const LINKEDIN_INTL_CORE_KEYWORD_SEEDS: ReadonlyArray<{ id: string; keywords: string }> = [
  { id: "eod", keywords: "EOD" },
  { id: "uxo", keywords: "UXO" },
  { id: "explosive-ordnance", keywords: "Explosive Ordnance Disposal" },
];

function intlCoreQueries(): LinkedInSearchQuery[] {
  const out: LinkedInSearchQuery[] = [];
  for (const loc of LINKEDIN_HMA_LOCATIONS) {
    if (loc === "United States") continue;
    const locSlug = loc.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    for (const seed of LINKEDIN_INTL_CORE_KEYWORD_SEEDS) {
      out.push({
        id: `${seed.id}@${locSlug}`,
        keywords: seed.keywords,
        location: loc,
      });
    }
  }
  return out;
}

export const LINKEDIN_SEARCH_QUERIES: LinkedInSearchQuery[] = [
  ...LINKEDIN_US_CORE_QUERIES,
  ...hmaQueriesForLocations(),
  ...intlCoreQueries(),
];

/** Hard navigation budgets, including unsuccessful attempts. */
export const LINKEDIN_MAX_JOBS_PER_QUERY = 2;
export const LINKEDIN_MAX_JOBS_PER_RUN = 8;
export const LINKEDIN_IMPORT_WINDOW_START_MINUTES = 4 * 60 + 30;
export const LINKEDIN_IMPORT_WINDOW_END_MINUTES = 8 * 60;
export const LINKEDIN_MIN_DAYS_BETWEEN_RUNS = 3;
export const LINKEDIN_DELAY_BETWEEN_SEARCHES_MS = { min: 60_000, max: 90_000 };
export const LINKEDIN_DELAY_BETWEEN_DETAILS_MS = { min: 30_000, max: 45_000 };

// Keep a nationwide EOD pass and rotate three specialties/regions at a time.
const core = LINKEDIN_SEARCH_QUERIES.find(q => q.id === "eod-full")!;
const rotation = [
  { id: "uxo-tech", keywords: "UXO Technician", location: "United States" },
  { id: "bomb-tech", keywords: "Bomb Technician", location: "United States" },
  ...LINKEDIN_SEARCH_QUERIES.filter(q => q.id === "explosive-safety"),
  ...LINKEDIN_SEARCH_QUERIES.filter(q => q.id !== core.id && q.id !== "explosive-safety"),
];
export const ROTATION_RUNS = Math.ceil(rotation.length / 3);
export function linkedInPlan(pass: number) {
  return [core, ...[0,1,2].map(i => rotation[(pass * 3 + i) % rotation.length])];
}

export function nextLinkedInDate(date: string) {
  // Use calendar dates so DST changes never shift the eligibility day.
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + LINKEDIN_MIN_DAYS_BETWEEN_RUNS);
  return day.toISOString().slice(0, 10);
}
