import {z} from "zod";
import {reportInsight,reportEligible,reportEscape,type ReportJob} from "@/app/lib/jobReport";
import {reportDb,reportHash} from "@/app/lib/server/jobReport";
import {validInsightSignature} from "@/app/lib/server/insightLink";

const headers={
  "Content-Type":"text/html; charset=utf-8",
  "Cache-Control":"private, no-store",
  "Referrer-Policy":"no-referrer",
  "X-Robots-Tag":"noindex, nofollow",
  "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
};
function unavailable(){
  return new Response("This private link is unavailable. Check your latest Job Report.",{status:404,headers});
}
function view(job:ReportJob,preview=false){
  const content=reportInsight(job.insight,true);
  if(!content)return unavailable();
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Career Insight | EOD-HUB</title>
  <main style="max-width:620px;margin:20px auto;padding:0 6px;font:16px/1.45 Arial,sans-serif;color:#153d29">
  <strong>EOD-HUB · THE JOB REPORT</strong>
  ${preview?"<p>Private QA sample · Illustrative only</p>":""}
  <h1 style="font-size:23px;margin:12px 0 4px">${reportEscape(job.title)}</h1>
  ${reportEscape(job.company||"")}${content}</main></html>`,{headers});
}
export async function GET(req:Request){
  const q=new URL(req.url).searchParams;
  // Time-limited synthetic QA example. Never queries a subscriber or a listing.
  if(Date.now()<Date.parse("2026-12-23T00:00:00Z") &&
    reportHash(q.get("preview")||"")==="b6eb34be461b536fb7eab32843321f5a4c8fb44d2703b50beb9fad99572c59da"){
    const sample={
opportunity_overview:"A Property Disposal Specialist helps decide whether government property can be reused, transferred or disposed of. The work can include reconciling inventory records and documenting each transfer.",
why_eod_translates:"If you managed team equipment, you may already have experience tracing missing items, reconciling hand receipts and documenting changes in custody. Those duties can help demonstrate property accountability.",
resume_focus:["Inventory reconciliation and discrepancy reporting","Government property records and custody transfers","Coordination with supply and receiving personnel","Compliance documentation for regulated property"],
resume_translation_examples:[{military_language:"Maintained accountability of EOD team equipment.",civilian_language:"Maintained inventory records for government equipment assigned to a field team."},{military_language:"Coordinated turn-ins with unit supply.",civilian_language:"Coordinated the return of government property to supply personnel."}],
qualification_considerations:[{type:"verify",requirement:"Specialized experience",explanation:"Compare your work with the announcement’s exact grade-level requirements. Equipment accountability alone may not establish experience in property reutilization or disposal."},{type:"verify",requirement:"Education and credentials",explanation:"Check which qualifications are mandatory and which are preferred. This sample has no specific vacancy requirements."}],
experience_considerations:"Use these examples only for duties you performed. Distinguish supporting a transfer from having authority to approve it."};
    return view({id:"sample",title:"Property Disposal Specialist",company:"Defense Logistics Agency",applyUrl:"",insight:sample},true);
  }
  const delivery=q.get("delivery")||"",job=q.get("job")||"";
  if(!z.uuid().safeParse(delivery).success || !z.uuid().safeParse(job).success ||
    !validInsightSignature(delivery,job,q.get("sig")||""))return unavailable();
  const db=reportDb();
  const {data}=await db.from("job_report_deliveries").select("subscriber_id,payload")
    .eq("id",delivery).eq("livemode",process.env.JOB_REPORT_MODE==="live")
    .in("kind",["report","initial"]).in("status",["accepted","delivered"]).maybeSingle();
  if(!data?.subscriber_id)return unavailable();
  const {data:subscriber}=await db.from("job_report_subscribers")
    .select("status,paid_until,cancel_at_period_end,unsubscribed_at,suppressed_at,risk_hold")
    .eq("id",data.subscriber_id).maybeSingle();
  if(!subscriber||!reportEligible(subscriber))return unavailable();
  const listing=(data.payload?.jobs as ReportJob[]|undefined)?.find(item=>item.id===job);
  return listing?view(listing):unavailable();
}
