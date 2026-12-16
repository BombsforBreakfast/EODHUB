export function parseLinkedInJobIdFromUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  const match = url.match(/\/jobs\/view\/(\d+)/i);
  return match?.[1] ?? null;
}

export function canonicalLinkedInJobUrl(jobId: string): string {
  return `https://www.linkedin.com/jobs/view/${jobId}/`;
}

const markets: Record<string, string> = {
  "United States": "103644278",
  "United Kingdom": "101165590",
  Australia: "101452733",
  Ukraine: "102264497",
};

export function linkedInSearchUrl(keywords: string, location: string, since?: number, start = 0): string {
  const seconds = since ? Math.ceil((Date.now() - since) / 1000) : 604800;
  const params = new URLSearchParams({
    keywords: '"' + keywords + '"',
    ...(markets[location] ? { geoId: markets[location] } : { location }),
    f_TPR: "r" + seconds,
  });
  if (start) params.set("start", String(start));
  return "https://www.linkedin.com/jobs/search/?" + params.toString();
}
