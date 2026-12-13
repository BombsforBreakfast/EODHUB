export type Advance = {
  attempt: string;
  subscription: string;
  customer: string;
  start: string;
  end: string;
  amount: number;
  plan: "monthly" | "annual";
  ids: string[];
  previous: string[];
  session?: string;
  created: number;
};
export type AdvanceFields = { advance_pending?: Advance | null; advance_paid?: Advance | null };

export function inAdvanceWindow(end: string | null, now = Date.now()) {
  const left = Date.parse(end ?? "") - now;
  return left > 0 && left <= 7 * 86400000;
}

// Clamp the day at month end, including Feb 29 on annual plans.
export function nextTermEnd(start: string, plan: Advance["plan"]) {
  const date = new Date(start);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + (plan === "annual" ? 12 : 1), 1);
  const last = new Date(date);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, last.getUTCDate()));
  return date.toISOString();
}

export function canAdvance(row: {
  auto_renew: boolean; payment_status: string; paid_until: string | null;
  stripe_subscription_id: string | null; billing_hold_until?: string | null;
  risk_hold_until?: string | null; delisted_at?: string | null;
}, now = Date.now()) {
  return !row.auto_renew && !row.billing_hold_until && !row.risk_hold_until && !row.delisted_at &&
    !!row.stripe_subscription_id && ["active", "canceled"].includes(row.payment_status) &&
    inAdvanceWindow(row.paid_until, now);
}
