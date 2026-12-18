import ReportForm from "../ReportForm";
import styles from "../job-report.module.css";
export const dynamic="force-dynamic";
export default async function ManageReportPage({searchParams}:{searchParams:Promise<{token?:string}>}) {
  const {token}=await searchParams;
  return <main className={styles.content}><section className={`${styles.single} ${styles.card}`}><h1>Manage your Job Report</h1><p>Cancel anytime, update your payment method, or view invoices. Cancellation stops reports immediately. Cancel during your trial to avoid the first charge. No EOD-HUB account required. This changes only The Job Report.</p>{token?<><form className={styles.form} action="/api/job-report/portal" method="post"><input type="hidden" name="token" value={token}/><button type="submit">Open secure billing management</button></form><p className={styles.notice}>Management links are private, single use, and valid for one hour.</p></>:null}<h2>{token?"Need a fresh link?":"Get a private management link"}</h2><ReportForm manage/><p className={styles.notice}>Questions? <a href="mailto:hello@eod-hub.com">hello@eod-hub.com</a></p></section></main>;
}
