import {
  ADZUNA_PRIMARY_COUNTRY,
  ADZUNA_RESULTS_PER_PAGE,
  ADZUNA_WHAT_EXCLUDE,
  type AdzunaCountryCode,
} from "./intakeConfig";

export type AdzunaApiJob = {
  id: string;
  title: string;
  company: { display_name: string };
  location: { display_name: string; area?: string[] };
  description: string;
  redirect_url: string;
  salary_min?: number;
  salary_max?: number;
  salary_is_predicted?: string | number;
  contract_type?: string;
  contract_time?: string;
  created: string;
  category?: { tag?: string; label?: string };
};

export function adzunaFilterSource(job: AdzunaApiJob, country: string) {
  const predicted = String(job.salary_is_predicted ?? "");
  return {
    country, locationAreas: job.location.area ?? [], descriptionIsExcerpt: true,
    contractType: job.contract_type ?? null,
    currency: ({ us: "USD", gb: "GBP", au: "AUD", ca: "CAD", za: "ZAR" } as Record<string, string>)[country] ?? null,
    payPeriod: "year", payDisclosure: predicted === "0" ? "advertised" : predicted === "1" ? "estimated" : "unknown",
    employment: job.contract_time === "full_time" ? "full" : job.contract_time === "part_time" ? "part" : job.contract_type === "contract" ? "contract" : "unknown",
  };
}

export type AdzunaSearchParams = {
  country?: AdzunaCountryCode;
  what?: string;
  whatPhrase?: string;
  company?: string;
  category?: string;
  maxDaysOld?: number;
  whatExclude?: string;
  page: number;
  resultsPerPage?: number;
};

function getAdzunaCredentials(): { appId: string; appKey: string } | null {
  const appId = process.env.ADZUNA_APP_ID?.trim();
  const appKey = process.env.ADZUNA_APP_KEY?.trim();
  if (!appId || !appKey) return null;
  return { appId, appKey };
}

export async function fetchAdzunaJobs(
  params: AdzunaSearchParams
): Promise<{ jobs: AdzunaApiJob[]; count?: number; error?: string }> {
  const creds = getAdzunaCredentials();
  if (!creds) {
    return { jobs: [], error: "ADZUNA_APP_ID and ADZUNA_APP_KEY are required" };
  }

  const country = params.country ?? ADZUNA_PRIMARY_COUNTRY;
  const searchParams = new URLSearchParams({
    app_id: creds.appId,
    app_key: creds.appKey,
    results_per_page: String(params.resultsPerPage ?? ADZUNA_RESULTS_PER_PAGE),
  });

  if (params.what) searchParams.set("what", params.what);
  if (params.whatPhrase) searchParams.set("what_phrase", params.whatPhrase);
  if (params.company) searchParams.set("company", params.company);
  if (params.category) searchParams.set("category", params.category);
  if (params.maxDaysOld != null) searchParams.set("max_days_old", String(params.maxDaysOld));
  if (params.whatExclude) searchParams.set("what_exclude", params.whatExclude);

  try {
    const res = await fetch(
      `https://api.adzuna.com/v1/api/jobs/${country}/search/${params.page}?${searchParams.toString()}`,
      { signal: AbortSignal.timeout(15000) }
    );
    if (!res.ok) return { jobs: [], error: "Adzuna HTTP " + res.status };
    const data = await res.json();
    if (!Array.isArray(data?.results)) return { jobs: [], error: "Invalid Adzuna results" };
    return { jobs: data.results as AdzunaApiJob[], count: typeof data.count === "number" ? data.count : undefined };
  } catch (error) {
    // Only return fixed labels. Fetch exceptions can contain the credentialed URL.
    const reason = error instanceof Error ? error.name : "";
    if (reason === "TimeoutError") return { jobs: [], error: "Adzuna timeout (15s)" };
    if (reason === "AbortError") return { jobs: [], error: "Adzuna request aborted" };
    if (reason === "SyntaxError") return { jobs: [], error: "Invalid Adzuna JSON" };
    return { jobs: [], error: "Adzuna transport failure" };
  }
}

export async function fetchAdzunaKeywordPage(
  what: string,
  page: number,
  maxDaysOld: number,
  country: AdzunaCountryCode = ADZUNA_PRIMARY_COUNTRY
): Promise<{ jobs: AdzunaApiJob[]; count?: number; error?: string }> {
  return fetchAdzunaJobs({
    country,
    what,
    page,
    maxDaysOld,
    whatExclude: ADZUNA_WHAT_EXCLUDE,
  });
}

export async function fetchAdzunaCompanyPage(
  company: string,
  what: string | undefined,
  page: number,
  maxDaysOld: number,
  country: AdzunaCountryCode = ADZUNA_PRIMARY_COUNTRY
): Promise<{ jobs: AdzunaApiJob[]; count?: number; error?: string }> {
  return fetchAdzunaJobs({
    country,
    company,
    what,
    page,
    maxDaysOld,
  });
}

export async function fetchAdzunaCategoryPage(
  category: string,
  what: string,
  page: number,
  maxDaysOld: number,
  country: AdzunaCountryCode = ADZUNA_PRIMARY_COUNTRY
): Promise<{ jobs: AdzunaApiJob[]; count?: number; error?: string }> {
  return fetchAdzunaJobs({
    country,
    category,
    what,
    page,
    maxDaysOld,
    whatExclude: ADZUNA_WHAT_EXCLUDE,
  });
}

/** jobs.pay_min / pay_max are integer columns; Adzuna often returns fractional USD amounts. */
export function roundAdzunaSalary(value: number | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.round(value);
}

/** No age cutoff: these are indexed listings, still subject to moderation/cleanup. */
export function fetchAdzunaPhrasePage(phrase: string, page: number, country: AdzunaCountryCode) {
  return fetchAdzunaJobs({ country, whatPhrase: phrase, page });
}
