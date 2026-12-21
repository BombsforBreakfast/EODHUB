import { guidance, sections, disclaimer } from "./careerInsight";

function insightFootnote(html: boolean) {
  const note = "* " + disclaimer;
  return html
    ? '<p style="font-size:12px;line-height:1.5;color:#53645b;margin:14px 0 0">' + reportEscape(note) + '</p>'
    : "\n\n" + note;
}

export function reportInsight(value: unknown, html: boolean, standalone = true) {
  if (!value) return "";
  const parsed = guidance.safeParse(value);
  if (!parsed.success) return "";
  const heading = "EOD-HUB CAREER INSIGHT*";
  const note = standalone ? insightFootnote(html) : "";
  const parts = sections(parsed.data);
  if (!html) return "\n\n" + heading + "\n" + parts.map(([title, items]) =>
    title + "\n" + items.join("\n")).join("\n\n") + note;
  const blocks = parts.map(([title, items]) => {
    const label = '<h3 style="font-size:16px;line-height:1.3;margin:14px 0 4px">' + title + '</h3>';
    if (title === "Resume Focus") {
      return label + '<ul style="margin:0;padding:0 0 0 18px">' +
        items.map(item => '<li style="margin:0 0 3px">' + reportEscape(item) + '</li>').join("") + '</ul>';
    }
    return label + items.map(item => '<p style="margin:0 0 8px">' +
      reportEscape(item).replaceAll("\n","<br>").replace(/^Military: /,"<b>Military:</b> ").replace("<br>Civilian: ","<br><b>Civilian:</b> ") +
      '</p>').join("");
  }).join("");
  return '<div style="color:#153d29;margin-top:16px;padding-top:12px;border-top:2px solid #367451;line-height:1.45;overflow-wrap:anywhere">' +
    '<strong style="font-size:13px;letter-spacing:1px">' + heading + '</strong>' + blocks +
    note + '</div>';
}

export const JOB_REPORT_PURPOSE = "eodhub_job_report";
export const JOB_REPORT_PATH = "/promote/job-report";
export const JOB_REPORT_PRICE_CENTS = 199;
export type ReportJob = { id: string; title: string; company?: string; location?: string; payMin?: number; payMax?: number; description?: string; applyUrl: string; source?: string; insight?: unknown; approvedAt?: string };
export type ReportSubscriber = {
  id: string; email: string; livemode: boolean; stripe_customer_id: string | null; stripe_subscription_id: string | null;
  subscription_created: number; status: string; paid_until: string | null; unsubscribed_at: string | null;
  suppressed_at: string | null; risk_hold: boolean; cancel_at_period_end: boolean; initial_prepared: boolean;
  referral_code?: string | null;
  checkout_key: string; checkout_session_id: string | null;
};
export function reportEligible(s: Pick<ReportSubscriber,"status"|"paid_until"|"unsubscribed_at"|"suppressed_at"|"risk_hold"> & {cancel_at_period_end?:boolean}, now=Date.now()) {
  return ["active","past_due","trialing"].includes(s.status) && Date.parse(s.paid_until??"")>now && !s.cancel_at_period_end && !s.unsubscribed_at && !s.suppressed_at && !s.risk_hold;
}
export function reportApplicationUrl(value: string) {
  try { const u=new URL(value); return ["https:","http:"].includes(u.protocol) && !u.username && !u.password ? u.toString() : null; } catch { return null; }
}
export const reportExcerpt = (value="") => value.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim().slice(0,220);
export const reportEscape = (s: string) => s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]!);
export function reportSalary(job: ReportJob) {
  const numbers=[job.payMin,job.payMax].filter((n):n is number=>typeof n==="number" && Number.isFinite(n) && n>0);
  return numbers.length ? [...new Set(numbers)].map(n=>new Intl.NumberFormat("en-US",{maximumFractionDigits:0}).format(n)).join(" – ") : null;
}
export function reportReferralBanner({ code, url }: { code: string; url: string }) {
  const displayCode=code.slice(0,3)+"-"+code.slice(3);
  const invite = "Try the EOD-HUB Job Report free for 7 days, then $1.99/month until canceled. " +
    "I earn a free month if you stay through your first paid month.\n\n" + url +
    "\n\nOr enter my referral code at signup: " + displayCode;
  const mailto = "mailto:?subject=" + encodeURIComponent("Try the EOD-HUB Job Report") +
    "&body=" + encodeURIComponent(invite);
  const link = "color:#15558b;font-weight:600;text-decoration:underline";
  return `<div style="margin:12px 0 16px;padding:12px 14px;background:#edf5ff;border-radius:9px;color:#163d60;font:14px/1.5 Arial,sans-serif">
    <strong>Share the Job Report. Earn a free month.</strong>
    <div style="font-size:13px;margin:3px 0 7px">Friends get 7 days free. Earn a $1.99 credit for each new subscriber who pays $1.99 and stays through their first paid month.</div>
    <a style="${link}" href="${reportEscape(mailto)}">Email a friend</a> &nbsp;·&nbsp;
    <a style="${link}" href="${reportEscape(url)}">Your referral link</a>
    <div style="margin-top:6px;font-size:13px">Or share code <strong style="font:600 14px monospace;letter-spacing:.5px;white-space:nowrap;user-select:all">${reportEscape(displayCode)}</strong></div>
  </div>`;
}

export function reportEmail(jobs: ReportJob[], date: string, manageUrl: string, unsubscribeUrl: string, linkFor?: (id:string)=>string, referral?: {code:string;url:string}) {
  const e=reportEscape;
  const compact = jobs.some(job => job.insight && guidance.safeParse(job.insight).success);
  // Mail clients stripping details or styles receive a compact private link.
  let inlineBudget = Math.max(0, 74000 - jobs.length * 1600);
  const disclosure = (job:ReportJob, html:boolean) => {
    const body = reportInsight(job.insight,html,false);
    if (!body || !linkFor) return body;
    const url = linkFor(job.id);
    if (!html) return "\nView Career Insight*: " + url;
    const fallback = '<a style="display:block;color:#153d29;font-weight:bold;padding:12px 0 2px" href="' + e(url) + '">💡 View Career Insight* ↗</a>';
    const bytes = new TextEncoder().encode(body).length;
    if (bytes > inlineBudget) return fallback;
    inlineBudget -= bytes;
    return '<div style="display:none;max-height:0;overflow:hidden;mso-hide:all" class="ci-expand"><details><summary style="cursor:pointer;font-weight:bold;color:#153d29;padding:12px 0 2px">💡 Career Insight*</summary>' +
      body + '</details></div>' + fallback;
  };
  const styles = compact && linkFor ? '<style>@supports selector(details[open]){.ci-expand:has(>details>summary){display:block!important;max-height:none!important;overflow:visible!important}.ci-expand:has(>details>summary)+a{display:none!important}}</style>' : "";
  const cards=jobs.map(job=>{
    const url=reportApplicationUrl(job.applyUrl); if(!url)return "";
    const salary=reportSalary(job);
    const sourceCredit=job.source==="adzuna"?'<span style="font-size:11px;color:#53645b"> &middot; Source: <a href="https://www.adzuna.com" style="color:#53645b">Adzuna</a></span>':"";
    return `<article style="margin:16px 0;padding:${compact ? "12px 10px" : "20px"};border:1px solid #d8e2dc;border-radius:12px"><h2 style="font-size:19px;margin:0 0 8px">${e(job.title)}</h2><p>${e([job.company,job.location].filter(Boolean).join(" · "))}${sourceCredit}</p>${salary?`<p>Salary: ${e(salary)}</p>`:""}<p style="line-height:1.5">${e(reportExcerpt(job.description))}</p><a href="${e(url)}" style="display:inline-block;background:#153d29;color:#fff;padding:11px 18px;border-radius:7px;text-decoration:none">View listing &amp; apply</a>${disclosure(job,true)}</article>`;
  }).join("");
  return {
    subject:`The Job Report · ${date} · ${jobs.length} new opportunit${jobs.length===1?"y":"ies"}`,
    html:`${styles}<div style="background:#f5f8f6;padding:${compact ? "14px 6px" : "24px 12px"};font-family:Arial,sans-serif;color:#18241d"><main style="max-width:620px;margin:auto"><p style="letter-spacing:2px;font-weight:bold;color:#153d29">EOD-HUB</p><h1 style="font-size:30px${compact ? ";margin:6px 0" : ""}">The Job Report</h1>${referral ? reportReferralBanner(referral) : ""}<p>Newly approved EOD opportunities · ${e(date)}</p>${cards}${compact ? insightFootnote(true) : ""}<footer style="font-size:12px;line-height:1.6;color:#53645b"><p>You subscribed to The Job Report. Expect 4–6 reports most weeks, depending on job availability and review activity. No filler emails.</p><p><a href="${e(manageUrl)}">Manage or cancel subscription</a> · <a href="${e(unsubscribeUrl)}">Unsubscribe &amp; cancel future renewals</a></p><p>EOD-HUB LLC<br>Contact: hello@eod-hub.com</p></footer></main></div>`,
    text:`The Job Report by EOD-HUB\n${date}\n\n${referral?`Share the Job Report. Earn a free month.\nFriends get 7 days free. Earn a $1.99 credit for each new subscriber who pays $1.99 and stays through their first paid month.\nYour referral link: ${referral.url}\nYour code: ${referral.code.slice(0,3)}-${referral.code.slice(3)}\n\n`:""}${jobs.map(j=>`${j.title}\n${[j.company,j.location].filter(Boolean).join(" · ")}${reportSalary(j)?`\nSalary: ${reportSalary(j)}`:""}\n${reportExcerpt(j.description)}\n${j.applyUrl}${j.source==="adzuna"?"\nSource: Adzuna — https://www.adzuna.com":""}${disclosure(j,false)}`).join("\n\n")}${compact ? insightFootnote(false) : ""}\n\nManage or cancel: ${manageUrl}\nUnsubscribe and cancel future renewals: ${unsubscribeUrl}\nEOD-HUB LLC\nContact: hello@eod-hub.com`,
  };
}
const REPORT_HOUR_ET = 7;
/** Latest 7 a.m. Eastern cutoff, including DST. Repeated sweeps catch delayed runs. */
export function reportCutoff(now=new Date()) {
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"}).formatToParts(now);
  const value=(type:string)=>parts.find(p=>p.type===type)!.value;
  const date=new Date(`${value("year")}-${value("month")}-${value("day")}T12:00:00Z`);
  if(Number(value("hour"))<REPORT_HOUR_ET)date.setUTCDate(date.getUTCDate()-1);
  const day=date.toISOString().slice(0,10);
  const noon=new Date(`${day}T19:00:00Z`);
  const hour=Number(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"2-digit",hourCycle:"h23"}).format(noon));
  return new Date(noon.getTime()+(REPORT_HOUR_ET-hour)*3600000);
}
