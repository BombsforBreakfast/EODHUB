"use client";
import { useState } from "react";
import styles from "../job-report.module.css";
export default function Unsubscribe({token}:{token:string}) {
  const [message,setMessage]=useState(""),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
  return <><p>Cancel now to stop Job Report emails immediately. If you are still in your free trial, cancel before it ends to avoid the first $1.99 charge. This does not affect membership, Rentals, or other EOD-HUB services.</p><button className={styles.action} disabled={busy||done} onClick={async()=>{setBusy(true);try{const response=await fetch(`/api/job-report/unsubscribe?token=${encodeURIComponent(token)}`,{method:"POST"});const body=await response.json();setMessage(body.message??body.error);setDone(response.ok&&body.ok===true);}catch{setMessage("Please retry or contact hello@eod-hub.com.");}finally{setBusy(false);}}}>{busy?"Stopping emails…":"Cancel subscription and stop reports"}</button>{message?<p role="status">{message}</p>:null}</>;
}
