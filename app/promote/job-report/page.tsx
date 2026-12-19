import type { Metadata } from "next";
import Link from "next/link";
import ReportForm from "./ReportForm";
import styles from "./job-report.module.css";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"The Job Report by EOD-HUB",description:"Newly approved EOD job opportunities by email. Expect 4–6 reports most weeks. 7 days free for new subscribers, then $1.99/month. No EOD-HUB account required."};
export default async function JobReportPage({searchParams}:{searchParams:Promise<{ref?:string}>}) {
  const {ref}=await searchParams;
  const published = process.env.CAREER_INSIGHTS_PUBLIC === "true";
  return <main className={styles.content}>
    <section className={styles.hero}>
      <div><p className={styles.eyebrow}><span className={styles.liveDot} /> OPPORTUNITIES FOR THE EOD COMMUNITY</p>{published ? <><h1>Discover careers<br/><span>beyond traditional EOD.</span></h1><p className={styles.intro}>Get EOD openings and civilian roles you might overlook delivered to your inbox. See how your military experience could fit the work and what to emphasize on your resume.</p></> : <><h1>Your next opportunity.<br/><span>In your inbox.</span></h1><p className={styles.intro}>Newly approved EOD job opportunities, delivered straight to your email. Spend less time checking job boards and more time finding your next role.</p></>}
      <ul className={styles.features}>{published && <li><strong>EOD-HUB Career Insights on selected jobs.</strong><br/>Compare military and civilian resume examples, identify relevant skills and check for qualification gaps.</li>}<li><strong>Expect 4–6 reports most weeks.</strong><br/>Timing depends on job availability and review activity.</li><li><strong>No filler emails.</strong><br/>Reports go out only when newly approved opportunities are available.</li><li><strong>Go straight to the original listing.</strong><br/>Review the details and apply through USAJOBS, Adzuna, ReliefWeb, or the original source.</li><li><strong>No EOD-HUB account needed.</strong><br/>This email subscription is separate from EOD-HUB membership and access.</li></ul></div>
      <aside className={styles.card}><p className={styles.eyebrow}>THE JOB REPORT</p><div className={styles.price}>7 days free</div><p><strong>New subscribers then pay $1.99 USD per month.</strong></p><p>Your first report includes that day’s approved jobs and is sent when your subscription starts, when jobs are available. Daily reports are scheduled for 8:00 a.m. Eastern Time when newly approved jobs are available. Jobs approved after the morning cutoff may be sent in a later update.</p><ReportForm referral={typeof ref==="string"?ref.trim().slice(0,33):""}/><p className={styles.notice}>Already subscribed? <Link href="/promote/job-report/manage">Manage or cancel here.</Link></p></aside>
    </section>
    <p className={styles.legal}>Listings are supplied by their original sources. Availability and application requirements can change; verify details with the listing provider. We do not guarantee employment or a fixed number of jobs. Cancel anytime to stop reports immediately and prevent future charges. Cancellation does not automatically create a prorated refund.</p>
  </main>;
}
