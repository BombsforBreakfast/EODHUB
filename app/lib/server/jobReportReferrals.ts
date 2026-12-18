import "server-only";
import type Stripe from "stripe";
import { JOB_REPORT_PRICE_CENTS as cents, JOB_REPORT_PURPOSE, type ReportSubscriber } from "../jobReport";
import { checkReportDb, reportSubscriber, stripeId, type ReportContext } from "./jobReport";

type Reward = {
  referred: string; referrer: string; subscription: string; invoice: string;
  due_at: string; state: "waiting" | "issuing";
};

export function firstPaidPeriod(invoice: Stripe.Invoice, trialEnd: number) {
  const line = invoice.lines?.data.find(l =>
    l.period.start === trialEnd && l.period.end > trialEnd && l.amount === cents &&
    l.pricing?.type === "price_details" && stripeId(l.pricing.price_details?.price) === process.env.STRIPE_JOB_REPORT_PRICE_ID);
  if (!line || !invoice.id || invoice.status !== "paid" || invoice.currency !== "usd" ||
      invoice.amount_paid !== cents || invoice.subtotal !== cents || invoice.amount_remaining !== 0 ||
      invoice.billing_reason !== "subscription_cycle" || invoice.pre_payment_credit_notes_amount ||
      invoice.post_payment_credit_notes_amount || invoice.starting_balance) return null;
  return new Date(line.period.end * 1000).toISOString();
}

export async function recordReferral(ctx:ReportContext, who:ReportSubscriber, sub:Stripe.Subscription, invoice:Stripe.Invoice) {
  const code = sub.metadata.report_referral;
  if (!code || !sub.trial_end || code === who.referral_code || sub.id !== who.stripe_subscription_id ||
      stripeId(invoice.parent?.subscription_details?.subscription) !== sub.id) return;
  const due = firstPaidPeriod(invoice,sub.trial_end);
  if (!due) return;
  const ref = await ctx.db.from("job_report_subscribers").select("id,email,stripe_customer_id")
    .eq("livemode",ctx.live).eq("referral_code",code).maybeSingle();
  checkReportDb(ref.error);
  if (!ref.data || ref.data.id === who.id || ref.data.email === who.email ||
      !ref.data.stripe_customer_id || ref.data.stripe_customer_id === who.stripe_customer_id) return;
  const result = await ctx.db.from("job_report_referrals").upsert({
    referred:who.id,referrer:ref.data.id,subscription:sub.id,invoice:invoice.id,
    livemode:ctx.live,due_at:due,next_check:due,
  },{onConflict:"referred",ignoreDuplicates:true});
  checkReportDb(result.error);
}

export async function issueReward(ctx:ReportContext, row:Reward) {
  if (!(Date.parse(row.due_at) <= Date.now())) return;
  const [friend,ref] = await Promise.all([reportSubscriber(ctx,row.referred), reportSubscriber(ctx,row.referrer)]);
  if (!friend || !ref?.stripe_customer_id || friend.id === ref.id ||
      ref.stripe_customer_id === friend.stripe_customer_id) throw Error("Invalid reward ownership");
  const customerId = ref.stripe_customer_id;
  const customer = await ctx.stripe.customers.retrieve(customerId);
  if (customer.deleted || customer.livemode !== ctx.live || customer.metadata.purpose !== JOB_REPORT_PURPOSE ||
      customer.metadata.job_report_subscriber_id !== ref.id) throw Error("Invalid referral customer");
  async function save(fields:Record<string,unknown>) {
    const r = await ctx.db.from("job_report_referrals").update(fields).eq("referred",row.referred)
      .eq("livemode",ctx.live).in("state",["waiting","issuing"]);
    checkReportDb(r.error);
  }
  const finish = (credit_id:string) => save({state:"credited",credit_id,credited_at:new Date().toISOString()});
  // After a crash, reconcile Stripe even beyond its idempotency retention window.
  if (row.state === "issuing") {
    for await (const tx of ctx.stripe.customers.listBalanceTransactions(customerId,{limit:100})) {
      if (tx.metadata?.report_reward === row.invoice && tx.amount === -cents && tx.currency === "usd") return finish(tx.id);
    }
  }
  const [sub,invoice] = await Promise.all([ctx.stripe.subscriptions.retrieve(row.subscription),ctx.stripe.invoices.retrieve(row.invoice)]);
  if (sub.livemode !== ctx.live || sub.metadata.purpose !== JOB_REPORT_PURPOSE ||
      sub.metadata.job_report_subscriber_id !== friend.id || stripeId(sub.customer) !== friend.stripe_customer_id ||
      sub.metadata.report_referral !== ref.referral_code || stripeId(invoice.parent?.subscription_details?.subscription)!==sub.id ||
      stripeId(invoice.customer)!==friend.stripe_customer_id) throw Error("Invalid referred subscription");
  if (!sub.trial_end || firstPaidPeriod(invoice,sub.trial_end) !== new Date(row.due_at).toISOString() ||
      friend.stripe_subscription_id !== sub.id || friend.unsubscribed_at || sub.cancel_at_period_end || sub.cancel_at ||
      ["canceled","incomplete_expired"].includes(sub.status)) return save({state:"ineligible"});
  if (friend.risk_hold || ref.risk_hold || friend.suppressed_at || ref.suppressed_at || sub.status !== "active" || sub.pause_collection) {
    return save({next_check:new Date(Date.now()+86400000).toISOString()});
  }
  // Confirm actual charge settlement. A zero-dollar trial or balance-funded invoice never qualifies.
  let settled = false;
  for await (const payment of ctx.stripe.invoicePayments.list({invoice:row.invoice,status:"paid",limit:100})) {
    const intent=stripeId(payment.payment.payment_intent);
    if (!intent || payment.amount_paid!==cents) continue;
    const charges=await ctx.stripe.charges.list({payment_intent:intent,limit:100});
    settled=charges.data.some(c=>c.paid && c.captured && c.amount_captured===cents && c.currency==="usd" &&
      stripeId(c.customer)===friend.stripe_customer_id && !c.disputed && !c.amount_refunded);
    if(settled)break;
  }
  if(!settled)return save({state:"ineligible"});
  await save({state:"issuing"});
  const credit = await ctx.stripe.customers.createBalanceTransaction(customerId,{
    amount:-cents,currency:"usd",description:"One free month of The Job Report",
    metadata:{report_reward:row.invoice,purpose:JOB_REPORT_PURPOSE},
  },{idempotencyKey:"report-reward:"+row.invoice});
  await finish(credit.id);
}

export async function rewardSweep(ctx:ReportContext) {
  const batch=await ctx.db.rpc("job_report_claim_rewards",{p_live:ctx.live});
  checkReportDb(batch.error);
  for (const reward of batch.data??[]) {
    try {await issueReward(ctx,reward);}
    catch {console.error("Job Report referral requires retry",reward.invoice);}
  }
}
