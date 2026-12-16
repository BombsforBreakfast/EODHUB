import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET } from "../app/api/import-adzuna/route";
import { JobImportMemory } from "../app/lib/server/jobImportMemory";
import { jobFit } from "../app/lib/jobFit";

test("protected evidence survives generic titles without treating boilerplate as a job duty", () => {
  for (const [title, description] of [
    ["Senior Geophysicist", "Unexploded ordnance (UXO) experience"],
    ["Police Bomb Technician", ""],
    ["Ammunition Inspector", "Assist the designated EOD team"],
    ["Electrical Engineer", "Support a humanitarian demining program"],
  ]) assert.equal(jobFit(title, description), "high");
  assert.equal(jobFit("Analyst", "EOD (i.e., start date)"), "low");
  assert.equal(jobFit("Accountant", "Founded by an EOD technician."), "low");
  assert.equal(jobFit("Ammunition Inspector"), "possible");
  assert.equal(jobFit("Psychologist", "Center for Women’s Mood Disorders ( CWMD )."), "low");
  assert.equal(jobFit("Policy Analyst", "Support CWMD strategy."), "high");
});

test("new openings return for review while old links and pending replacements remain protected", () => {
  const original = { title: "Instructor", company_name: "Agency", location: "DC", is_approved: false,
    id: "old", is_rejected: true, created_at: new Date().toISOString(), apply_url: "https://www.usajobs.gov/job/101" };
  const replacement = { ...original, id: "new", is_rejected: false, apply_url: "https://www.usajobs.gov/job/102" };
  const memory = new JobImportMemory([original, replacement]);
  const candidate = { title: "Instructor", companyName: "Agency", location: "DC", applyUrl: original.apply_url };
  assert.equal(memory.match(candidate)?.rejected, true);
  assert.deepEqual(memory.pendingDuplicateIds(candidate), []);
  assert.equal(memory.match({ ...candidate, applyUrl: replacement.apply_url }), undefined);
  assert.equal(memory.match({ ...candidate, applyUrl: "https://example.com/job/2", posted: new Date(Date.now()+1000).toISOString() }), undefined);
});

test("missing Adzuna display names cannot abort a batch or publish a listing", async () => {
  const original = global.fetch, env = { ...process.env };
  Object.assign(process.env, { CRON_SECRET:"test", NEXT_PUBLIC_SUPABASE_URL:"https://db.example",
    SUPABASE_SERVICE_ROLE_KEY:"test", ADZUNA_APP_ID:"test", ADZUNA_APP_KEY:"test" });
  const inserts: {is_approved:boolean;title:string}[] = [];
  const health: {status:string; imported:number}[] = [];
  global.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === "api.adzuna.com") return Response.json({ results: [
      { id:"101", title:"Senior Geophysicist", company:{}, description:"UXO experience required" },
      { id:"102", title:"EOD Technician", company:{display_name:"Employer"} },
      { id:"103", title:"Police Officer" }, {id:"104"}, null
    ] });
    assert.equal(url.hostname,"db.example");
    if (url.pathname.endsWith("/job_type_exclusions")) return Response.json([{id:"a", phrase:"senior geophysicist"}]);
    if (url.pathname.endsWith("/job_import_runs") && init?.method === "PATCH") health.push(JSON.parse(String(init.body)));
    if (url.pathname.endsWith("/jobs") && init?.method === "POST") inserts.push(...JSON.parse(String(init.body)));
    return Response.json([]);
  };
  try {
    const response = await GET(new NextRequest("https://example.test/api/import-adzuna", {headers:{Authorization:"Bearer test"}}));
    assert.equal(response.status,200);
    assert.equal((await response.json()).autoApproved,0);
    assert.deepEqual(inserts.map(job=>job.title),["Senior Geophysicist","EOD Technician"]);
    assert.ok(inserts.every(job=>job.is_approved===false));
    assert.equal(health[0].status,"ok");
    assert.equal(health[0].imported,2);
  } finally { global.fetch = original; process.env = env; }
});
