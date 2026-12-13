import "server-only";
import { OWNER_ADMIN_EMAIL } from "../ownerAdminAccess";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canAdvance, nextTermEnd, type Advance } from "./advance";
import { BUNDLE_PATH, bundleQuote, type RentalBundle } from "./bundle";
import { RENTAL_PORTAL, planAmount, type PropertyRow } from "./provider";
import { rentalAutomaticTax, rentalStripe } from "./billing.server";
import { billingDate, billingMoney } from "./billing-lifecycle";
import { queueBillingEmail, resolveBillingCases } from "./billing-notifications.server";
import { RentalError, checkDb } from "./portal.server";

type Listing = RentalBundle | PropertyRow;
const table = (row: Listing) => "listing_ids" in row ? "rental_legacy_bundles" : "rental_properties";
const path = (row: Listing) => "listing_ids" in row ? BUNDLE_PATH : RENTAL_PORTAL;
const subject = "rental_advance";
const owner = (value: string | { id: string } | null) => typeof value === "string" ? value : value?.id;

export async function startAdvance(db: SupabaseClient, row: Listing, customer: string, origin: string,
  plan: Advance["plan"], ids: string[], stripe = rentalStripe()) {
  const bundle = "listing_ids" in row;
  if (!customer || !canAdvance(row) || !row.paid_until || !row.stripe_subscription_id ||
      (bundle ? row.checkout_pending : !row.published || row.setup_order_id || row.review_status !== "approved")) {
    throw new RentalError("This property is not ready for advance payment. Refresh to review your billing.", 409);
  }
  if (!bundle && (plan !== row.plan || ids.length !== 1 || ids[0] !== row.id)) throw new RentalError("Invalid listing plan.");
  const amount = bundle ? bundleQuote(row, ids)[plan].total : planAmount(row.plan);
  const subscription = await stripe.subscriptions.retrieve(row.stripe_subscription_id);
  if (owner(subscription.customer) !== customer || subscription.pause_collection ||
      (bundle ? subscription.metadata.rental_bundle_id !== row.id : subscription.metadata.rental_property_id !== row.id) ||
      !(subscription.status === "canceled" || (subscription.status === "active" && subscription.cancel_at_period_end)) ||
      subscription.items.data.some(item => item.current_period_end * 1000 > Date.parse(row.paid_until!))) {
    throw new RentalError("Your current subscription may still renew. Check Manage billing before paying.", 409);
  }
  const tax = await rentalAutomaticTax(stripe);
  const pending: Advance = row.advance_pending ?? {
    attempt: randomUUID(), customer, subscription: subscription.id, amount, start: row.paid_until,
    end: nextTermEnd(row.paid_until, plan), plan, ids, previous: bundle ? row.listing_ids : ids, created: Date.now()
  };
  if (row.advance_pending) {
    if (pending.session) {
      const session = await stripe.checkout.sessions.retrieve(pending.session);
      if (session.status !== "open") {
        await settleAdvance(db, session, stripe);
        throw new RentalError("Checkout changed. Refresh to check your paid dates before paying again.", 409);
      }
      if (pending.plan === plan && JSON.stringify(ids) === JSON.stringify(pending.ids)) return session.url;
      throw new RentalError("Cancel your unfinished checkout before changing properties.", 409);
    }
    if (Date.now() - pending.created > 3600000 || pending.plan !== plan || JSON.stringify(ids) !== JSON.stringify(pending.ids))
      throw new RentalError("Your checkout is being prepared. Retry the same selection or contact support.", 409);
  } else {
    const claim = await db.from(table(row)).update({ advance_pending: pending }).eq("id", row.id)
      .eq("stripe_subscription_id", subscription.id).eq("paid_until", row.paid_until).eq("auto_renew", false)
      .is("advance_pending", null).select("id");
    checkDb(claim.error);
    if (!claim.data?.length) throw new RentalError("Your billing changed. Refresh and retry.", 409);
  }
  const metadata = { billing_subject: subject, attempt: pending.attempt, listing: row.id,
    previous_subscription: subscription.id, kind: bundle ? "bundle" : "property" };
  const description = (bundle ? ids.join(", ") : row.published!.address) +
    " • " + billingDate(pending.start) + " to " + billingDate(pending.end);
  const session = await stripe.checkout.sessions.create({
    mode: "payment", customer, metadata, payment_intent_data: { metadata },
    invoice_creation: { enabled: true, invoice_data: { metadata } },
    automatic_tax: tax, billing_address_collection: "required", customer_update: {address:"auto"},
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: amount, tax_behavior: "exclusive",
      product_data: { name: "EOD-HUB rental renewal • " + plan, description, tax_code: "txcd_10701000" } } }],
    custom_text: { submit: { message: "One payment for the next term. No automatic renewal or social campaign." } },
    success_url: origin + path(row) + "?advance={CHECKOUT_SESSION_ID}&listing=" + row.id,
    cancel_url: origin + path(row), expires_at: Math.floor(pending.created/1000) + 7200
  }, { idempotencyKey: "listing-advance-" + pending.attempt });
  checkDb((await db.from(table(row)).update({ advance_pending: { ...pending, session: session.id } })
    .eq("id", row.id).eq("advance_pending->>attempt", pending.attempt)).error);
  return session.url;
}

export async function settleAdvance(db: SupabaseClient, session: Stripe.Checkout.Session, stripe: Stripe) {
  const m = session.metadata;
  if (m?.billing_subject !== subject) return false;
  const bundle = m.kind === "bundle";
  const result = await db.from(bundle ? "rental_legacy_bundles" : "rental_properties")
    .select("*").eq("id", m.listing).single();
  checkDb(result.error);
  const row = result.data as Listing;
  const done = row.advance_paid?.attempt === m.attempt;
  const a = done ? row.advance_paid : row.advance_pending;
  if (!a || a.attempt !== m.attempt) return true;
  if (owner(session.customer) !== a.customer || session.mode !== "payment" || (a.session && a.session !== session.id))
    throw new RentalError("Renewal ownership mismatch.", 403);
  const update = (patch: Record<string,unknown>) => db.from(table(row)).update(patch)
    .eq("id",row.id).eq("advance_pending->>attempt",a.attempt);
  if (session.status === "expired" || session.status === "complete" && session.payment_status === "unpaid" &&
      session.payment_intent && (await stripe.paymentIntents.retrieve(owner(session.payment_intent)!)).status === "canceled") {
    checkDb((await update({advance_pending:null})).error);
    return true;
  }
  if (session.status !== "complete" || session.payment_status !== "paid") return true;
  const expected = "listing_ids" in row ? bundleQuote(row,a.ids)[a.plan].total : planAmount(a.plan);
  if (session.currency !== "usd" || session.amount_subtotal !== expected || expected !== a.amount ||
      a.end !== nextTermEnd(a.start,a.plan)) throw new RentalError("Renewal price mismatch.",409);
  if (!done) {
    const patch = {advance_paid:{...a,session:session.id},advance_pending:null,paid_until:a.end,
      ...(bundle ? {listing_ids:a.ids,checkout_listing_ids:a.ids,plan:a.plan,checkout_plan:a.plan} : {grace_until:null})};
    const paid = await update(patch).eq("paid_until",a.start).eq("stripe_subscription_id",a.subscription)
      .eq("auto_renew",false).select("id");
    checkDb(paid.error);
    if (!paid.data?.length) throw new RentalError("Payment requires renewal reconciliation.",409);
  }
  let email: string;
  if ("listing_ids" in row) email=row.email;
  else {
    if (row.delisted_at) {
      await queueBillingEmail(db,"late-advance:"+session.id,OWNER_ADMIN_EMAIL,"Rental payment after delisting","Review payment "+session.id+" for "+row.id+" before any refund.","https://eod-hub.com/admin");
      return true;
    }
    const provider = await db.from("rental_providers").select("email").eq("user_id",row.provider_id).single();
    checkDb(provider.error); email=provider.data!.email;
    if(Date.parse(a.end)>Date.now()&&a.subscription===row.stripe_subscription_id)await resolveBillingCases(db,row.id,["term_ended"],"Next listing term paid.");
  }
  await queueBillingEmail(db,"advance:"+session.id,email,"Rental renewal paid",
    "Payment received for "+a.ids.length+" listing(s). "+billingMoney(session.amount_total ?? a.amount)+
    " covers "+billingDate(a.start)+" to "+billingDate(a.end)+". Automatic renewal remains off. No payment is due at the old expiration date.",
    "https://eod-hub.com"+path(row));
  return true;
}

export async function checkAdvance(db: SupabaseClient, row: Listing, cancel=false, stripe=rentalStripe()) {
  const id = row.advance_pending?.session;
  if (!id) throw new RentalError("Refresh to check your latest payment.",409);
  let session = await stripe.checkout.sessions.retrieve(id);
  if (cancel && session.status === "open") session = await stripe.checkout.sessions.expire(id);
  await settleAdvance(db,session,stripe);
  return session.status === "open" ? session.url : null;
}


// Recover abandoned Checkout redirects and delayed webhooks using the same payment checks.
export async function reconcileAdvances(db: SupabaseClient) {
  for (const name of ["rental_properties","rental_legacy_bundles"]) {
    const result=await db.from(name).select("*").not("advance_pending","is",null).limit(100);
    checkDb(result.error);
    for(const row of (result.data??[]) as Listing[]){
      const attempt=row.advance_pending;
      if(!attempt)continue;
      try {
        if(attempt.session) {
          await checkAdvance(db,row);
        } else if(Date.now()-attempt.created>600000) {
          const stripe=rentalStripe();
          let found=false;
          for await(const session of stripe.checkout.sessions.list({customer:attempt.customer,
            created:{gte:Math.floor(attempt.created/1000)-60},limit:100})){
            if(session.metadata?.attempt!==attempt.attempt)continue;
            found=true;
            if(session.status==="open"){
              checkDb((await db.from(name).update({advance_pending:{...attempt,session:session.id}})
                .eq("id",row.id).eq("advance_pending->>attempt",attempt.attempt)).error);
            }else await settleAdvance(db,session,stripe);
            break;
          }
          if(!found && Date.now()-attempt.created>7200000)checkDb((await db.from(name).update({advance_pending:null})
            .eq("id",row.id).eq("advance_pending->>attempt",attempt.attempt)).error);
        }
      }catch{
        await queueBillingEmail(db,"advance-review:"+attempt.attempt,OWNER_ADMIN_EMAIL,"Check a rental renewal",
          "Check Stripe and the payment record for "+row.id+" before collecting another payment.","https://eod-hub.com/admin");
      }
    }
  }
}
