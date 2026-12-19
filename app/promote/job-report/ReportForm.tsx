"use client";
import { useState, type FormEvent } from "react";
import { Capacitor } from "@capacitor/core";
import styles from "./job-report.module.css";
export default function ReportForm({manage=false,referral=""}:{manage?:boolean;referral?:string}) {
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const [code,setCode]=useState(referral);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy)return;
    if(Capacitor.isNativePlatform()){setMessage("Open eod-hub.com in your browser to subscribe or manage billing.");return;}
    if(!manage && code.trim() && (code.length>32 || !/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/i.test(code.replace(/[\s-]/g,"")))){setMessage("Check your 6-character referral code or clear it to continue.");return;}
    const fields=new FormData(event.currentTarget);const email=String(fields.get("email")??"");setBusy(true);setMessage("");
    try {
      const response=await fetch(`/api/job-report/${manage?"manage":"checkout"}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,referral:fields.get("referral")??""})});
      const body=await response.json();
      if(!response.ok)throw Error(body.error??"Please retry.");
      if(body.url){window.location.assign(body.url);return;}
      setMessage(body.manage?"You already have a subscription or checkout in progress. A private management link has been emailed to you.":body.message);
    } catch(error){setMessage(error instanceof Error?error.message:"Please retry.");}finally{setBusy(false);}
  }
  return <form className={styles.form} onSubmit={submit}>
    <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" /></label>
    {!manage&&<label>Referral code (optional)
      <input name="referral" value={code} onChange={e=>setCode(e.target.value)}
        maxLength={33} autoComplete="off" autoCapitalize="characters" spellCheck={false}
        aria-describedby="referral-help" placeholder="K7M-4TX" />
      <span id="referral-help" className={styles.notice}>
        {referral && referral===code ? "Filled in from your referral link. You can change or clear it." :
          "Use the 6-character code your friend shared with you."}
      </span>
    </label>}
    <button type="submit" disabled={busy}>{busy?"Please wait…":manage?"Email me a management link":"Continue to subscription checkout"}</button>
    {!manage?<span className={styles.notice}>Card required. New subscribers pay $0 today. Cancel before the 7-day trial ends to avoid the first charge. Returning subscribers pay $1.99 today. Your subscription renews automatically at $1.99 per month until canceled. A referring subscriber earns a free month if you pay $1.99 and stay subscribed through your first paid month. By subscribing, you agree to receive The Job Report by email. Cancel future renewals through the emailed management link.</span>:null}
    {message?<p className={styles.status} role="status">{message}</p>:null}
  </form>;
}
