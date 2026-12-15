import "server-only";
import {createHmac, timingSafeEqual} from "node:crypto";
import {reportOrigin} from "./jobReport";

export function insightSignature(delivery:string, job:string) {
  const secret=process.env.JOB_REPORT_TOKEN_SECRET;
  if (!secret || secret.length<32) throw Error("Missing signing secret");
  return createHmac("sha256",secret).update(JSON.stringify(["career-v1",delivery,job])).digest("hex");
}

export function validInsightSignature(delivery:string,job:string,sig:string){
  return /^[0-9a-f]{64}$/.test(sig) &&
    timingSafeEqual(Buffer.from(sig),Buffer.from(insightSignature(delivery,job)));
}

export function insightLink(delivery:string,job:string){
  const query=new URLSearchParams({delivery,job,sig:insightSignature(delivery,job)});
  return reportOrigin()+"/api/job-report/insight?"+query;
}
