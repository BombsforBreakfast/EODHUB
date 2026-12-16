export type SearchCard = {
  linkedinJobId: string;
  title: string;
  companyName: string;
  location: string;
  description: string;
  applyUrl: string;
};

export type SearchResult = { cards: SearchCard[]; count: number | null; issue?: "unreadable results" | "unrecognized search" };

// Plain JS avoids tsx injecting module helpers into the browser.
export const READ_SEARCH = String.raw`(() => {
  const text = document.body.innerText;
  const header = text.match(/(?:^|\n)\s*([\d,]+)\+?\s+(?:results?|jobs?(?: in .*)?)\s*(?:\n|$)/i);
  const count = header ? Number(header[1].replaceAll(',', '')) : null;
  const cards = new Map();
  const clean = s => (s || '').replace(/^Selected,\s*/i,'').replace(/\s*\(Verified job\)$/i,'').trim();
  function add(el,id,link) {
    if (!id || cards.has(id)) return;
    const lines = el.innerText.split(/\n+/).map(clean).filter(Boolean);
    const field = selector => el.querySelector(selector)?.textContent?.trim();
    const label = el.querySelector('button[aria-label^="Dismiss "]')?.ariaLabel?.match(/^Dismiss (.+) job$/i)?.[1];
    const title = clean(field('.base-search-card__title,.job-card-list__title') || label || lines[0] || link?.textContent);
    if (!title) return;
    const start = lines[0] === lines[1] ? 2 : 1;
    const companyName = field('.base-search-card__subtitle,.job-card-container__company-name,.artdeco-entity-lockup__subtitle') || lines[start] || '';
    const location = field('.job-search-card__location,.artdeco-entity-lockup__caption') || lines[start+1] || '';
    cards.set(id,{linkedinJobId:id,title,companyName,location,description:field('.job-search-card__snippet') || '',
      applyUrl:'https://www.linkedin.com/jobs/view/'+id+'/'});
  }
  for (const el of document.querySelectorAll('[componentkey^="job-card-component-ref-"],[data-job-id],[data-occludable-job-id]')) {
    const id = el.getAttribute('componentkey')?.match(/^job-card-component-ref-(\d+)$/)?.[1] ||
      el.dataset.jobId || el.dataset.occludableJobId;
    if (/^\d+$/.test(id)) add(el,id);
  }
  for (const link of document.querySelectorAll('a[href*="/jobs/view/"],a[href*="currentJobId="]')) {
    const el = link.closest('li,[role=listitem],article,.job-search-card,.base-card,[role=button]');
    if (!el) continue;
    const id = (link.getAttribute("href") || "").match(/\/jobs\/view\/(?:[^/?]*-)?(\d+)(?:[/?#]|$)/i)?.[1] || new URL(link.getAttribute('href'), 'https://www.linkedin.com').searchParams.get('currentJobId');
    if (/^\d+$/.test(id)) add(el,id,link);
  }
  const empty = count === 0 || /\bno (?:matching )?(?:jobs|results)(?: found)?\b/i.test(text);
  const issue = cards.size ? undefined : count ? 'unreadable results' : empty ? undefined : 'unrecognized search';
  return { cards:[...cards.values()], count, issue };
})()`;
