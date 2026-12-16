import { READ_SEARCH, type SearchResult } from "../app/lib/linkedin/searchCards";
import { linkedInSearchUrl } from "../app/lib/linkedin/linkedinJob";
import { READ_AVAILABILITY } from "../app/lib/linkedin/scrapeJobDetail";
import { linkedInPlan, nextLinkedInDate, ROTATION_RUNS, LINKEDIN_SEARCH_QUERIES } from "../app/lib/linkedin/intakeConfig";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  SCRAPE_LINKEDIN_JOB_DETAIL,
  type LinkedInJobDetailExtraction,
} from "../app/lib/linkedin/scrapeJobDetail";

async function main() {
  assert.equal(nextLinkedInDate("2026-12-17"), "2026-12-20");
  assert.equal(nextLinkedInDate("2026-12-29"), "2027-01-01");
  const cycle = Array.from({length: ROTATION_RUNS}, (_,i) => linkedInPlan(i));
  assert.ok(cycle.every(slice => slice.length === 4 && slice[0].id === "eod-full"));
  assert.ok(LINKEDIN_SEARCH_QUERIES.every(q => cycle.flat().some(item => item.id === q.id)));
  const browser = await chromium.launch({ headless: true });

  try {
    const page = await browser.newPage();
    const read = (): Promise<SearchResult> => page.evaluate(READ_SEARCH);
    await page.setContent(`<p>3 results</p>
      <div role="button" componentkey="job-card-component-ref-123"><div componentkey="job-card-component-ref-123">
      Selected, EOD Trainer (Verified job)<br>EOD Trainer<br>Employer<br>Atlanta, GA</div></div>
      <li><a href="/jobs/view/uxo-technician-456/">UXO Technician</a><p>Example</p><p>Virginia</p></li>
      <div data-job-id="789">Safety Manager<br>Another employer<br>Utah</div>`);
    const results = await read();
    assert.equal(results.count, 3);
    assert.deepEqual(results.cards.map(x=>x.linkedinJobId).sort(),["123","456","789"]);
    assert.equal(results.cards[0].companyName,"Employer");
    assert.equal(results.cards[0].location,"Atlanta, GA");
    await page.setContent('<p>99+ results</p><p>Different layout</p>');
    assert.equal((await read()).issue, "unreadable results");
    await page.setContent('<p>0 results</p>');
    assert.equal((await read()).issue, undefined);
    await page.setContent('<main><button>Easy Apply</button><h2>About the job</h2></main>');
    assert.equal(await page.evaluate(READ_AVAILABILITY),"open");
    await page.setContent('<main>No longer accepting applications<button>Apply</button></main>');
    assert.equal(await page.evaluate(READ_AVAILABILITY),"closed");
    await page.setContent('<main><h2>About the job</h2><button>Apply</button></main>');
    assert.equal(await page.evaluate(READ_AVAILABILITY),"unknown");
    const search = new URL(linkedInSearchUrl("UXO","United States", Date.now()-55*86400000));
    assert.equal(search.searchParams.get("geoId"), "103644278");
    assert.match(search.searchParams.get("f_TPR")!,/^r475200[01]$/);


    await page.setContent(`
    <main>
      <h1>UXO Safety Officer</h1>
      <div class="randomized-a1b2">
        <div><h2>About the job</h2></div>
        <p>
          Lead unexploded ordnance safety operations, prepare daily reports,
          coordinate field teams, and enforce project safety requirements.
        </p>
        <p>
          Applicants must have relevant UXO qualifications and field experience.
        </p>
        <button>… more</button>
      </div>
    </main>
  `);

    const semantic = (await page.evaluate(
      SCRAPE_LINKEDIN_JOB_DETAIL,
    )) as LinkedInJobDetailExtraction;
    assert.equal(semantic.title, "UXO Safety Officer");
    assert.match(semantic.description, /^Lead unexploded ordnance safety operations/);
    assert.doesNotMatch(semantic.description, /About the job|… more/);
    assert.ok(semantic.description.length >= 80);

    await page.setContent(`
    <h1>Visible fallback title</h1>
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@graph": [{
          "@type": "JobPosting",
          "title": "EOD Technician",
          "description": "<p>Inspect, identify, and safely dispose of explosive hazards while documenting field activities and maintaining all required safety controls.</p>",
          "hiringOrganization": { "name": "Example Employer" },
          "jobLocation": { "address": { "addressLocality": "Washington" } }
        }]
      }
    </script>
  `);

    const jsonLd = (await page.evaluate(
      SCRAPE_LINKEDIN_JOB_DETAIL,
    )) as LinkedInJobDetailExtraction;
    assert.equal(jsonLd.title, "EOD Technician");
    assert.equal(jsonLd.companyName, "Example Employer");
    assert.equal(jsonLd.location, "Washington");
    assert.match(jsonLd.description, /^<p>Inspect, identify/);

    console.log("LinkedIn job detail scraper checks passed.");
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
