"use client";

export const dynamic = "force-dynamic";

import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { InsightPanel, UpcomingInsights, useInsights } from "../components/admin/CareerInsights";
import { supabase } from "../lib/lib/supabaseClient";
import NavBar from "../components/NavBar";
import NativeDesktopOnlyGate from "../components/native/NativeDesktopOnlyGate";
import { useAuth } from "../lib/auth/AuthProvider";
import { isOwnerAdmin } from "../lib/ownerAdminAccess";
import { isNativeApp } from "../lib/native/isNativeApp";
import { downloadCsvFile } from "../lib/native/downloadCsvFile";
import { useTheme } from "../lib/ThemeContext";
import {
  fetchAdminPendingBreakdown,
  formatNavBadgeCount,
  sumAdminPending,
} from "../lib/adminPendingCounts";
import { matchesAdminUserSearch } from "../lib/adminUserSearch";
import { FLAG_CATEGORY_LABELS, type FlagCategory } from "../lib/flagCategories";
import { BizListingTagsField } from "../components/biz/BizListingTagsField";
import { BizListingTagChips } from "../components/biz/BizListingTagChips";
import { AdminScrapbookReview } from "../components/admin/AdminScrapbookReview";
import { EventCalendarCard } from "../components/events/EventCalendarCard";
import { EventDetailPanel } from "../components/events/EventDetailPanel";
import JobFacetEditor from "../components/jobs/JobFacetEditor";
import JobGoldLabels from "../components/jobs/JobGoldLabels";
import JobHighlightEditor from "../components/jobs/JobHighlightEditor";
import {goldCardStyle} from "../lib/jobHighlights";
import JobReviewPreferencesPanel from "../components/admin/JobReviewPreferencesPanel";
import { parseFacetOverrides, type JobFacetOverrides } from "../lib/jobFacets";
import AdminRentalsPanel from "../components/admin/AdminRentalsPanel";
import PortalAccessAdmin from "../components/admin/PortalAccessAdmin";
import AdminPushCampaignsPanel from "../components/admin/AdminPushCampaignsPanel";
import AdminCircuitPanel from "../components/admin/AdminCircuitPanel";
import SupabaseUsagePanel from "../components/admin/SupabaseUsagePanel";
import TrafficByHourChart from "../components/admin/TrafficByHourChart";
import EmployerPostJobModal from "../components/EmployerPostJobModal";
import type { TrafficByHourSummary } from "../lib/analyticsTrafficByHour";
import { usePageTracking } from "../hooks/usePageTracking";
import { useRequireFullAccess } from "../hooks/useRequireFullAccess";
import { PAGE_TRACKING } from "../lib/pageTrackingPaths";
import { MemorialScrapbookPreview } from "../components/memorial/scrapbook";
import { coerceTagsFromDb, normalizeBizTagsInput } from "../lib/bizListingTags";
import {
  blocksSignupApproval,
  hasRequiredSignupNames,
  isGrandfatheredSignupProfile,
  signupProfileMissingFields,
} from "@/app/lib/profileCompleteness";
import { membershipCountryName } from "@/app/lib/membershipCountries";
import {
  MEMORIAL_HMA_COLOR,
  MEMORIAL_JOINT_PURPLE,
  MEMORIAL_LEO_COLOR,
  MEMORIAL_MILITARY_COLOR,
  memorialTheme,
  memorialThemeOpts,
} from "../components/memorial/memorialModalShared";
import {
  INTERNATIONAL_MEMORIAL_CATEGORIES,
  INTERNATIONAL_MEMORIAL_COUNTRIES,
  US_MEMORIAL_CATEGORIES,
  memorialAffiliationText,
  memorialCategoryLabel,
  normalizeMemorialCategory,
  validateInternationalMemorialInput,
  type MemorialCategory,
  type MemorialPath,
  type MemorialVerificationStatus,
} from "../lib/memorialInternational";
import { MEMORIAL_MILITARY_SERVICE_OPTIONS } from "../lib/serviceBranchVisual";
import { displayListingTitle, LEMON_LOT_CATEGORIES, type MarketplaceListingRow } from "../lib/lemonLot";
import { prepareImageUploadFile, prepareNewsThumbnailUploadFile } from "../lib/prepareUploadFile";
import { validateImagePick } from "../lib/uploadLimits";
import { fetchUrlPreview } from "../lib/fetchUrlPreview";
import { httpsAssetUrl, type UrlPreview } from "../lib/urlPreview";
import { sanitizeRumintOgDescription } from "../lib/sanitizeRumintOgDescription";

// Lazy-loaded — only loaded when the admin opens the Failed Auth tab.
const FailedAuthPanel = lazy(() => import("../components/admin/FailedAuthPanel"));

import type {
  StaleFlagApiResponse,
  StaleFlagJobGroup,
} from "../api/admin/jobs/stale-flags/route";

const STALE_FLAG_REASON_LABELS: Record<string, string> = {
  dead_link: "Broken link",
  expired: "Expired",
  position_filled: "Position filled",
  incorrect_info: "Incorrect info",
  other: "Other",
};

type BusinessListing = {
  id: string;
  created_at: string;
  business_name: string | null;
  website_url: string;
  custom_blurb: string | null;
  poc_name?: string | null;
  phone_number?: string | null;
  contact_email?: string | null;
  city_state?: string | null;
  og_title: string | null;
  og_description: string | null;
  og_image: string | null;
  og_site_name: string | null;
  is_approved: boolean;
  is_featured: boolean;
  tags?: string[] | null;
  listing_type?: string | null;
  managed_by_user_id?: string | null;
};

type BizListingClaimPending = {
  id: string;
  listing_id: string;
  claimant_user_id: string;
  created_at: string;
  listing_label: string;
  claimant_label: string;
};

type BusinessOrgAdminPage = {
  id: string;
  owner_user_id: string;
  business_name: string;
  description: string;
  business_email: string;
  linked_account_email: string;
  logo_url: string;
  website_url: string | null;
  location: string | null;
  verification_status: string;
  subscription_status: string;
  is_active: boolean;
  created_at: string;
  owner_auth_email: string | null;
  linked_email_matches_account: boolean;
};

type BusinessOrgListedPage = {
  id: string;
  business_name: string;
  description: string;
  business_email: string;
  linked_account_email: string;
  logo_url: string;
  website_url: string | null;
  location: string | null;
  page_type: string | null;
  verification_status: string;
  subscription_status: string;
  is_active: boolean;
  created_at: string;
};

type BusinessOrgAdminClaim = {
  id: string;
  business_listing_id: string;
  business_org_page_id: string;
  requested_by: string;
  status: string;
  created_at: string;
  business_listings:
    | { business_name: string | null; og_title: string | null; website_url: string | null }
    | { business_name: string | null; og_title: string | null; website_url: string | null }[]
    | null;
  business_organization_pages:
    | { business_name: string | null; business_email: string | null; linked_account_email: string | null; logo_url: string | null }
    | { business_name: string | null; business_email: string | null; linked_account_email: string | null; logo_url: string | null }[]
    | null;
};

type JobImportMetadata = {
  matched_keywords?: string[];
  matched_queries?: string[];
  strong_match?: boolean;
  source_url?: string | null;
  deadline?: string | null;
  posted_at?: string | null;
  organization?: string | null;
  countries?: string[];
};

type Job = import("../lib/jobHighlights").JobGold & {
  job_intake_reviews?: {reason:string};
  review_priority?: { score: number; band: "high" | "possible" | "low"; reasons: string[]; matchedKeywords: string[] };
  filter_overrides?: JobFacetOverrides;
  id: string;
  created_at: string | null;
  title: string | null;
  company_name: string | null;
  location: string | null;
  category: string | null;
  description: string | null;
  og_description?: string | null;
  apply_url: string | null;
  pay_min?: number | null;
  pay_max?: number | null;
  clearance?: string | null;
  is_approved: boolean | null;
  source_type: string | null;
  reliefweb_job_id?: string | null;
  relevance_score?: number | null;
  import_metadata?: JobImportMetadata | null;
};

type JobEdit = {
  filter_overrides: JobFacetOverrides;
  id: string;
  title: string;
  company_name: string;
  location: string;
  category: string;
  description: string;
  apply_url: string;
  pay_min: string;
  pay_max: string;
  clearance: string;
};

function formatJobSourceBadge(sourceType: string | null): string {
  if (!sourceType) return "community";
  if (sourceType.toLowerCase() === "reliefweb") return "ReliefWeb";
  if (sourceType.toLowerCase() === "usajobs") return "USAJOBS";
  if (sourceType.toLowerCase() === "adzuna") return "Adzuna";
  return sourceType;
}

type UserProfile = {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  display_name: string | null;
  /** Mirrored from Auth / onboarding for admin + Table Editor visibility (after migration). */
  name?: string | null;
  email: string | null;
  company_name?: string | null;
  account_type?: string | null;
  is_pure_admin?: boolean | null;
  role: string | null;
  service: string | null;
  country?: string | null;
  has_eod_cert?: boolean;
  eod_cert_file_name?: string | null;
  verification_status: string | null;
  email_verified?: boolean | null;
  admin_verified?: boolean | null;
  is_approved?: boolean | null;
  is_admin: boolean | null;
  is_employer: boolean | null;
  employer_verified: boolean | null;
  created_at: string | null;
  community_flag_count?: number | null;
  signup_incomplete?: boolean;
  onboarding_started_incomplete?: boolean;
};

function adminUserDisplayName(u: UserProfile): string {
  if (u.is_employer || u.account_type === "employer") {
    const company = u.company_name?.trim();
    const contact = `${u.first_name || ""} ${u.last_name || ""}`.trim();
    if (company && contact) return `${company} (${contact})`;
    if (company) return company;
  }
  return (
    u.display_name ||
    u.name ||
    `${u.first_name || ""} ${u.last_name || ""}`.trim() ||
    "Unnamed User"
  );
}

type UserStatusFilter = "all" | "pending" | "onboarding" | "verified" | "unverified" | "denied";

function hasAdminVerification(u: UserProfile): boolean {
  return (
    u.verification_status === "verified" ||
    u.admin_verified === true ||
    u.is_approved === true ||
    u.is_pure_admin === true ||
    u.account_type === "business_org"
  );
}

function isUnverifiedSignup(u: UserProfile): boolean {
  return !hasAdminVerification(u) && u.verification_status !== "denied";
}

function isAtAdminReviewTier(u: UserProfile): boolean {
  return (
    !!u.email_verified &&
    !blocksSignupApproval(u) &&
    (u.verification_status === "awaiting_admin_review" ||
      u.verification_status === "pending_admin_review" ||
      u.verification_status === "pending")
  );
}

function userMatchesStatusFilter(u: UserProfile, filter: UserStatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "verified") return u.verification_status === "verified";
  if (filter === "denied") return u.verification_status === "denied";
  if (filter === "pending") return isAtAdminReviewTier(u);
  if (filter === "onboarding") {
    return (
      isUnverifiedSignup(u) &&
      u.onboarding_started_incomplete === true &&
      u.signup_incomplete === true
    );
  }
  if (filter === "unverified") return isUnverifiedSignup(u);
  return false;
}

type UsersFallbackQueryResult = {
  data: Array<Record<string, unknown>> | null;
  error: { message: string } | null;
  count?: number | null;
};

type AdminGroup = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  cover_photo_url: string | null;
  type: string | null;
  created_by: string | null;
  created_at: string | null;
  member_count: number;
  post_count: number;
  owner_name: string | null;
};

type WaitlistSignupRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  service: string | null;
  created_at: string;
};

function isWaitlistSignupRow(x: unknown): x is WaitlistSignupRow {
  if (typeof x !== "object" || x === null) return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.email === "string" &&
    typeof o.created_at === "string" &&
    (o.first_name === null || typeof o.first_name === "string") &&
    (o.last_name === null || typeof o.last_name === "string") &&
    (o.service === null || typeof o.service === "string")
  );
}

function waitlistDisplayName(row: WaitlistSignupRow): string {
  const parts = [row.first_name, row.last_name]
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter((s) => s.length > 0);
  return parts.join(" ").trim() || "—";
}

function waitlistHaystack(row: WaitlistSignupRow): string {
  return [waitlistDisplayName(row), row.email, row.service ?? ""].join(" ").toLowerCase();
}

function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function buildWaitlistCsv(rows: WaitlistSignupRow[]): string {
  const header = ["Name", "Email", "Service", "Joined Date"];
  const lines = [header.map(escapeCsvField).join(",")];
  for (const r of rows) {
    const disp = waitlistDisplayName(r);
    const nameForCsv = disp === "—" ? "" : disp;
    const joined = new Date(r.created_at).toLocaleString();
    lines.push([nameForCsv, r.email, r.service ?? "", joined].map(escapeCsvField).join(","));
  }
  return lines.join("\r\n");
}

async function downloadWaitlistCsv(rows: WaitlistSignupRow[]): Promise<boolean> {
  const csv = buildWaitlistCsv(rows);
  const stamp = new Date().toISOString().slice(0, 10);
  return downloadCsvFile(`eod-hub-waitlist-${stamp}.csv`, csv);
}

function adminUserOutreachStatus(u: UserProfile): string {
  if (u.verification_status === "verified") return "Verified";
  if (u.verification_status === "denied") return "Denied";
  const isIncompleteSignup = !!u.signup_incomplete || blocksSignupApproval(u);
  if (isAtAdminReviewTier(u)) return "Pending admin review";
  if (!isIncompleteSignup && !u.email_verified) return "Awaiting email verification";
  if (isIncompleteSignup) return "Incomplete signup";
  return "Unverified";
}

function adminUserAccountType(u: UserProfile): string {
  if (u.is_employer || u.account_type === "employer") return "Employer";
  if (u.is_pure_admin) return "Admin";
  return "Member";
}

function buildUsersOutreachCsv(rows: Array<UserProfile & { adminList?: string }>): string {
  const header = [
    "Email",
    "First Name",
    "Last Name",
    "Display Name",
    "Account Type",
    "Admin List",
    "Outreach Status",
    "Missing Fields",
    "Email Verified",
    "Service",
    "Company",
    "Signed Up",
    "User ID",
  ];
  const lines = [header.map(escapeCsvField).join(",")];
  for (const u of rows) {
    const missing = signupProfileMissingFields(u);
    const signedUp = u.created_at ? new Date(u.created_at).toLocaleString() : "";
    lines.push(
      [
        u.email ?? "",
        u.first_name ?? "",
        u.last_name ?? "",
        u.display_name || u.name || "",
        adminUserAccountType(u),
        u.adminList ?? "",
        adminUserOutreachStatus(u),
        missing.join("; "),
        u.email_verified ? "yes" : "no",
        u.service ?? "",
        u.company_name ?? "",
        signedUp,
        u.user_id,
      ]
        .map(escapeCsvField)
        .join(","),
    );
  }
  return lines.join("\r\n");
}

async function downloadUsersOutreachCsv(rows: UserProfile[], filenameStem: string): Promise<boolean> {
  const csv = buildUsersOutreachCsv(rows);
  const stamp = new Date().toISOString().slice(0, 10);
  return downloadCsvFile(`eod-hub-users-${filenameStem}-${stamp}.csv`, csv);
}

const SIGNUP_OUTREACH_EXPORT_FILTERS: UserStatusFilter[] = ["unverified", "onboarding"];

function isoToDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function datetimeLocalValueToIso(local: string): string {
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

type Tab =
  | "businesses"
  | "business_org_pages"
  | "jobs"
  | "users"
  | "groups"
  | "flags"
  | "events"
  | "bugs"
  | "directory"
  | "engagement"
  | "infrastructure"
  | "push"
  | "news"
  | "waitlist"
  | "lemon_lot"
  | "failed_auth"
  | "rentals"
  | "portal_access";

type NewsIntakeDebugPayload = {
  provider: string;
  matched_queries: string[];
  feed_source: string | null;
  matched_title_terms: string[];
  matched_body_terms: string[];
  matched_terms: string[];
  le_boost_hits: string[];
  le_boost_score: number;
  compound_bonuses: string[];
  compound_score: number;
  final_score: number;
  raw_score: number;
  inclusion_reason: string;
};

type AdminNewsItem = {
  id: string;
  headline: string;
  source_name: string | null;
  source_url: string;
  canonical_url: string | null;
  summary: string | null;
  thumbnail_url: string | null;
  admin_manual_image_url: string | null;
  published_at: string | null;
  ingested_at: string;
  tags: string[];
  relevance_score: number | null;
  is_satire: boolean;
  status: "pending" | "published" | "rejected";
  created_at: string;
  reviewed_at: string | null;
  raw_payload?: { intake_debug?: NewsIntakeDebugPayload } | null;
};

type NewsTabFilter = "pending" | "published" | "rejected";

type PreviewStatus =
  | "would_insert"
  | "below_threshold"
  | "no_positive_hits"
  | "negative_in_title"
  | "duplicate_in_db"
  | "duplicate_in_batch"
  | "ai_rejected"
  | "ai_unavailable";

type PreviewBreakdown = {
  score: number;
  rawScore: number;
  titleHits: number;
  bodyHits: number;
  matchedTitleTerms?: string[];
  matchedBodyTerms?: string[];
  matchedTerms?: string[];
  leBoostHits?: string[];
  leBoostAmount?: number;
  compoundLabels?: string[];
  compoundAmount?: number;
  hasContext: boolean;
  freshnessBonus: number;
  sourceWeight: number;
  negativeIn: "title" | "body" | null;
  dropReason: "no_positive_hits" | "below_threshold" | "negative_in_title" | null;
};

type PreviewCandidate = {
  headline: string;
  source_name: string | null;
  source_url: string;
  canonical_url: string | null;
  summary: string | null;
  thumbnail_url: string | null;
  published_at: string | null;
  is_satire: boolean;
  source_weight: number;
  dedupe_key: string;
  breakdown: PreviewBreakdown;
  intake_debug?: NewsIntakeDebugPayload;
  enriched_from_body: boolean;
  score_before_body: number | null;
  alreadyInDb: boolean;
  status: PreviewStatus;
};

type NewsQueryLaneStat = {
  lane: string;
  fetched: number;
  would_insert: number;
  below_threshold: number;
  no_positive_hits: number;
  negative_in_title: number;
  duplicate_in_db: number;
  duplicate_in_batch: number;
  ai_rejected?: number;
  ai_unavailable?: number;
};

type PreviewResult = {
  totalFetched: number;
  blockedCount: number;
  byStatus: Record<PreviewStatus, number>;
  candidates: PreviewCandidate[];
  queryLaneStats?: NewsQueryLaneStat[];
};

type EngagementRange = "today" | "7d" | "30d";

type EngagementSummary = {
  range: EngagementRange;
  generated_at: string;
  kpis: {
    total_users: number;
    new_signups: number;
    new_signups_prev: number;
    visits: number;
    visits_prev: number;
    unique_visitors_in_range: number;
    avg_session_ms: number;
    total_active_ms: number;
    dau: number;
    wau: number;
    mau: number;
  };
  top_pages: Array<{ path: string; total_ms: number; visits: number; avg_ms: number }>;
  most_engaged_users: Array<{
    user_id: string;
    display_name: string | null;
    total_ms: number;
    sessions: number;
  }>;
  traffic_by_hour: TrafficByHourSummary;
};

type PageAnalyticsRange = "24h" | "7d" | "30d" | "all";

type PageAnalyticsSummary = {
  range: PageAnalyticsRange;
  generated_at: string;
  pages: Array<{
    page_path: string;
    total_visits: number;
    unique_users: number;
    total_seconds: number;
    avg_seconds: number;
    most_recent_visit: string;
  }>;
};

type DirectoryEntry = {
  id: string;
  org_type: string;
  name: string;
  phone: string | null;
  state: string | null;
  unit_slug: string | null;
  base_city: string | null;
  photo_url: string | null;
  is_approved: boolean;
  created_at: string;
};

type LocationRequest = {
  id: string;
  location_name: string;
  reviewed: boolean;
  created_at: string;
};

type BugReportStatus = "new" | "reviewing" | "fixed" | "ignored";

type BugReport = {
  id: string;
  user_id: string | null;
  title: string | null;
  description: string | null;
  message: string | null;
  screenshot_url: string | null;
  page_url: string | null;
  user_agent: string | null;
  status: BugReportStatus;
  admin_notes: string | null;
  created_at: string;
  reporter_name?: string | null;
};

type Flag = {
  id: string;
  created_at: string;
  reporter_id: string | null;
  content_type: string;
  content_id: string;
  reason: string | null;
  category: string | null;
  reviewed: boolean;
  reporter_name?: string | null;
  content_preview?: string | null;
  content_author_id?: string | null;
  content_author_name?: string | null;
  author_community_flag_count?: number | null;
};

type BizEdit = {
  id: string;
  business_name: string;
  og_title: string;
  og_description: string;
  og_image: string;
  custom_blurb: string;
  poc_name: string;
  phone_number: string;
  contact_email: string;
  city_state: string;
  tags: string[];
};

type Memorial = {
  id: string;
  name: string;
  death_date: string;
  photo_url: string | null;
  bio: string | null;
  source_url: string | null;
  category?: MemorialCategory | null;
  service?: string | null;
  is_international?: boolean | null;
  country?: string | null;
  organization?: string | null;
  verification_status?: MemorialVerificationStatus | null;
};

type MemorialEdit = {
  id: string;
  name: string;
  death_date: string;
  photo_url: string;
  bio: string;
  source_url: string;
  category: MemorialCategory;
  service: string;
  is_international: boolean;
  country: string;
  organization: string;
};

type AdminCalendarEvent = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  date: string;
  organization: string | null;
  signup_url: string | null;
  image_url: string | null;
  location: string | null;
  event_time: string | null;
  poc_name: string | null;
  poc_phone: string | null;
  created_at: string;
  unit_id?: string | null;
  visibility?: string | null;
  is_approved?: boolean | null;
  source_type?: string | null;
  source_url?: string | null;
};

type EventEdit = {
  id: string;
  title: string;
  description: string;
  date: string;
  organization: string;
  signup_url: string;
  image_url: string;
  location: string;
  event_time: string;
  poc_name: string;
  poc_phone: string;
};

function formatDuration(ms: number): string {
  if (!ms || ms < 1000) return "0s";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min < 60) return sec > 0 ? `${min}m ${sec}s` : `${min}m`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  return remMin > 0 ? `${hr}h ${remMin}m` : `${hr}h`;
}

function formatDurationLong(ms: number): string {
  if (!ms || ms < 1000) return "0 min";
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) return `${totalMin} min`;
  const hr = totalMin / 60;
  if (hr < 24) return `${hr.toFixed(1)} hr`;
  const days = hr / 24;
  return `${days.toFixed(1)} days`;
}

function pctDelta(current: number, previous: number): { sign: 1 | -1 | 0; pct: number } | null {
  if (previous <= 0) {
    if (current > 0) return { sign: 1, pct: 100 };
    return null;
  }
  const raw = ((current - previous) / previous) * 100;
  if (Math.abs(raw) < 0.5) return { sign: 0, pct: 0 };
  return { sign: raw > 0 ? 1 : -1, pct: Math.round(Math.abs(raw)) };
}

function KpiCard({
  t,
  label,
  value,
  sub,
  delta,
  subtle,
}: {
  t: ReturnType<typeof useTheme>["t"];
  label: string;
  value: string;
  sub?: string;
  delta?: { sign: 1 | -1 | 0; pct: number } | null;
  subtle?: boolean;
}) {
  const deltaColor =
    !delta || delta.sign === 0 ? "#737373" : delta.sign === 1 ? "#16a34a" : "#dc2626";
  const deltaPrefix = !delta || delta.sign === 0 ? "" : delta.sign === 1 ? "+" : "−";
  return (
    <div
      style={{
        border: `1px solid ${t.border}`,
        borderRadius: 14,
        background: t.surface,
        padding: subtle ? 12 : 16,
        minWidth: 0,
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, color: t.textMuted, textTransform: "uppercase", letterSpacing: 0.5 }}>
        {label}
      </div>
      <div
        style={{
          fontSize: subtle ? 22 : 28,
          fontWeight: 900,
          color: t.text,
          marginTop: 6,
          fontVariantNumeric: "tabular-nums",
          wordBreak: "break-word",
        }}
      >
        {value}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, minHeight: 16 }}>
        {delta && (
          <span style={{ fontSize: 12, fontWeight: 700, color: deltaColor }}>
            {deltaPrefix}
            {delta.pct}%
          </span>
        )}
        {sub && (
          <span style={{ fontSize: 12, color: t.textFaint }}>{sub}</span>
        )}
      </div>
    </div>
  );
}

export default function AdminPage() {
  const { user: currentAuthUser } = useAuth();
  useRequireFullAccess("app/admin/page.tsx");
  usePageTracking(PAGE_TRACKING.admin);
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  /** Logged-in admin user id (scrapbook manage UI); set once on admin gate — avoids per-preview auth locks. */
  const [adminActorUserId, setAdminActorUserId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("businesses");

  const [businesses, setBusinesses] = useState<BusinessListing[]>([]);
  const [bizClaimsPending, setBizClaimsPending] = useState<BizListingClaimPending[]>([]);
  const [bizManagerLabels, setBizManagerLabels] = useState<Record<string, string>>({});
  const [businessOrgPages, setBusinessOrgPages] = useState<BusinessOrgAdminPage[]>([]);
  const [businessOrgListedPages, setBusinessOrgListedPages] = useState<BusinessOrgListedPage[]>([]);
  const [businessOrgPausedPages, setBusinessOrgPausedPages] = useState<BusinessOrgListedPage[]>([]);
  const [businessOrgClaims, setBusinessOrgClaims] = useState<BusinessOrgAdminClaim[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobRulesRevision,setJobRulesRevision]=useState(0);
  const [excludeJobTypes, setExcludeJobTypes] = useState<Job[] | null>(null);
  const [jobsSearch,setJobsSearch]=useState("");
  const [jobsSearchDebounced,setJobsSearchDebounced]=useState({query:""});
  useEffect(()=>{const timer=window.setTimeout(()=>setJobsSearchDebounced({query:jobsSearch.trim()}),300);return()=>window.clearTimeout(timer);},[jobsSearch]);
  const [jobsPage, setJobsPage] = useState(1);
  const [jobsTotal, setJobsTotal] = useState(0);
  const [imports, setImports] = useState<Array<{
    source: string; status: string; started_at?: string; imported?: number;
    refreshed?: number; skipped?: number; errors?: number; stage?: string;
  }>>([]);
  const [jobsPriority, setJobsPriority] = useState<"high" | "possible" | "low" | "all" | "gold" | "filtered">("high");
  const [jobsPriorityCounts, setJobsPriorityCounts] = useState({ high: 0, possible: 0, low: 0, all: 0, gold:0, filtered:0 });
  const [jobsLoading, setJobsLoading] = useState(false);
  const [reportSending, setReportSending] = useState(false);

  async function sendJobReport() {
    if (reportSending || !window.confirm("Send newly approved, unsent jobs to Job Report subscribers now? Jobs already included in a report will not be repeated.")) return;
    setReportSending(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch("/api/admin/jobs/send-report", { method: "POST", headers: { Authorization: `Bearer ${session?.access_token ?? ""}` } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not send the Job Report.");
      showToast(`${result.reportId ? "Job Report queued." : "No new unsent jobs."} ${result.sent} emails accepted; ${result.failed} awaiting retry. Remaining queued emails send automatically.`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not send the Job Report.");
    } finally {
      setReportSending(false);
    }
  }
  const [jobsError, setJobsError] = useState("");
  const jobsRequest = useRef(0);
  const jobsSelectionScope = useRef<string | null>(null);
  const jobsPageSize = 25;
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [groups, setGroups] = useState<AdminGroup[]>([]);
  const [groupSearch, setGroupSearch] = useState("");
  const [flags, setFlags] = useState<Flag[]>([]);

  const [pendingOnly, setPendingOnly] = useState(true);
  const [jobsSubTab, setJobsSubTab] = useState<"submissions" | "stale">("submissions");
  const [staleFlagGroups, setStaleFlagGroups] = useState<StaleFlagJobGroup[]>([]);
  const [staleFlagsLoading, setStaleFlagsLoading] = useState(false);
  const [resolvingStaleJobId, setResolvingStaleJobId] = useState<string | null>(null);
  const [adminPostJobOpen, setAdminPostJobOpen] = useState(false);
  const [userFilter, setUserFilter] = useState<UserStatusFilter>("pending");
  const [userSearch, setUserSearch] = useState("");
  const [userSearchDebounced, setUserSearchDebounced] = useState("");
  const [usersShowAll, setUsersShowAll] = useState(false);
  const [usersTotalCount, setUsersTotalCount] = useState(0);
  const [usersLoading, setUsersLoading] = useState(false);
  const usersRequestIdRef = useRef(0);
  const [usersExportLoading, setUsersExportLoading] = useState(false);
  const visibleUsers = useMemo(() => {
    const q = userSearch.trim();
    if (!q) return users;
    return users.filter((u) => matchesAdminUserSearch(u, q));
  }, [users, userSearch]);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [editingBiz, setEditingBiz] = useState<BizEdit | null>(null);
  const [editingJob, setEditingJob] = useState<JobEdit | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    title?: string;
    message: string;
    detail?: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);
  const [insightIds, setInsightIds] = useState<Set<string>>(new Set());
  const insights = useInsights(jobs);
  const [selectedJobs, setSelectedJobs] = useState<Set<string>>(new Set());
  const [batchActing, setBatchActing] = useState(false);
  const [memWizPath, setMemWizPath] = useState<MemorialPath>("us");
  const [memWizUrl, setMemWizUrl] = useState("");
  const [memWizName, setMemWizName] = useState("");
  const [memWizDate, setMemWizDate] = useState("");
  const [memWizImage, setMemWizImage] = useState("");
  const [memWizBio, setMemWizBio] = useState("");
  const [memWizCategory, setMemWizCategory] = useState<MemorialCategory>("military");
  const [memWizService, setMemWizService] = useState("");
  const [memWizCountry, setMemWizCountry] = useState("");
  const [memWizOrganization, setMemWizOrganization] = useState("");
  const [memWizFetching, setMemWizFetching] = useState(false);
  const [memWizSaving, setMemWizSaving] = useState(false);
  const [memWizPhotoUploading, setMemWizPhotoUploading] = useState(false);
  const [memWizMsg, setMemWizMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [pendingIntlMemorials, setPendingIntlMemorials] = useState<Memorial[]>([]);
  const [pendingMemorialActionId, setPendingMemorialActionId] = useState<string | null>(null);

  function resetMemorialWizard() {
    setMemWizPath("us");
    setMemWizUrl("");
    setMemWizName("");
    setMemWizDate("");
    setMemWizImage("");
    setMemWizBio("");
    setMemWizCategory("military");
    setMemWizService("");
    setMemWizCountry("");
    setMemWizOrganization("");
    setMemWizMsg(null);
  }

  const [memorials, setMemorials] = useState<Memorial[]>([]);
  const [editingMemorial, setEditingMemorial] = useState<MemorialEdit | null>(null);
  const [memEditSaving, setMemEditSaving] = useState(false);
  const [memPhotoUploading, setMemPhotoUploading] = useState(false);
  const memorialPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const memorialAddPhotoInputRef = useRef<HTMLInputElement | null>(null);
  /** Admin memorial list: expand/collapse long bios (Manage Memorials cards). */
  const [memorialBioExpandedIds, setMemorialBioExpandedIds] = useState<Record<string, boolean>>({});
  /** Client-side filter for the Manage Memorials list (matches name / bio). */
  const [memorialSearch, setMemorialSearch] = useState("");
  const [isMobile, setIsMobile] = useState(false);

  const [adminEvents, setAdminEvents] = useState<AdminCalendarEvent[]>([]);
  const [editingEvent, setEditingEvent] = useState<EventEdit | null>(null);
  const [eventEditSaving, setEventEditSaving] = useState(false);
  const [eventPhotoUploading, setEventPhotoUploading] = useState(false);
  const eventPhotoInputRef = useRef<HTMLInputElement | null>(null);
  /** Client-side filter for the Manage Events list (matches title / org / location / POC). */
  const [eventSearch, setEventSearch] = useState("");

  /** Filtered lists for the Manage {Events,Memorials} admin tables. */
  const filteredAdminEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    if (!q) return adminEvents;
    return adminEvents.filter((ev) => {
      const haystack = [
        ev.title,
        ev.organization,
        ev.location,
        ev.poc_name,
        ev.event_time,
        ev.description,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [adminEvents, eventSearch]);
  const filteredMemorials = useMemo(() => {
    const q = memorialSearch.trim().toLowerCase();
    if (!q) return memorials;
    return memorials.filter((m) => {
      const haystack = [m.name, m.bio, m.death_date].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(q);
    });
  }, [memorials, memorialSearch]);

  const memorialAddWizTheme = useMemo(
    () =>
      memorialTheme(memWizCategory, memWizService, {
        isInternational: memWizPath === "international",
        country: memWizPath === "international" ? memWizCountry || null : "US",
      }),
    [memWizCategory, memWizService, memWizPath, memWizCountry],
  );

  const [bugReports, setBugReports] = useState<BugReport[]>([]);
  const [bugsFilter, setBugsFilter] = useState<"open" | "all">("open");
  const [bugNotesDraft, setBugNotesDraft] = useState<Record<string, string>>({});

  const [directoryEntries, setDirectoryEntries] = useState<DirectoryEntry[]>([]);
  const [editingDirectory, setEditingDirectory] = useState<DirectoryEntry | null>(null);
  const [dirEditSaving, setDirEditSaving] = useState(false);
  const [locationRequests, setLocationRequests] = useState<LocationRequest[]>([]);
  const [engagement, setEngagement] = useState<EngagementSummary | null>(null);
  const [engagementLoading, setEngagementLoading] = useState(false);
  const [engagementRange, setEngagementRange] = useState<EngagementRange>("7d");
  const [pageAnalytics, setPageAnalytics] = useState<PageAnalyticsSummary | null>(null);
  const [pageAnalyticsLoading, setPageAnalyticsLoading] = useState(false);
  const [pageAnalyticsRange, setPageAnalyticsRange] = useState<PageAnalyticsRange>("7d");

  const [newsItems, setNewsItems] = useState<AdminNewsItem[]>([]);
  const [newsFilter, setNewsFilter] = useState<NewsTabFilter>("pending");
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsActingId, setNewsActingId] = useState<string | null>(null);
  const [newsManualImageSavingId, setNewsManualImageSavingId] = useState<string | null>(null);
  const [newsManualImageUploadingId, setNewsManualImageUploadingId] = useState<string | null>(null);
  const [newsPendingCount, setNewsPendingCount] = useState(0);
  const [newsRunStats, setNewsRunStats] = useState<string | null>(null);
  const [newsRunning, setNewsRunning] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewResult, setPreviewResult] = useState<PreviewResult | null>(null);
  const [previewStatusFilter, setPreviewStatusFilter] = useState<PreviewStatus | "all">("all");
  const [previewSearch, setPreviewSearch] = useState("");
  const [previewInsertingKey, setPreviewInsertingKey] = useState<string | null>(null);
  const [previewInsertedKeys, setPreviewInsertedKeys] = useState<Set<string>>(new Set());
  const [previewDismissingKey, setPreviewDismissingKey] = useState<string | null>(null);
  const [previewDismissedKeys, setPreviewDismissedKeys] = useState<Set<string>>(new Set());
  const [previewBulkDismissing, setPreviewBulkDismissing] = useState(false);
  const [previewSelected, setPreviewSelected] = useState<Set<string>>(new Set());
  const [previewBulkSending, setPreviewBulkSending] = useState(false);
  const [newsSelected, setNewsSelected] = useState<Set<string>>(new Set());
  const [newsBulkBusy, setNewsBulkBusy] = useState(false);
  const [newsManualImageOverrides, setNewsManualImageOverrides] = useState<Record<string, string>>({});
  const [manualNewsUrl, setManualNewsUrl] = useState("");
  const [manualNewsHeadline, setManualNewsHeadline] = useState("");
  const [manualNewsSummary, setManualNewsSummary] = useState("");
  const [manualNewsImageUrl, setManualNewsImageUrl] = useState<string | null>(null);
  const [manualNewsImageUploading, setManualNewsImageUploading] = useState(false);
  const [manualNewsBusy, setManualNewsBusy] = useState(false);
  const [manualNewsUrlPreview, setManualNewsUrlPreview] = useState<UrlPreview | null>(null);
  const [manualNewsUrlPreviewLoading, setManualNewsUrlPreviewLoading] = useState(false);
  const [manualNewsUrlPreviewError, setManualNewsUrlPreviewError] = useState<string | null>(null);
  const manualNewsPreviewUrlRef = useRef<string | null>(null);

  const [waitlistRows, setWaitlistRows] = useState<WaitlistSignupRow[]>([]);
  const [waitlistLoading, setWaitlistLoading] = useState(false);
  const [waitlistError, setWaitlistError] = useState<string | null>(null);
  const [waitlistSearch, setWaitlistSearch] = useState("");

  const filteredWaitlistRows = useMemo(() => {
    const q = waitlistSearch.trim().toLowerCase();
    if (!q) return waitlistRows;
    return waitlistRows.filter((r) => waitlistHaystack(r).includes(q));
  }, [waitlistRows, waitlistSearch]);

  const [lemonLotRows, setLemonLotRows] = useState<MarketplaceListingRow[]>([]);
  const [lemonLotLoading, setLemonLotLoading] = useState(false);
  const [lemonLotError, setLemonLotError] = useState<string | null>(null);
  const [lemonLotSearch, setLemonLotSearch] = useState("");
  const [lemonLotSellerLabels, setLemonLotSellerLabels] = useState<Record<string, string>>({});
  const [lemonLotModalRow, setLemonLotModalRow] = useState<MarketplaceListingRow | null>(null);

  const filteredLemonLotRows = useMemo(() => {
    const q = lemonLotSearch.trim().toLowerCase();
    if (!q) return lemonLotRows;
    return lemonLotRows.filter((r) => {
      const label = lemonLotSellerLabels[r.user_id] ?? "";
      const blob = [r.id, r.title, r.category, r.description ?? "", r.location ?? "", label].join(" ").toLowerCase();
      return blob.includes(q);
    });
  }, [lemonLotRows, lemonLotSearch, lemonLotSellerLabels]);

  const [pendingCounts, setPendingCounts] = useState({
    biz: 0,
    jobs: 0,
    jobsStale: 0,
    users: 0,
    flags: 0,
    bugs: 0,
    dir: 0,
    locReq: 0,
    scrapbook: 0,
    events: 0,
    memorialsIntl: 0,
    failedAuth: 0,
    businessOrgPages: 0,
  });

  /** When true, Events tab shows the scrapbook moderation queue instead of calendars/memorials. */
  const [eventsAdminScrapbookReviewOpen, setEventsAdminScrapbookReviewOpen] = useState(false);
  const [pendingImportEvents, setPendingImportEvents] = useState<AdminCalendarEvent[]>([]);
  const [eodwfPulling, setEodwfPulling] = useState(false);
  const [pendingEventPreviewId, setPendingEventPreviewId] = useState<string | null>(null);
  const [pendingEventActionId, setPendingEventActionId] = useState<string | null>(null);

  const { t, isDark } = useTheme();

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  function askConfirm(
    message: string,
    onConfirm: () => void,
    options?: { title?: string; detail?: string; confirmLabel?: string },
  ) {
    setConfirmDialog({ message, onConfirm, ...options });
  }

  async function loadPendingCounts() {
    const next = await fetchAdminPendingBreakdown(supabase);
    setPendingCounts(next);
  }

  async function loadEngagement(range: EngagementRange = engagementRange) {
    setEngagementLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/engagement?range=${range}`, {
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      if (!res.ok) {
        console.error("loadEngagement error", res.status);
        return;
      }
      const json = (await res.json()) as EngagementSummary;
      setEngagement(json);
    } catch (err) {
      console.error("loadEngagement failed", err);
    } finally {
      setEngagementLoading(false);
    }
  }

  async function loadPageAnalytics(range: PageAnalyticsRange = pageAnalyticsRange) {
    setPageAnalyticsLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/page-analytics?range=${range}`, {
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      if (!res.ok) {
        console.error("loadPageAnalytics error", res.status);
        return;
      }
      const json = (await res.json()) as PageAnalyticsSummary;
      setPageAnalytics(json);
    } catch (err) {
      console.error("loadPageAnalytics failed", err);
    } finally {
      setPageAnalyticsLoading(false);
    }
  }

  async function loadNews(filter: NewsTabFilter = newsFilter) {
    setNewsLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/news?status=${filter}`, {
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      if (!res.ok) {
        console.error("loadNews error", res.status);
        setNewsItems([]);
        return;
      }
      const json = await res.json();
      const items = (json.items ?? []) as AdminNewsItem[];
      setNewsItems(items);
      setNewsManualImageOverrides(
        items.reduce<Record<string, string>>((acc, item) => {
          acc[item.id] = item.admin_manual_image_url ?? "";
          return acc;
        }, {})
      );
    } catch (err) {
      console.error("loadNews failed", err);
    } finally {
      setNewsLoading(false);
    }
  }

  async function loadNewsPendingCount() {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/news?status=pending`, {
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      if (!res.ok) return;
      const json = await res.json();
      setNewsPendingCount((json.items ?? []).length);
    } catch { /* noop */ }
  }

  function clearManualNewsUrlPreview() {
    setManualNewsUrlPreview(null);
    setManualNewsUrlPreviewError(null);
    manualNewsPreviewUrlRef.current = null;
  }

  async function loadManualNewsUrlPreview(rawUrl: string) {
    const url = rawUrl.trim();
    if (!url) {
      clearManualNewsUrlPreview();
      return;
    }
    if (manualNewsPreviewUrlRef.current === url && manualNewsUrlPreview) return;

    setManualNewsUrlPreviewLoading(true);
    setManualNewsUrlPreviewError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setManualNewsUrlPreviewError("Not signed in");
        setManualNewsUrlPreview(null);
        return;
      }
      const { preview, error } = await fetchUrlPreview(url, session.access_token);
      if (error || !preview) {
        setManualNewsUrlPreviewError(error ?? "Could not load preview");
        setManualNewsUrlPreview(null);
        return;
      }
      manualNewsPreviewUrlRef.current = url;
      setManualNewsUrlPreview(preview);
      setManualNewsHeadline((prev) => prev.trim() || preview.title?.trim() || prev);
      setManualNewsSummary((prev) => {
        if (prev.trim()) return prev;
        return sanitizeRumintOgDescription(preview.description) ?? prev;
      });
    } finally {
      setManualNewsUrlPreviewLoading(false);
    }
  }

  async function submitManualNews() {
    const url = manualNewsUrl.trim();
    if (!url) {
      showToast("Enter an article URL");
      return;
    }
    setManualNewsBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/admin/news/manual", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token ?? ""}`,
        },
        body: JSON.stringify({
          url,
          headline: manualNewsHeadline.trim() || undefined,
          summary: manualNewsSummary.trim() || undefined,
          admin_manual_image_url: manualNewsImageUrl,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.status === 409) {
        showToast(j.error || "That URL is already in the news queue");
        return;
      }
      if (!res.ok) {
        showToast(`Could not publish: ${j.error || res.status}`);
        return;
      }
      setManualNewsUrl("");
      setManualNewsHeadline("");
      setManualNewsSummary("");
      setManualNewsImageUrl(null);
      clearManualNewsUrlPreview();
      showToast(
        j.metadata_fetched === false
          ? "Published to feed (page metadata could not be fetched — headline/summary overrides were used)"
          : "Published to feed"
      );
      if (newsFilter === "published") {
        await loadNews("published");
      }
      void loadNewsPendingCount();
    } finally {
      setManualNewsBusy(false);
    }
  }

  async function actOnNewsItem(id: string, action: "approve" | "reject") {
    setNewsActingId(id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const manualImageOverride = (newsManualImageOverrides[id] ?? "").trim();
      const res = await fetch(`/api/admin/news`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token ?? ""}`,
        },
        body: JSON.stringify({
          id,
          action,
          admin_manual_image_url: manualImageOverride.length > 0 ? manualImageOverride : null,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        showToast(`Action failed: ${j.error || res.status}`);
        return;
      }
      setNewsItems((prev) => prev.filter((n) => n.id !== id));
      setNewsSelected((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      showToast(action === "approve" ? "Published to feed" : "Rejected");
      void loadNewsPendingCount();
    } finally {
      setNewsActingId(null);
    }
  }

  async function saveNewsManualImageOverride(id: string, explicitUrl?: string | null) {
    setNewsManualImageSavingId(id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const raw =
        explicitUrl !== undefined
          ? explicitUrl
          : (newsManualImageOverrides[id] ?? "");
      const manualImageOverride =
        typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
      const res = await fetch(`/api/admin/news`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token ?? ""}`,
        },
        body: JSON.stringify({
          id,
          admin_manual_image_url: manualImageOverride,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(`Image override failed: ${j.error || res.status}`);
        return;
      }
      setNewsItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, admin_manual_image_url: j.admin_manual_image_url ?? null } : item))
      );
      showToast(
        j.admin_manual_image_url ? "Manual photo saved" : "Manual photo cleared",
      );
    } finally {
      setNewsManualImageSavingId(null);
    }
  }

  async function uploadNewsThumbnail(file: File): Promise<string> {
    const prepared = await prepareNewsThumbnailUploadFile(file);
    if (!prepared.ok) throw new Error(prepared.error);
    file = prepared.file;
    const path = `news-overrides/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
    const { error } = await supabase.storage.from("feed-images").upload(path, file, {
      upsert: false,
      contentType: file.type || "image/jpeg",
    });
    if (error) throw error;
    return supabase.storage.from("feed-images").getPublicUrl(path).data.publicUrl;
  }

  async function handleNewsThumbnailPick(newsId: string, file: File | null) {
    if (!file) return;
    const pickError = validateImagePick(file);
    if (pickError) {
      showToast(pickError);
      return;
    }
    setNewsManualImageUploadingId(newsId);
    try {
      const publicUrl = await uploadNewsThumbnail(file);
      setNewsManualImageOverrides((prev) => ({ ...prev, [newsId]: publicUrl }));
      await saveNewsManualImageOverride(newsId, publicUrl);
    } catch (err) {
      const msg = (err as { message?: string } | null)?.message || "Failed to upload photo.";
      showToast(msg);
    } finally {
      setNewsManualImageUploadingId(null);
    }
  }

  async function handleManualNewsImagePick(file: File | null) {
    if (!file) return;
    const pickError = validateImagePick(file);
    if (pickError) {
      showToast(pickError);
      return;
    }
    setManualNewsImageUploading(true);
    try {
      const publicUrl = await uploadNewsThumbnail(file);
      setManualNewsImageUrl(publicUrl);
    } catch (err) {
      showToast((err as Error).message || "Failed to upload photo.");
    } finally {
      setManualNewsImageUploading(false);
    }
  }

  function toggleNewsSelected(id: string) {
    setNewsSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleNewsSelectAll() {
    setNewsSelected((prev) => {
      if (prev.size === newsItems.length && newsItems.length > 0) return new Set();
      return new Set(newsItems.map((n) => n.id));
    });
  }

  async function bulkNewsAction(payload: Record<string, unknown>, label: string) {
    setNewsBulkBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/news`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token ?? ""}`,
        },
        body: JSON.stringify(payload),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(`${label} failed: ${j.error || res.status}`);
        return;
      }
      const n = (j.deleted ?? j.updated ?? 0) as number;
      showToast(`${label}: ${n} item${n === 1 ? "" : "s"}`);
      setNewsSelected(new Set());
      await loadNews(newsFilter);
      void loadNewsPendingCount();
    } finally {
      setNewsBulkBusy(false);
    }
  }

  function bulkRejectSelected() {
    const ids = Array.from(newsSelected);
    if (ids.length === 0) return;
    askConfirm(`Reject ${ids.length} item${ids.length === 1 ? "" : "s"}?`, () =>
      void bulkNewsAction({ ids, action: "reject" }, "Rejected")
    );
  }

  function bulkApproveSelected() {
    const ids = Array.from(newsSelected);
    if (ids.length === 0) return;
    askConfirm(`Approve ${ids.length} item${ids.length === 1 ? "" : "s"} to the feed?`, () =>
      void bulkNewsAction({ ids, action: "approve" }, "Published")
    );
  }

  function bulkDeleteSelected() {
    const ids = Array.from(newsSelected);
    if (ids.length === 0) return;
    askConfirm(
      `Permanently delete ${ids.length} item${ids.length === 1 ? "" : "s"}? This cannot be undone.`,
      () => void bulkNewsAction({ ids, action: "delete" }, "Deleted")
    );
  }

  function bulkRejectAllPending() {
    askConfirm(
      `Reject ALL ${newsPendingCount} pending news items? They'll move to the Rejected tab.`,
      () =>
        void bulkNewsAction(
          { scope: "all", status: "pending", action: "reject" },
          "Rejected all pending"
        )
    );
  }

  function bulkDeleteAllRejected() {
    askConfirm(
      `Permanently delete every item in the Rejected tab? This cannot be undone.`,
      () =>
        void bulkNewsAction(
          { scope: "all", status: "rejected", action: "delete" },
          "Cleared rejected"
        )
    );
  }

  async function triggerNewsIngestion() {
    setNewsRunning(true);
    setNewsRunStats(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/news/run-ingestion`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNewsRunStats(`Error: ${j.error || res.status}`);
      } else {
        const s = j.stats || {};
        const bodyBit = s.bodyFetched ? `, body-fetched ${s.bodyFetched} (rescued ${s.bodyEnrichedPasses ?? 0})` : "";
        setNewsRunStats(
          `fetched ${s.fetched ?? 0}, scored ${s.scored ?? 0}, dropped ${s.belowThreshold ?? 0} (low score), ${s.duplicates ?? 0} dup, inserted ${s.inserted ?? 0}, capped ${s.capped ?? 0}${bodyBit}`
        );
        await loadNews(newsFilter);
        await loadNewsPendingCount();
      }
    } finally {
      setNewsRunning(false);
    }
  }

  async function loadPreview() {
    setPreviewLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/news/preview`, {
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(`Preview failed: ${j.error || res.status}`);
        return;
      }
      setPreviewResult(j as PreviewResult);
      setPreviewInsertedKeys(new Set());
    } finally {
      setPreviewLoading(false);
    }
  }

  async function dismissPreviewCandidates(items: PreviewCandidate[], reason = "preview_dismiss"): Promise<boolean> {
    if (items.length === 0) return false;
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`/api/admin/news/preview`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session?.access_token ?? ""}`,
      },
      body: JSON.stringify({
        items: items.map((c) => ({
          dedupe_key: c.dedupe_key,
          headline: c.headline,
          source_url: c.source_url,
          source_name: c.source_name,
        })),
        reason,
      }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(`Dismiss failed: ${j.error || res.status}`);
      return false;
    }
    return true;
  }

  async function dismissOnePreview(c: PreviewCandidate) {
    setPreviewDismissingKey(c.dedupe_key);
    try {
      const ok = await dismissPreviewCandidates([c]);
      if (!ok) return;
      setPreviewDismissedKeys((prev) => {
        const next = new Set(prev);
        next.add(c.dedupe_key);
        return next;
      });
    } finally {
      setPreviewDismissingKey(null);
    }
  }

  function togglePreviewSelected(key: string) {
    setPreviewSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function clearPreviewSelected() {
    setPreviewSelected(new Set());
  }

  async function bulkSendSelectedToPending(selected: PreviewCandidate[]) {
    if (selected.length === 0) return;
    askConfirm(
      `Send ${selected.length} selected candidate${selected.length === 1 ? "" : "s"} to the pending queue?`,
      async () => {
        setPreviewBulkSending(true);
        try {
          const { data: { session } } = await supabase.auth.getSession();
          const res = await fetch(`/api/admin/news/preview`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session?.access_token ?? ""}`,
            },
            body: JSON.stringify({ candidates: selected }),
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) {
            showToast(`Bulk send failed: ${j.error || res.status}`);
            return;
          }
          setPreviewInsertedKeys((prev) => {
            const next = new Set(prev);
            for (const c of selected) next.add(c.dedupe_key);
            return next;
          });
          setPreviewSelected(new Set());
          showToast(`Sent ${j.inserted ?? 0} of ${j.requested ?? selected.length} to pending`);
          void loadNewsPendingCount();
        } finally {
          setPreviewBulkSending(false);
        }
      }
    );
  }

  async function bulkDismissSelected(selected: PreviewCandidate[]) {
    if (selected.length === 0) return;
    askConfirm(
      `Permanently dismiss ${selected.length} selected candidate${selected.length === 1 ? "" : "s"}? They'll never reappear in the pipeline.`,
      async () => {
        setPreviewBulkDismissing(true);
        try {
          const ok = await dismissPreviewCandidates(selected, "preview_dismiss_selected");
          if (!ok) return;
          setPreviewDismissedKeys((prev) => {
            const next = new Set(prev);
            for (const c of selected) next.add(c.dedupe_key);
            return next;
          });
          setPreviewSelected(new Set());
          showToast(`Blocked ${selected.length} dedupe key${selected.length === 1 ? "" : "s"}`);
        } finally {
          setPreviewBulkDismissing(false);
        }
      }
    );
  }

  async function dismissVisiblePreview(visible: PreviewCandidate[]) {
    if (visible.length === 0) return;
    const targets = visible.filter((c) => !previewDismissedKeys.has(c.dedupe_key));
    if (targets.length === 0) {
      showToast("Nothing to dismiss");
      return;
    }
    askConfirm(
      `Permanently dismiss ${targets.length} candidate${targets.length === 1 ? "" : "s"}? They'll never reappear in the pipeline (reversible via SQL).`,
      async () => {
        setPreviewBulkDismissing(true);
        try {
          const ok = await dismissPreviewCandidates(targets, "preview_dismiss_bulk");
          if (!ok) return;
          setPreviewDismissedKeys((prev) => {
            const next = new Set(prev);
            for (const c of targets) next.add(c.dedupe_key);
            return next;
          });
          showToast(`Blocked ${targets.length} dedupe key${targets.length === 1 ? "" : "s"}`);
        } finally {
          setPreviewBulkDismissing(false);
        }
      }
    );
  }

  async function insertPreviewCandidate(c: PreviewCandidate) {
    setPreviewInsertingKey(c.dedupe_key);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/news/preview`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token ?? ""}`,
        },
        body: JSON.stringify({ candidate: c }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(`Insert failed: ${j.error || res.status}`);
        return;
      }
      setPreviewInsertedKeys((prev) => {
        const next = new Set(prev);
        next.add(c.dedupe_key);
        return next;
      });
      showToast("Sent to pending queue");
      void loadNewsPendingCount();
    } finally {
      setPreviewInsertingKey(null);
    }
  }

  async function loadBusinesses() {
    const query = supabase
      .from("business_listings")
      .select("*")
      .order("created_at", { ascending: false });
    const { data, error } = pendingOnly
      ? await query.neq("is_approved", true)
      : await query;
    if (error) { console.error(error); return; }
    const rows = (data ?? []) as BusinessListing[];
    setBusinesses(rows);
    const mgrIds = [...new Set(rows.map((r) => r.managed_by_user_id).filter(Boolean))] as string[];
    if (mgrIds.length === 0) {
      setBizManagerLabels({});
      return;
    }
    const { data: profs } = await supabase
      .from("profiles")
      .select("user_id, display_name, first_name, last_name, email")
      .in("user_id", mgrIds);
    const next: Record<string, string> = {};
    for (const p of profs ?? []) {
      const row = p as {
        user_id: string;
        display_name: string | null;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
      };
      const composed = [row.first_name, row.last_name].filter(Boolean).join(" ").trim();
      next[row.user_id] = row.display_name?.trim() || composed || row.email || row.user_id.slice(0, 8);
    }
    setBizManagerLabels(next);
  }

  async function loadBizClaims() {
    const { data, error } = await supabase
      .from("business_listing_claims")
      .select("id, listing_id, claimant_user_id, created_at, business_listings(business_name, og_title, website_url)")
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    if (error) {
      console.error(error);
      setBizClaimsPending([]);
      return;
    }
    const rows = (data ?? []) as unknown as Array<{
      id: string;
      listing_id: string;
      claimant_user_id: string;
      created_at: string;
      business_listings:
        | { business_name: string | null; og_title: string | null; website_url: string }
        | { business_name: string | null; og_title: string | null; website_url: string }[]
        | null;
    }>;
    const claimantIds = [...new Set(rows.map((r) => r.claimant_user_id))];
    const { data: profs } = claimantIds.length
      ? await supabase.from("profiles").select("user_id, display_name, first_name, last_name, email").in("user_id", claimantIds)
      : { data: [] as { user_id: string; display_name: string | null; first_name: string | null; last_name: string | null; email: string | null }[] };
    const profMap = new Map(
      (profs ?? []).map((p) => [
        p.user_id,
        p as { user_id: string; display_name: string | null; first_name: string | null; last_name: string | null; email: string | null },
      ]),
    );
    function claimantLabel(uid: string): string {
      const p = profMap.get(uid);
      if (!p) return `${uid.slice(0, 8)}…`;
      const composed = [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
      return p.display_name?.trim() || composed || p.email || `${uid.slice(0, 8)}…`;
    }
    setBizClaimsPending(
      rows.map((r) => {
        const rawNested = r.business_listings;
        const nested = Array.isArray(rawNested) ? rawNested[0] : rawNested;
        const listing_label = nested?.business_name || nested?.og_title || nested?.website_url || r.listing_id.slice(0, 8);
        return {
          id: r.id,
          listing_id: r.listing_id,
          claimant_user_id: r.claimant_user_id,
          created_at: r.created_at,
          listing_label,
          claimant_label: claimantLabel(r.claimant_user_id),
        };
      }),
    );
  }

  async function loadBusinessOrgAdminQueues() {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch("/api/business-org-pages/admin", {
      headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as {
      pages?: BusinessOrgAdminPage[];
      listedPages?: BusinessOrgListedPage[];
      pausedPages?: BusinessOrgListedPage[];
      claims?: BusinessOrgAdminClaim[];
      error?: string;
    };
    if (!res.ok) {
      console.error("loadBusinessOrgAdminQueues API error", res.status, json.error);
      setBusinessOrgPages([]);
      setBusinessOrgListedPages([]);
      setBusinessOrgPausedPages([]);
      setBusinessOrgClaims([]);
      return;
    }
    setBusinessOrgPages(json.pages ?? []);
    setBusinessOrgListedPages(json.listedPages ?? []);
    setBusinessOrgPausedPages(json.pausedPages ?? []);
    setBusinessOrgClaims(json.claims ?? []);
  }

  async function loadJobs(page = jobsPage) {
    const request = ++jobsRequest.current;
    setJobsLoading(true);
    setJobsError("");
    try {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`/api/admin/jobs?health=1&pendingOnly=${pendingOnly}&priority=${jobsPriority}&q=${encodeURIComponent(jobsSearchDebounced.query)}&offset=${(page - 1) * jobsPageSize}&limit=${jobsPageSize}`, {
      headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
    });
    if (!res.ok) throw new Error("Could not load jobs. Please retry.");
    const json = await res.json();
    if (request !== jobsRequest.current) return;
    const total = Number(json.totalCount ?? 0);
    const lastPage = Math.max(1, Math.ceil(total / jobsPageSize));
    if (page > lastPage) { void loadJobs(lastPage); return; }
    setJobsPage(page);
    setJobsTotal(total);
    setImports(json.imports ?? []);
    setJobsPriorityCounts({...(json.priorityCounts ?? { high: 0, possible: 0, low: 0, all: total, gold:0 }), filtered:json.filteredCount ?? 0 });
    const refreshedJobs = (json.jobs ?? []) as Job[];
    const scope = JSON.stringify([page, pendingOnly, jobsPriority, jobsSearchDebounced.query]);
    const preserveSelection = jobsSelectionScope.current === scope;
    jobsSelectionScope.current = scope;
    const visibleIds = new Set(refreshedJobs.map(job => job.id));
    setJobs(refreshedJobs);
    // Refreshes after a single action keep the rest of the visible batch checked.
    // New pages/filters and jobs no longer in the results must not leave hidden selections.
    setSelectedJobs(previous => preserveSelection ? new Set([...previous].filter(id => visibleIds.has(id))) : new Set());
    } catch (error) {
      if (request === jobsRequest.current) setJobsError(error instanceof Error ? error.message : "Could not load jobs.");
    } finally {
      if (request === jobsRequest.current) setJobsLoading(false);
    }
  }

  async function loadStaleFlags() {
    setStaleFlagsLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/jobs/stale-flags`, {
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      if (!res.ok) {
        console.error("loadStaleFlags API error", res.status);
        setStaleFlagGroups([]);
        return;
      }
      const json = (await res.json()) as StaleFlagApiResponse;
      setStaleFlagGroups(json.groups ?? []);
    } finally {
      setStaleFlagsLoading(false);
    }
  }

  async function resolveStaleFlag(
    jobId: string,
    action: "delete_job" | "dismiss",
  ) {
    const target = staleFlagGroups.find((g) => g.job.id === jobId);
    const label = target?.job.title || "this job";
    const confirmMsg =
      action === "delete_job"
        ? `Delete "${label}" and close ${target?.openCount ?? 0} report${
            (target?.openCount ?? 0) === 1 ? "" : "s"
          }? The job will be removed from the public feed.`
        : `Dismiss ${target?.openCount ?? 0} report${
            (target?.openCount ?? 0) === 1 ? "" : "s"
          } for "${label}"? The listing stays live.`;
    if (!window.confirm(confirmMsg)) return;

    setResolvingStaleJobId(jobId);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/admin/jobs/stale-flags/resolve", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session?.access_token ?? ""}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ jobId, action }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        resolvedCount?: number;
      };
      if (!res.ok) {
        alert(json.error ?? `Action failed (${res.status})`);
        return;
      }
      showToast(
        action === "delete_job"
          ? `Job deleted — ${json.resolvedCount ?? 0} report${
              json.resolvedCount === 1 ? "" : "s"
            } closed.`
          : `Dismissed ${json.resolvedCount ?? 0} report${
              json.resolvedCount === 1 ? "" : "s"
            }.`,
      );
      await Promise.all([loadStaleFlags(), loadPendingCounts()]);
    } finally {
      setResolvingStaleJobId(null);
    }
  }

  async function loadUsers() {
    const requestId = ++usersRequestIdRef.current;
    const searchActive = !!userSearchDebounced.trim();
    const full = usersShowAll || searchActive;
    setUsersLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const params = new URLSearchParams();
      params.set("status", userFilter);
      if (searchActive) params.set("q", userSearchDebounced.trim());
      if (full) {
        params.set("full", "true");
      } else {
        params.set("limit", "50");
      }

      const res = await fetch(`/api/admin/users?${params.toString()}`, {
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      if (!res.ok) {
        // Fallback: direct query (works if RLS allows admin to read all profiles)
        let fallbackQuery = supabase
          .from("profiles")
          .select("user_id, first_name, last_name, display_name, name, email, role, service, verification_status, email_verified, admin_verified, is_approved, is_admin, is_employer, employer_verified, created_at", { count: "exact" })
          .order("created_at", { ascending: false });
        fallbackQuery = full ? fallbackQuery.limit(5000) : fallbackQuery.limit(50);
        let fallback = (await fallbackQuery) as UsersFallbackQueryResult;
        if (fallback.error) {
          let narrowQuery = supabase
            .from("profiles")
            .select("user_id, first_name, last_name, display_name, role, service, verification_status, email_verified, admin_verified, is_approved, is_admin, is_employer, employer_verified, created_at", { count: "exact" })
            .order("created_at", { ascending: false });
          narrowQuery = full ? narrowQuery.limit(5000) : narrowQuery.limit(50);
          fallback = (await narrowQuery) as UsersFallbackQueryResult;
        }
        if (!fallback.error) {
          let rows = (fallback.data ?? []).map((u) => ({
            ...u,
            email: (u as { email?: string | null }).email ?? null,
          })) as UserProfile[];
          rows = rows.filter((u) => userMatchesStatusFilter(u, userFilter));
          if (searchActive) {
            rows = rows.filter((u) => matchesAdminUserSearch(u, userSearchDebounced));
          }
          if (requestId === usersRequestIdRef.current) {
            setUsers(rows);
            setUsersTotalCount(rows.length);
          }
        }
        return;
      }
      const json = (await res.json()) as {
        users?: UserProfile[];
        totalCount?: number;
        full?: boolean;
      };
      const rows = (json.users ?? []) as UserProfile[];
      if (requestId === usersRequestIdRef.current) {
        setUsers(rows);
        setUsersTotalCount(json.totalCount ?? rows.length);
      }
    } finally {
      if (requestId === usersRequestIdRef.current) {
        setUsersLoading(false);
      }
    }
  }

  async function fetchUsersForExport(status: UserStatusFilter): Promise<UserProfile[]> {
    const { data: { session } } = await supabase.auth.getSession();
    const params = new URLSearchParams();
    params.set("status", status);
    params.set("full", "true");
    if (userSearchDebounced.trim()) params.set("q", userSearchDebounced.trim());

    const res = await fetch(`/api/admin/users?${params.toString()}`, {
      headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
    });
    if (!res.ok) throw new Error("export fetch failed");
    const json = (await res.json()) as { users?: UserProfile[] };
    return json.users ?? [];
  }

  async function exportUsersCsv() {
    setUsersExportLoading(true);
    try {
      const rows = await fetchUsersForExport(userFilter);
      if (rows.length === 0) {
        alert("No users to export in this filter.");
        return;
      }
      const labeled = rows.map((u) => ({
        ...u,
        adminList: userFilter === "onboarding" ? "Onboarding" : userFilter === "unverified" ? "Unverified" : userFilter,
      }));
      if (await downloadUsersOutreachCsv(labeled, userFilter)) showToast(`Exported ${rows.length} user${rows.length === 1 ? "" : "s"} to CSV`);
    } catch {
      alert("Could not export users. Try refreshing and signing in again.");
    } finally {
      setUsersExportLoading(false);
    }
  }

  async function exportSignupOutreachCsv() {
    setUsersExportLoading(true);
    try {
      const merged = new Map<string, UserProfile & { adminList: string }>();
      for (const filter of SIGNUP_OUTREACH_EXPORT_FILTERS) {
        const rows = await fetchUsersForExport(filter);
        const label = filter === "onboarding" ? "Onboarding" : "Unverified";
        for (const u of rows) {
          const existing = merged.get(u.user_id);
          if (existing) {
            const lists = new Set(existing.adminList.split("; "));
            lists.add(label);
            existing.adminList = [...lists].sort().join("; ");
          } else {
            merged.set(u.user_id, { ...u, adminList: label });
          }
        }
      }
      const rows = [...merged.values()].sort((a, b) => {
        const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
        const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
        return bTime - aTime;
      });
      if (rows.length === 0) {
        alert("No unverified or onboarding users to export.");
        return;
      }
      if (await downloadUsersOutreachCsv(rows, "signup-outreach")) showToast(`Exported ${rows.length} user${rows.length === 1 ? "" : "s"} (Unverified + Onboarding)`);
    } catch {
      alert("Could not export users. Try refreshing and signing in again.");
    } finally {
      setUsersExportLoading(false);
    }
  }

  async function loadGroups(search = groupSearch) {
    const { data: { session } } = await supabase.auth.getSession();
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    const res = await fetch(`/api/admin/groups${params.toString() ? `?${params.toString()}` : ""}`, {
      headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({} as { error?: string }));
      alert(json.error ?? "Could not load groups.");
      return;
    }
    const json = await res.json();
    setGroups((json.groups ?? []) as AdminGroup[]);
  }

  async function loadFlags() {
    const { data, error } = await supabase
      .from("flags")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) { console.error(error); return; }

    const rawFlags = (data ?? []) as Flag[];

    // Enrich with reporter names and content previews
    const reporterIds = [...new Set(rawFlags.map((f) => f.reporter_id).filter(Boolean))] as string[];
    const postIds = rawFlags.filter((f) => f.content_type === "post").map((f) => f.content_id);
    const unitPostIds = rawFlags.filter((f) => f.content_type === "unit_post").map((f) => f.content_id);
    const unitCommentIds = rawFlags.filter((f) => f.content_type === "unit_post_comment").map((f) => f.content_id);
    const commentIds = rawFlags.filter((f) => f.content_type === "comment").map((f) => f.content_id);
    const messageIds = rawFlags.filter((f) => f.content_type === "message").map((f) => f.content_id);
    const chatroomMessageIds = rawFlags
      .filter((f) => f.content_type === "chatroom_message")
      .map((f) => f.content_id);

    const [profilesRes, postsRes, unitPostsRes, unitCommentsRes, commentsRes, msgsRes, chatroomSnapsRes] = await Promise.all([
      reporterIds.length > 0 ? supabase.from("profiles").select("user_id, first_name, last_name, display_name").in("user_id", reporterIds) : { data: [] },
      postIds.length > 0 ? supabase.from("posts").select("id, user_id, content").in("id", postIds) : { data: [] },
      unitPostIds.length > 0 ? supabase.from("unit_posts").select("id, user_id, content").in("id", unitPostIds) : { data: [] },
      unitCommentIds.length > 0
        ? supabase.from("unit_post_comments").select("id, user_id, content").in("id", unitCommentIds)
        : { data: [] },
      commentIds.length > 0 ? supabase.from("post_comments").select("id, user_id, content").in("id", commentIds) : { data: [] },
      messageIds.length > 0 ? supabase.from("messages").select("id, sender_id, content, gif_url").in("id", messageIds) : { data: [] },
      chatroomMessageIds.length > 0
        ? supabase
            .from("chatroom_flag_snapshots")
            .select("message_id, author_id, body")
            .in("message_id", chatroomMessageIds)
        : { data: [] },
    ]);

    type ProfileRow = { user_id: string; first_name: string | null; last_name: string | null; display_name: string | null };
    type PostRow = { id: string; user_id: string; content: string | null };
    type CommentRow = { id: string; user_id: string; content: string | null };
    type MsgRow = { id: string; sender_id: string; content: string | null; gif_url: string | null };
    type ChatroomSnapRow = { message_id: string; author_id: string; body: string };

    const profileMap = new Map<string, string>();
    ((profilesRes.data ?? []) as ProfileRow[]).forEach((p) => {
      profileMap.set(p.user_id, p.display_name || `${p.first_name || ""} ${p.last_name || ""}`.trim() || "Unknown");
    });

    const contentMap = new Map<string, string>();
    const authorByContentId = new Map<string, string>();
    ((postsRes.data ?? []) as PostRow[]).forEach((c) => {
      contentMap.set(c.id, c.content || "");
      authorByContentId.set(c.id, c.user_id);
    });
    ((unitPostsRes.data ?? []) as PostRow[]).forEach((c) => {
      contentMap.set(c.id, c.content || "");
      authorByContentId.set(c.id, c.user_id);
    });
    ((unitCommentsRes.data ?? []) as CommentRow[]).forEach((c) => {
      contentMap.set(c.id, c.content || "");
      authorByContentId.set(c.id, c.user_id);
    });
    ((commentsRes.data ?? []) as CommentRow[]).forEach((c) => {
      contentMap.set(c.id, c.content || "");
      authorByContentId.set(c.id, c.user_id);
    });
    ((msgsRes.data ?? []) as MsgRow[]).forEach((m) => {
      contentMap.set(m.id, m.content || (m.gif_url ? "[GIF message]" : ""));
      authorByContentId.set(m.id, m.sender_id);
    });
    ((chatroomSnapsRes.data ?? []) as ChatroomSnapRow[]).forEach((s) => {
      // Prefer first snapshot for a message id
      if (!contentMap.has(s.message_id)) {
        contentMap.set(s.message_id, s.body || "");
        authorByContentId.set(s.message_id, s.author_id);
      }
    });

    const authorIds = [...new Set(rawFlags.map((f) => authorByContentId.get(f.content_id)).filter(Boolean))] as string[];
    const { data: authorProfiles } = authorIds.length > 0
      ? await supabase
          .from("profiles")
          .select("user_id, first_name, last_name, display_name, community_flag_count")
          .in("user_id", authorIds)
      : { data: [] };
    type AuthorRow = { user_id: string; first_name: string | null; last_name: string | null; display_name: string | null; community_flag_count: number | null };
    const authorMeta = new Map<string, { name: string; flagCount: number }>();
    ((authorProfiles ?? []) as AuthorRow[]).forEach((p) => {
      authorMeta.set(p.user_id, {
        name: p.display_name || `${p.first_name || ""} ${p.last_name || ""}`.trim() || "Unknown",
        flagCount: p.community_flag_count ?? 0,
      });
    });

    setFlags(rawFlags.map((f) => {
      const aid = authorByContentId.get(f.content_id) ?? null;
      const am = aid ? authorMeta.get(aid) : undefined;
      const cat = f.category as FlagCategory | null;
      const categoryLabel = cat && cat in FLAG_CATEGORY_LABELS ? FLAG_CATEGORY_LABELS[cat] : f.category;
      return {
        ...f,
        category: categoryLabel ?? f.category,
        reporter_name: f.reporter_id ? profileMap.get(f.reporter_id) ?? null : null,
        content_preview: contentMap.get(f.content_id) ?? null,
        content_author_id: aid,
        content_author_name: am?.name ?? null,
        author_community_flag_count: am?.flagCount ?? null,
      };
    }));
  }

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { window.location.href = "/login"; return; }

      const { data: profile } = await supabase
        .from("profiles")
        .select("is_admin")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!profile?.is_admin || (isNativeApp() && !isOwnerAdmin({ userId: user.id, email: user.email, isAdmin: profile.is_admin }))) {
        setLoading(false);
        setAuthorized(false);
        setAdminActorUserId(null);
        return;
      }

      setAuthorized(true);
      setAdminActorUserId(user.id);
      await Promise.all([loadBusinesses(), loadBizClaims(), loadBusinessOrgAdminQueues(), loadJobs(), loadFlags(), loadPendingCounts()]);
      setLoading(false);
    }
    init();
  }, []);

  useEffect(() => {
    if (!authorized) return;
    if (activeTab === "businesses") {
      void loadBusinesses();
      void loadBizClaims();
    }
    if (activeTab === "business_org_pages") void loadBusinessOrgAdminQueues();
    if (activeTab === "jobs") {
      loadJobs(1);
      loadStaleFlags();
    }
    if (activeTab === "groups") loadGroups();
    if (activeTab === "flags") loadFlags();
    if (activeTab === "events") {
      void loadAdminEvents();
      void loadPendingImportEvents();
      void loadMemorials();
      void loadPendingIntlMemorials();
    }
    if (activeTab === "bugs") loadBugReports();
    if (activeTab === "directory") loadDirectory();
    if (activeTab === "engagement") {
      void loadEngagement(engagementRange);
      void loadPageAnalytics(pageAnalyticsRange);
    }
    if (activeTab === "news") void loadNews(newsFilter);
    if (activeTab === "waitlist") void loadWaitlist();
    if (activeTab === "lemon_lot") void loadLemonLot();
  }, [pendingOnly, jobsPriority, jobsSearchDebounced, activeTab, authorized, engagementRange, pageAnalyticsRange, newsFilter, bugsFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => setUserSearchDebounced(userSearch), 350);
    return () => window.clearTimeout(timer);
  }, [userSearch]);

  useEffect(() => {
    if (!authorized || activeTab !== "users") return;
    void loadUsers();
  }, [authorized, activeTab, userFilter, userSearchDebounced, usersShowAll]);

  useEffect(() => {
    if (!authorized) return;
    void loadNewsPendingCount();
  }, [authorized]);

  useEffect(() => {
    function check() {
      setIsMobile(typeof window !== "undefined" && window.innerWidth <= 900);
    }
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useEffect(() => {
    if (!authorized) return;
    const tick = () => void loadPendingCounts();
    const id = window.setInterval(tick, 120_000);
    const onVis = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [authorized]);

  async function approveBusiness(id: string, featured = false) {
    setActionLoading(id);
    const { error } = await supabase
      .from("business_listings")
      .update({ is_approved: true, is_featured: featured })
      .eq("id", id);
    if (error) { alert(error.message); } else { showToast(featured ? "Approved & featured!" : "Approved!"); await Promise.all([loadBusinesses(), loadBizClaims(), loadPendingCounts()]); }
    setActionLoading(null);
  }

  async function approveBizClaim(claimId: string) {
    setActionLoading(`${claimId}-claim-ap`);
    const { error } = await supabase.rpc("approve_business_listing_claim", { p_claim_id: claimId });
    if (error) {
      alert(error.message);
    } else {
      showToast("Ownership claim approved.");
      await Promise.all([loadBizClaims(), loadBusinesses(), loadPendingCounts()]);
    }
    setActionLoading(null);
  }

  function rejectBizClaim(claimId: string) {
    askConfirm("Reject this ownership claim?", async () => {
      setActionLoading(`${claimId}-claim-rj`);
      const { error } = await supabase.rpc("reject_business_listing_claim", { p_claim_id: claimId });
      if (error) {
        alert(error.message);
      } else {
        showToast("Claim rejected.");
        await Promise.all([loadBizClaims(), loadPendingCounts()]);
      }
      setActionLoading(null);
    });
  }

  async function reviewBusinessOrgPage(pageId: string, action: "approve" | "deny") {
    setActionLoading(`${pageId}-business-org-${action}`);
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`/api/business-org-pages/admin/pages/${action}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session?.access_token ?? ""}`,
      },
      body: JSON.stringify({ pageId }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      alert(json.error ?? "Could not review business page.");
    } else {
      showToast(action === "approve" ? "Business / Organization page approved." : "Business / Organization page denied.");
      await Promise.all([loadBusinessOrgAdminQueues(), loadPendingCounts()]);
    }
    setActionLoading(null);
  }

  async function businessOrgListedPageAction(pageId: string, action: "pause" | "resume" | "delete", businessName: string) {
    const confirmMessages = {
      pause: `Pause "${businessName}"? It will be hidden from the public directory. The owner's account is not deleted.`,
      resume: `Resume "${businessName}"? It will appear on the public directory again.`,
      delete: `Delete "${businessName}" permanently? The owner's account is not deleted, but their business page and related products will be removed.`,
    } as const;

    askConfirm(confirmMessages[action], async () => {
      setActionLoading(`${pageId}-business-org-${action}`);
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/business-org-pages/admin/pages/${action}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token ?? ""}`,
        },
        body: JSON.stringify({ pageId }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        alert(json.error ?? `Could not ${action} business page.`);
      } else {
        showToast(
          action === "pause"
            ? "Business page paused."
            : action === "resume"
              ? "Business page resumed."
              : "Business page deleted.",
        );
        await Promise.all([loadBusinessOrgAdminQueues(), loadPendingCounts()]);
      }
      setActionLoading(null);
    });
  }

  async function reviewBusinessOrgClaim(claimId: string, action: "approve" | "deny") {
    setActionLoading(`${claimId}-business-org-claim-${action}`);
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch("/api/business-org-pages/admin/claims", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session?.access_token ?? ""}`,
      },
      body: JSON.stringify({ claimId, action }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      alert(json.error ?? "Could not review business page claim.");
    } else {
      showToast(action === "approve" ? "Business page claim approved." : "Business page claim denied.");
      await Promise.all([loadBusinessOrgAdminQueues(), loadBusinesses(), loadPendingCounts()]);
    }
    setActionLoading(null);
  }

  function revokeListingManager(listingId: string) {
    askConfirm("Remove this user as listing manager? They will lose edit access.", async () => {
      setActionLoading(`${listingId}-revoke-mgr`);
      const { error } = await supabase.from("business_listings").update({ managed_by_user_id: null }).eq("id", listingId);
      if (error) {
        alert(error.message);
      } else {
        showToast("Manager removed.");
        await Promise.all([loadBusinesses(), loadPendingCounts()]);
      }
      setActionLoading(null);
    });
  }

  async function toggleBusinessFeatured(id: string, nextFeatured: boolean) {
    setActionLoading(id);
    const { error } = await supabase
      .from("business_listings")
      .update({ is_featured: nextFeatured })
      .eq("id", id);
    if (error) {
      alert(error.message);
    } else {
      showToast(nextFeatured ? "Listing featured." : "Listing unfeatured.");
      await Promise.all([loadBusinesses(), loadBizClaims(), loadPendingCounts()]);
    }
    setActionLoading(null);
  }

  async function rejectBusiness(id: string) {
    askConfirm("Delete this business listing?", async () => {
      setActionLoading(id);
      const { error } = await supabase.from("business_listings").delete().eq("id", id);
      if (error) { alert(error.message); } else { showToast("Listing removed."); await Promise.all([loadBusinesses(), loadBizClaims(), loadPendingCounts()]); }
      setActionLoading(null);
    });
  }

  async function approveJob(id: string) {
    setActionLoading(id);
    try {
    const { data: { session } } = await supabase.auth.getSession();
    const response = await fetch(`/api/admin/approve-job?id=${id}${insightIds.has(id) ? "&insight=1" : ""}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
    });
    if (!response.ok) throw new Error("Approval failed. Please retry.");
    setSelectedJobs(previous => {
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
    showToast((await response.json()).insightFailed ? "Approved. Request the insight again under live jobs." : "Job approved!");
    await Promise.all([loadJobs(), loadPendingCounts()]);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Approval failed.");
    } finally { setActionLoading(null); }
  }

  async function rejectJob(id: string, notRelevant = false) {
    askConfirm(notRelevant ? "Remove as not relevant? This will gradually lower the rank of similar titles." : "Remove this job posting? Imported listings will be remembered so they do not return. This does not change ranking preferences.", async () => {
      setActionLoading(id);
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/delete-job?id=${id}${notRelevant ? "&reason=not_relevant" : ""}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      if (!res.ok) {
        let err: { error?: string } = {};
        try { err = await res.json(); } catch { /* ignore */ }
        alert(err.error ?? "Delete failed");
      } else {
        showToast("Job removed.");
        setJobs((prev) => prev.filter((j) => j.id !== id));
        await Promise.all([loadJobs(), loadPendingCounts()]);
      }
      setActionLoading(null);
    });
  }

  async function batchApproveJobs() {
    if (selectedJobs.size === 0) return;
    setBatchActing(true);
    const { data: { session } } = await supabase.auth.getSession();
    const ids = [...selectedJobs];
    const results = await Promise.all(ids.map(async (id) => {
      try {
        const response = await fetch(`/api/admin/approve-job?id=${id}${insightIds.has(id) ? "&insight=1" : ""}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
        });
        return { id, ok: response.ok, insightFailed: response.ok && (await response.json()).insightFailed };
      } catch { return { id, ok: false }; }
    }));
    if (results.some(r => r.insightFailed)) alert("Some insights could not be queued. Check live jobs.");
    const approved = results.filter(result => result.ok).length;
    showToast(`${approved} job${approved === 1 ? "" : "s"} approved.${approved < ids.length ? " Some failed; please retry." : ""}`);
    setSelectedJobs(new Set());
    setBatchActing(false);
    await Promise.all([loadJobs(), loadPendingCounts()]);
  }

  async function batchRejectJobs() {
    if (selectedJobs.size === 0) return;
    askConfirm(`Remove ${selectedJobs.size} selected job${selectedJobs.size > 1 ? "s" : ""}? Imported listings will be remembered so they do not return.`, async () => {
      setBatchActing(true);
      const { data: { session } } = await supabase.auth.getSession();
      const ids = [...selectedJobs];
      const results = await Promise.all(ids.map(async (id) => {
        try {
          const response = await fetch(`/api/admin/delete-job?id=${id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
          });
          return { id, ok: response.ok };
        } catch {
          return { id, ok: false };
        }
      }));
      const removed = new Set(results.filter(result => result.ok).map(result => result.id));
      const failed = new Set(results.filter(result => !result.ok).map(result => result.id));
      setJobs((prev) => prev.filter((job) => !removed.has(job.id)));
      showToast(`${removed.size} job${removed.size === 1 ? "" : "s"} removed.${failed.size ? ` ${failed.size} failed; please retry the selected jobs.` : ""}`);
      setSelectedJobs(failed);
      setBatchActing(false);
      await Promise.all([loadJobs(), loadPendingCounts()]);
      setSelectedJobs(failed);
    });
  }

  function toggleJobSelection(id: string) {
    setSelectedJobs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function startEditJob(job: Job) {
    setEditingJob({
      id: job.id,
      title: job.title || "",
      company_name: job.company_name || "",
      location: job.location || "",
      category: job.category || "",
      description: job.description || job.og_description || "",
      apply_url: job.apply_url || "",
      pay_min: job.pay_min != null ? String(job.pay_min) : "",
      pay_max: job.pay_max != null ? String(job.pay_max) : "",
      clearance: job.clearance || "",
      filter_overrides: parseFacetOverrides(job.filter_overrides),
    });
  }

  async function saveJobEdit() {
    if (!editingJob) return;
    setActionLoading(editingJob.id + "-edit");

    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`/api/admin/jobs/${editingJob.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${session?.access_token ?? ""}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: editingJob.title,
        company_name: editingJob.company_name,
        location: editingJob.location,
        category: editingJob.category,
        description: editingJob.description,
        apply_url: editingJob.apply_url,
        pay_min: editingJob.pay_min,
        pay_max: editingJob.pay_max,
        clearance: editingJob.clearance,
        filter_overrides: editingJob.filter_overrides,
      }),
    });

    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      job?: Job;
    };

    if (!res.ok) {
      alert(body.error ?? "Failed to save job.");
      setActionLoading(null);
      return;
    }

    if (body.job) {
      setJobs((prev) => prev.map((job) => (job.id === body.job!.id ? { ...job, ...body.job } : job)));
    }
    setEditingJob(null);
    showToast("Job updated.");
    setActionLoading(null);
  }

  async function deleteUser(user: UserProfile) {
    const label = adminUserDisplayName(user);
    const emailSuffix = user.email ? ` (${user.email})` : "";
    askConfirm(
      `${label}${emailSuffix}`,
      async () => {
        setActionLoading(user.user_id + "-delete");
        try {
          const { data: { session } } = await supabase.auth.getSession();
          const res = await fetch(`/api/admin/delete-user?id=${user.user_id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
          });
          let json: { error?: string } = {};
          try { json = await res.json(); } catch { /* ignore */ }
          if (!res.ok) {
            alert(json.error ?? "Delete failed");
          } else {
            showToast("User permanently deleted.");
            await loadUsers();
            await loadPendingCounts();
          }
        } finally {
          setActionLoading(null);
        }
      },
      {
        title: "Permanently delete this user?",
        detail:
          "This removes their auth account, profile, and related signup data. They can create a fresh account with the same email afterward.",
        confirmLabel: "Delete permanently",
      },
    );
  }

  async function deleteGroup(group: AdminGroup) {
    askConfirm(`Delete the group “${group.name}”? This will remove its members, posts, and join requests.`, async () => {
      setActionLoading(group.id + "-delete");
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch(`/api/admin/groups?id=${group.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
        });
        const json = await res.json().catch(() => ({} as { error?: string }));
        if (!res.ok) {
          alert(json.error ?? "Delete failed");
        } else {
          showToast("Group deleted.");
          await loadGroups();
        }
      } finally {
        setActionLoading(null);
      }
    });
  }

  async function setVerification(userId: string, status: string) {
    setActionLoading(userId + "-verify");
    try {
      if (status === "verified") {
        const target = users.find((u) => u.user_id === userId);
        if (target && blocksSignupApproval(target)) {
          alert("Cannot verify: new signup must finish onboarding with first and last name.");
          return;
        }

        // Use API route — updates DB + sends verification email
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch("/api/admin/verify-user", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token ?? ""}`,
          },
          body: JSON.stringify({ userId }),
        });
        let json: {
          error?: string;
          emailSent?: boolean;
          emailSkippedReason?: string;
          wasAlreadyApproved?: boolean;
        } = {};
        try { json = await res.json(); } catch { /* ignore */ }
        if (!res.ok) {
          alert(json.error ?? "Verification failed");
        } else if (json.emailSent) {
          showToast("User approved — approval email sent.");
          await Promise.all([loadUsers(), loadPendingCounts()]);
        } else if (json.emailSkippedReason === "already_sent") {
          showToast("User approved — approval email was already sent.");
          await Promise.all([loadUsers(), loadPendingCounts()]);
        } else {
          showToast(
            `User approved, but email was not sent${json.emailSkippedReason ? ` (${json.emailSkippedReason})` : ""}. Check server logs.`,
          );
          await Promise.all([loadUsers(), loadPendingCounts()]);
        }
      } else {
        const { error } = await supabase.from("profiles").update({ verification_status: status }).eq("user_id", userId);
        if (error) { alert(error.message); } else { showToast(`Verification set to "${status}"`); await Promise.all([loadUsers(), loadPendingCounts()]); }
      }
    } finally {
      setActionLoading(null);
    }
  }

  async function denyUser(userId: string) {
    if (!confirm("Deny this user's access? They will be blocked from the app.")) return;
    setActionLoading(userId + "-deny");
    try {
      const { error } = await supabase.from("profiles").update({ verification_status: "denied" }).eq("user_id", userId);
      if (error) { alert(error.message); } else { showToast("User denied."); await Promise.all([loadUsers(), loadPendingCounts()]); }
    } finally {
      setActionLoading(null);
    }
  }

  async function viewEodCert(userId: string) {
    setActionLoading(userId + "-cert");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        alert("Session expired. Please sign in again.");
        return;
      }
      const res = await fetch(`/api/admin/verification-cert?userId=${encodeURIComponent(userId)}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        alert(json.error ?? "Could not open EOD certificate.");
        return;
      }
      window.open(json.url, "_blank", "noopener,noreferrer");
    } finally {
      setActionLoading(null);
    }
  }

  async function setProfileFlag(userId: string, flag: string, value: boolean, loadingKey: string, successMsg: string, extraFields?: Record<string, string>) {
    setActionLoading(loadingKey);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/admin/set-profile-flag", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ targetUserId: userId, flag, value, extraFields }),
      });
      const json = await res.json();
      if (!res.ok) { alert(json.error ?? "Update failed"); } else { showToast(successMsg); await loadUsers(); }
    } finally {
      setActionLoading(null);
    }
  }

  async function toggleAdmin(userId: string, current: boolean | null) {
    if (!confirm(`${current ? "Remove" : "Grant"} admin access for this user?`)) return;
    await setProfileFlag(userId, "is_admin", !current, userId + "-admin", current ? "Admin removed." : "Admin granted!");
  }

  async function toggleEmployer(userId: string, current: boolean | null) {
    let extraFields: Record<string, string> | undefined;
    if (!current) {
      const url = window.prompt("Company website URL (optional):", "https://");
      if (url !== null && url.trim() && url.trim() !== "https://") {
        extraFields = { company_website: url.trim() };
      }
    }
    await setProfileFlag(userId, "is_employer", !current, userId + "-employer", !current ? "Employer status granted." : "Employer status removed.", extraFields);
  }

  async function toggleEmployerVerified(userId: string, current: boolean | null) {
    await setProfileFlag(userId, "employer_verified", !current, userId + "-empverify", !current ? "Employer verified!" : "Verification removed.");
  }

  async function dismissFlag(id: string) {
    setActionLoading(id);
    const { error } = await supabase.from("flags").update({ reviewed: true }).eq("id", id);
    if (error) { alert(error.message); } else { showToast("Flag dismissed."); await Promise.all([loadFlags(), loadPendingCounts()]); }
    setActionLoading(null);
  }

  function startEditBiz(biz: BusinessListing) {
    setEditingBiz({
      id: biz.id,
      business_name: biz.business_name || "",
      og_title: biz.og_title || "",
      og_description: biz.og_description || "",
      og_image: biz.og_image || "",
      custom_blurb: biz.custom_blurb || "",
      poc_name: biz.poc_name || "",
      phone_number: biz.phone_number || "",
      contact_email: biz.contact_email || "",
      city_state: biz.city_state || "",
      tags: coerceTagsFromDb(biz.tags),
    });
  }

  async function handleImageUpload(file: File) {
    setUploadingImage(true);
    const prepared = await prepareImageUploadFile(file);
    if (!prepared.ok) {
      alert(prepared.error);
      setUploadingImage(false);
      return;
    }
    file = prepared.file;
    const ext = file.name.split(".").pop() || "jpg";
    const path = `biz-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("business-images").upload(path, file, { upsert: true });
    if (error) { alert("Upload error: " + error.message); setUploadingImage(false); return; }
    const { data } = supabase.storage.from("business-images").getPublicUrl(path);
    setEditingBiz((prev) => prev ? { ...prev, og_image: data.publicUrl } : prev);
    setUploadingImage(false);
  }

  async function saveBizEdit() {
    if (!editingBiz) return;
    setActionLoading(editingBiz.id + "-edit");
    const tagList = normalizeBizTagsInput(editingBiz.tags);
    let { error } = await supabase
      .from("business_listings")
      .update({
        business_name: editingBiz.business_name || null,
        og_title: editingBiz.og_title || null,
        og_description: editingBiz.og_description || null,
        og_image: editingBiz.og_image || null,
        custom_blurb: editingBiz.custom_blurb || null,
        poc_name: editingBiz.poc_name || null,
        phone_number: editingBiz.phone_number || null,
        contact_email: editingBiz.contact_email || null,
        city_state: editingBiz.city_state || null,
        tags: tagList,
      })
      .eq("id", editingBiz.id);
    if (error) {
      const msg = (error as { message?: string }).message?.toLowerCase() ?? "";
      if (msg.includes("tags") && msg.includes("column")) {
        const r2 = await supabase
          .from("business_listings")
          .update({
            business_name: editingBiz.business_name || null,
            og_title: editingBiz.og_title || null,
            og_description: editingBiz.og_description || null,
            og_image: editingBiz.og_image || null,
            custom_blurb: editingBiz.custom_blurb || null,
            poc_name: editingBiz.poc_name || null,
            phone_number: editingBiz.phone_number || null,
            contact_email: editingBiz.contact_email || null,
            city_state: editingBiz.city_state || null,
          })
          .eq("id", editingBiz.id);
        error = r2.error;
      }
    }
    if (error) { alert(error.message); } else { showToast("Listing updated!"); setEditingBiz(null); await loadBusinesses(); }
    setActionLoading(null);
  }

  async function removeFlaggedContent(flag: Flag) {
    if (!confirm(`Permanently delete this ${flag.content_type}?`)) return;
    setActionLoading(flag.id + "-remove");
    const table =
      flag.content_type === "post"
        ? "posts"
        : flag.content_type === "unit_post"
        ? "unit_posts"
        : flag.content_type === "unit_post_comment"
        ? "unit_post_comments"
        : "post_comments";
    const { error } = await supabase.from(table).delete().eq("id", flag.content_id);
    if (error) { alert(error.message); return; }
    await supabase.from("flags").update({ reviewed: true }).eq("id", flag.id);
    showToast(
      flag.content_type === "unit_post"
        ? "Group post removed."
        : flag.content_type === "unit_post_comment"
          ? "Group comment removed."
          : flag.content_type === "post"
            ? "Post removed."
            : "Comment removed.",
    );
    await loadFlags();
    setActionLoading(null);
  }

  async function fetchMemorialMeta() {
    if (!memWizUrl.trim()) return;
    setMemWizFetching(true);
    setMemWizMsg(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/admin/memorial-meta", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ url: memWizUrl.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not load info");
      // og:title is "Name | EOD Warrior Foundation", og:description is "M/D/YYYY"
      if (json.title) setMemWizName(json.title);
      if (json.description) {
        // Parse M/D/YYYY → YYYY-MM-DD for the date input
        const m = json.description.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) setMemWizDate(`${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`);
      }
      if (json.image) setMemWizImage(json.image);
      if (json.bio) setMemWizBio(json.bio);
    } catch (err) {
      setMemWizMsg({ type: "err", text: `Could not get info from that page — fill in manually. (${err instanceof Error ? err.message : String(err)})` });
    } finally {
      setMemWizFetching(false);
    }
  }

  async function saveMemorial() {
    if (!memWizName.trim() || !memWizDate) return;
    const isIntl = memWizPath === "international";
    if (isIntl) {
      const validationError = validateInternationalMemorialInput({
        country: memWizCountry,
        category: memWizCategory,
        service: memWizService,
        name: memWizName,
        deathDate: memWizDate,
        bio: memWizBio,
      });
      if (validationError) {
        setMemWizMsg({ type: "err", text: validationError });
        return;
      }
    }
    setMemWizSaving(true);
    setMemWizMsg(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not logged in");
      const source_url = memWizUrl.trim() || null;
      // Check for duplicate
      if (source_url) {
        const { data: existing } = await supabase.from("memorials").select("id").eq("source_url", source_url).maybeSingle();
        if (existing) { setMemWizMsg({ type: "err", text: "Already imported." }); return; }
      }
      const { error } = await supabase.from("memorials").insert([{
        user_id: user.id,
        name: memWizName.trim(),
        death_date: memWizDate,
        source_url,
        bio: memWizBio.trim() || null,
        photo_url: memWizImage.trim() || null,
        category: memWizCategory,
        service: memWizCategory === "military" && memWizService.trim() ? memWizService.trim() : null,
        is_international: isIntl,
        country: isIntl ? memWizCountry.trim().toUpperCase() : null,
        organization: isIntl && memWizOrganization.trim() ? memWizOrganization.trim() : null,
        // Admins publish international memorials immediately (trigger allows).
        verification_status: "approved",
      }]);
      if (error) throw new Error(error.message);
      const okText = `${memWizName.trim()} added.`;
      resetMemorialWizard();
      setMemWizMsg({ type: "ok", text: okText });
      await Promise.all([loadMemorials(), loadPendingIntlMemorials(), loadPendingCounts()]);
    } catch (err) {
      setMemWizMsg({ type: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setMemWizSaving(false);
    }
  }

  async function loadBugReports() {
    const query = supabase
      .from("bug_reports")
      .select(
        "id, user_id, title, description, message, screenshot_url, page_url, user_agent, status, admin_notes, created_at",
      )
      .order("created_at", { ascending: false });
    const { data, error } =
      bugsFilter === "open" ? await query.eq("status", "new") : await query;
    if (error) {
      console.error(error);
      return;
    }

    const rawRows = data ?? [];
    const reports: BugReport[] = rawRows.map((row) => {
      const r = row as Record<string, unknown>;
      const statusRaw = r.status;
      const status: BugReportStatus =
        statusRaw === "reviewing" || statusRaw === "fixed" || statusRaw === "ignored"
          ? statusRaw
          : "new";
      return {
        id: String(r.id),
        user_id: (r.user_id as string | null) ?? null,
        title: (r.title as string | null) ?? null,
        description: (r.description as string | null) ?? null,
        message: (r.message as string | null) ?? null,
        screenshot_url: (r.screenshot_url as string | null) ?? null,
        page_url: (r.page_url as string | null) ?? null,
        user_agent: (r.user_agent as string | null) ?? null,
        status,
        admin_notes: (r.admin_notes as string | null) ?? null,
        created_at: String(r.created_at ?? ""),
      };
    });

    const userIds = [...new Set(reports.map((r) => r.user_id).filter(Boolean))] as string[];
    if (userIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, first_name, last_name")
        .in("user_id", userIds);
      const nameMap = new Map(
        (profiles ?? []).map((p: { user_id: string; first_name: string | null; last_name: string | null }) => [
          p.user_id,
          `${p.first_name || ""} ${p.last_name || ""}`.trim() || "Unknown",
        ]),
      );
      reports.forEach((r) => {
        r.reporter_name = r.user_id ? (nameMap.get(r.user_id) ?? null) : null;
      });
    }
    setBugReports(reports);
    setBugNotesDraft((prev) => {
      const next = { ...prev };
      for (const r of reports) {
        if (next[r.id] === undefined) next[r.id] = r.admin_notes ?? "";
      }
      return next;
    });
  }

  async function loadWaitlist() {
    setWaitlistLoading(true);
    setWaitlistError(null);
    try {
      const { data, error } = await supabase
        .from("waitlist_signups")
        .select("id, first_name, last_name, email, service, created_at")
        .order("created_at", { ascending: false });
      if (error) {
        setWaitlistError(error.message);
        setWaitlistRows([]);
        return;
      }
      const rows: WaitlistSignupRow[] = [];
      for (const raw of data ?? []) {
        if (isWaitlistSignupRow(raw)) rows.push(raw);
      }
      setWaitlistRows(rows);
    } finally {
      setWaitlistLoading(false);
    }
  }

  function deleteWaitlistSignup(id: string, label: string) {
    askConfirm(`Remove this waitlist entry (${label})?`, async () => {
      const key = `waitlist-${id}`;
      setActionLoading(key);
      try {
        const { error } = await supabase.from("waitlist_signups").delete().eq("id", id);
        if (error) {
          alert(error.message);
          return;
        }
        showToast("Removed from waitlist.");
        await loadWaitlist();
      } finally {
        setActionLoading(null);
      }
    });
  }

  async function loadLemonLot() {
    setLemonLotLoading(true);
    setLemonLotError(null);
    try {
      const { data, error } = await supabase
        .from("marketplace_listings")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) {
        setLemonLotError(error.message);
        setLemonLotRows([]);
        return;
      }
      const rows = (data ?? []) as MarketplaceListingRow[];
      setLemonLotRows(rows);
      const ids = [...new Set(rows.map((r) => r.user_id))];
      if (ids.length === 0) {
        setLemonLotSellerLabels({});
        return;
      }
      const { data: profs, error: perr } = await supabase
        .from("profiles")
        .select("user_id, display_name, first_name, last_name")
        .in("user_id", ids);
      if (perr) {
        console.warn("loadLemonLot profiles", perr.message);
      }
      const map: Record<string, string> = {};
      for (const p of (profs ?? []) as { user_id: string; display_name: string | null; first_name: string | null; last_name: string | null }[]) {
        const uid = p.user_id;
        const n =
          p.display_name?.trim() ||
          `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() ||
          uid.slice(0, 8);
        map[uid] = n;
      }
      setLemonLotSellerLabels(map);
    } catch (e: unknown) {
      setLemonLotError(e instanceof Error ? e.message : String(e));
      setLemonLotRows([]);
    } finally {
      setLemonLotLoading(false);
    }
  }

  function deleteLemonLotListing(id: string, label: string) {
    askConfirm(`Delete Lemon Lot listing “${label}”?`, async () => {
      const key = `lemonlot-${id}`;
      setActionLoading(key);
      try {
        const { error } = await supabase.from("marketplace_listings").delete().eq("id", id);
        if (error) {
          alert(error.message);
          return;
        }
        showToast("Listing deleted.");
        if (lemonLotModalRow?.id === id) setLemonLotModalRow(null);
        await loadLemonLot();
      } finally {
        setActionLoading(null);
      }
    });
  }

  async function saveLemonLotModal() {
    if (!lemonLotModalRow) return;
    const key = `lemonlot-save-${lemonLotModalRow.id}`;
    setActionLoading(key);
    try {
      const r = lemonLotModalRow;
      const { error } = await supabase
        .from("marketplace_listings")
        .update({
          title: r.title.trim(),
          category: r.category,
          subcategory: r.subcategory?.trim() || null,
          description: r.description?.trim() || null,
          price: r.price?.trim() || null,
          location: r.location?.trim() || null,
          status: r.status,
          approved: r.approved,
          featured: r.featured,
          expires_at: r.expires_at,
        })
        .eq("id", r.id);
      if (error) {
        alert(error.message);
        return;
      }
      showToast("Listing updated.");
      setLemonLotModalRow(null);
      await loadLemonLot();
    } finally {
      setActionLoading(null);
    }
  }

  async function updateBugReportStatus(id: string, status: BugReportStatus) {
    setActionLoading(id + "-status");
    try {
      const { error } = await supabase.from("bug_reports").update({ status }).eq("id", id);
      if (error) {
        alert(error.message);
        return;
      }
      showToast("Status updated.");
      await Promise.all([loadBugReports(), loadPendingCounts()]);
    } finally {
      setActionLoading(null);
    }
  }

  async function saveBugReportNotes(id: string) {
    const notes = bugNotesDraft[id] ?? "";
    setActionLoading(id + "-notes");
    try {
      const { error } = await supabase.from("bug_reports").update({ admin_notes: notes.trim() || null }).eq("id", id);
      if (error) {
        alert(error.message);
        return;
      }
      showToast("Notes saved.");
      await loadBugReports();
    } finally {
      setActionLoading(null);
    }
  }

  async function deleteBugReport(id: string) {
    askConfirm("Delete this report?", async () => {
      setActionLoading(id);
      try {
        const { error } = await supabase.from("bug_reports").delete().eq("id", id);
        if (error) {
          alert(error.message);
          return;
        }
        showToast("Report deleted.");
        await Promise.all([loadBugReports(), loadPendingCounts()]);
      } finally {
        setActionLoading(null);
      }
    });
  }

  async function loadMemorials() {
    const { data, error } = await supabase
      .from("memorials")
      .select(
        "id, name, death_date, photo_url, bio, source_url, category, service, is_international, country, organization, verification_status",
      )
      .order("death_date", { ascending: false });
    if (error) { console.error(error); return; }
    setMemorials((data ?? []) as Memorial[]);
  }

  async function loadPendingIntlMemorials() {
    const { data, error } = await supabase
      .from("memorials")
      .select(
        "id, name, death_date, photo_url, bio, source_url, category, service, is_international, country, organization, verification_status",
      )
      .eq("is_international", true)
      .eq("verification_status", "pending")
      .order("death_date", { ascending: false });
    if (error) {
      console.error(error);
      return;
    }
    setPendingIntlMemorials((data ?? []) as Memorial[]);
  }

  async function approveIntlMemorial(id: string) {
    setPendingMemorialActionId(id);
    try {
      const { data, error } = await supabase
        .from("memorials")
        .update({ verification_status: "approved" })
        .eq("id", id)
        .select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error("No rows were updated.");
      showToast("International memorial approved.");
      await Promise.all([loadMemorials(), loadPendingIntlMemorials(), loadPendingCounts()]);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Approve failed.");
    } finally {
      setPendingMemorialActionId(null);
    }
  }

  async function rejectIntlMemorial(id: string, name: string) {
    askConfirm(`Reject memorial “${name}”? This deletes the pending submission.`, async () => {
      setPendingMemorialActionId(id);
      try {
        const { error } = await supabase.from("memorials").delete().eq("id", id);
        if (error) throw new Error(error.message);
        showToast("Pending memorial rejected.");
        await Promise.all([loadMemorials(), loadPendingIntlMemorials(), loadPendingCounts()]);
      } catch (err) {
        alert(err instanceof Error ? err.message : "Reject failed.");
      } finally {
        setPendingMemorialActionId(null);
      }
    });
  }

  async function loadAdminEvents() {
    const { data, error } = await supabase
      .from("events")
      .select("id, user_id, title, description, date, organization, signup_url, image_url, location, event_time, poc_name, poc_phone, created_at, unit_id, visibility, is_approved, source_type, source_url")
      .eq("is_approved", true)
      .order("date", { ascending: false })
      .limit(500);
    if (error) {
      // Fallback if migration not applied yet
      const legacy = await supabase
        .from("events")
        .select("id, user_id, title, description, date, organization, signup_url, image_url, location, event_time, poc_name, poc_phone, created_at, unit_id, visibility")
        .order("date", { ascending: false })
        .limit(500);
      if (legacy.error) {
        console.error("Admin events load error:", legacy.error);
        return;
      }
      setAdminEvents((legacy.data ?? []) as AdminCalendarEvent[]);
      return;
    }
    setAdminEvents((data ?? []) as AdminCalendarEvent[]);
  }

  async function loadPendingImportEvents() {
    const { data, error } = await supabase
      .from("events")
      .select("id, user_id, title, description, date, organization, signup_url, image_url, location, event_time, poc_name, poc_phone, created_at, unit_id, visibility, is_approved, source_type, source_url")
      .eq("is_approved", false)
      .order("date", { ascending: true })
      .limit(500);
    if (error) {
      console.error("Pending import events load error:", error);
      setPendingImportEvents([]);
      return;
    }
    setPendingImportEvents((data ?? []) as AdminCalendarEvent[]);
  }

  async function pullEodwfEventsNow() {
    setEodwfPulling(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/import-eodwf-events", {
        method: "POST",
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || "EODWF import failed");
        return;
      }
      const fetched = json.fetched?.total ?? 0;
      showToast(
        `EODWF pull: ${json.inserted ?? 0} new, ${json.updated ?? 0} updated, ${json.skippedApproved ?? 0} already live (${fetched} fetched)`,
      );
      if (Array.isArray(json.fetchErrors) && json.fetchErrors.length > 0) {
        console.warn("EODWF fetch errors:", json.fetchErrors);
      }
      await Promise.all([loadPendingImportEvents(), loadPendingCounts()]);
    } catch (err) {
      alert(err instanceof Error ? err.message : "EODWF import failed");
    } finally {
      setEodwfPulling(false);
    }
  }

  async function approvePendingEvent(id: string) {
    setPendingEventActionId(id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/approve-event?id=${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || "Approve failed");
        return;
      }
      showToast("Event published to calendar");
      setPendingEventPreviewId((prev) => (prev === id ? null : prev));
      setPendingCounts((prev) => ({ ...prev, events: Math.max(0, prev.events - 1) }));
      await Promise.all([loadPendingImportEvents(), loadAdminEvents(), loadPendingCounts()]);
    } finally {
      setPendingEventActionId(null);
    }
  }

  async function rejectPendingEvent(id: string, title: string) {
    askConfirm(`Reject and delete pending import “${title}”?`, async () => {
      setPendingEventActionId(id);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch(`/api/admin/reject-event?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          alert(json.error || "Reject failed");
          return;
        }
        showToast("Pending event rejected");
        setPendingEventPreviewId((prev) => (prev === id ? null : prev));
        await Promise.all([loadPendingImportEvents(), loadPendingCounts()]);
      } finally {
        setPendingEventActionId(null);
      }
    });
  }

  function sourceTypeLabel(sourceType: string | null | undefined) {
    if (sourceType === "eodwf_calendar") return "EODWF calendar";
    if (sourceType === "eodwf_gathering") return "EODWF monthly gathering";
    if (sourceType === "eodwf_retreat") return "EODWF retreat";
    return sourceType || "Import";
  }

  async function updateAdminEvent() {
    if (!editingEvent || !editingEvent.title.trim() || !editingEvent.date) return;
    setEventEditSaving(true);
    try {
      const { data, error } = await supabase
        .from("events")
        .update({
          title: editingEvent.title.trim(),
          description: editingEvent.description.trim() || null,
          date: editingEvent.date,
          organization: editingEvent.organization.trim() || null,
          signup_url: editingEvent.signup_url.trim() || null,
          image_url: editingEvent.image_url.trim() || null,
          location: editingEvent.location.trim() || null,
          event_time: editingEvent.event_time.trim() || null,
          poc_name: editingEvent.poc_name.trim() || null,
          poc_phone: editingEvent.poc_phone.trim() || null,
        })
        .eq("id", editingEvent.id)
        .select("id");
      if (error) throw new Error(error.message);
      // Defense-in-depth: Supabase returns success with 0 rows when an RLS
      // policy silently blocks an update — see the memorials reversion fix
      // in updateMemorial. If a future RLS regression comes back, this will
      // surface it instead of silently snapping the date back to the old value.
      if (!data || data.length === 0) {
        throw new Error(
          "No rows were updated. You may not have permission to edit this event, or the row was removed."
        );
      }
      showToast("Event updated.");
      setEditingEvent(null);
      await Promise.all([loadAdminEvents(), loadPendingImportEvents()]);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setEventEditSaving(false);
    }
  }

  async function deleteAdminEvent(id: string, title: string) {
    askConfirm(`Delete event “${title}”? This cannot be undone.`, async () => {
      const { error } = await supabase.from("events").delete().eq("id", id);
      if (error) {
        alert(error.message);
        return;
      }
      showToast("Event deleted.");
      await loadAdminEvents();
    });
  }

  async function updateMemorial() {
    if (!editingMemorial || !editingMemorial.name.trim() || !editingMemorial.death_date) return;
    setMemEditSaving(true);
    try {
      const { data, error } = await supabase.from("memorials").update({
        name: editingMemorial.name.trim(),
        death_date: editingMemorial.death_date,
        photo_url: editingMemorial.photo_url.trim() || null,
        bio: editingMemorial.bio.trim() || null,
        source_url: editingMemorial.source_url.trim() || null,
        category: editingMemorial.category,
        service:
          editingMemorial.category === "military" && editingMemorial.service.trim()
            ? editingMemorial.service.trim()
            : null,
        is_international: editingMemorial.is_international,
        country: editingMemorial.is_international
          ? editingMemorial.country.trim().toUpperCase() || null
          : null,
        organization:
          editingMemorial.is_international && editingMemorial.organization.trim()
            ? editingMemorial.organization.trim()
            : null,
      }).eq("id", editingMemorial.id).select("id");
      if (error) throw new Error(error.message);
      // Defense-in-depth: Supabase returns success with 0 rows when an RLS
      // policy silently blocks an update. Catch that explicitly so a future
      // policy regression can never look like a successful save.
      if (!data || data.length === 0) {
        throw new Error(
          "No rows were updated. You may not have permission to edit this memorial, or the row was removed."
        );
      }
      showToast("Memorial updated.");
      setEditingMemorial(null);
      await loadMemorials();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setMemEditSaving(false);
    }
  }

  async function uploadMemorialPhoto(file: File): Promise<string> {
    const prepared = await prepareImageUploadFile(file);
    if (!prepared.ok) throw new Error(prepared.error);
    file = prepared.file;
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `memorials/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await supabase.storage.from("feed-images").upload(path, file, { upsert: false });
    if (error) throw error;
    return supabase.storage.from("feed-images").getPublicUrl(path).data.publicUrl;
  }

  async function handleMemorialAddWizPhotoPick(file: File | null) {
    if (!file) return;
    const pickError = validateImagePick(file);
    if (pickError) {
      alert(pickError);
      return;
    }
    setMemWizPhotoUploading(true);
    try {
      const publicUrl = await uploadMemorialPhoto(file);
      setMemWizImage(publicUrl);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to upload photo.");
    } finally {
      setMemWizPhotoUploading(false);
      if (memorialAddPhotoInputRef.current) memorialAddPhotoInputRef.current.value = "";
    }
  }

  async function handleMemorialPhotoPick(file: File | null) {
    if (!file) return;
    if (!editingMemorial) return;
    const pickError = validateImagePick(file);
    if (pickError) {
      alert(pickError);
      return;
    }
    try {
      setMemPhotoUploading(true);
      const publicUrl = await uploadMemorialPhoto(file);
      setEditingMemorial((prev) => (prev ? { ...prev, photo_url: publicUrl } : prev));
    } catch (err) {
      const msg = (err as { message?: string } | null)?.message || "Failed to upload photo.";
      alert(msg);
    } finally {
      setMemPhotoUploading(false);
    }
  }

  async function uploadEventImage(file: File): Promise<string> {
    const prepared = await prepareImageUploadFile(file);
    if (!prepared.ok) throw new Error(prepared.error);
    file = prepared.file;
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `event-covers/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await supabase.storage.from("feed-images").upload(path, file, { upsert: false });
    if (error) throw error;
    return supabase.storage.from("feed-images").getPublicUrl(path).data.publicUrl;
  }

  async function handleEventPhotoPick(file: File | null) {
    if (!file) return;
    if (!editingEvent) return;
    const pickError = validateImagePick(file);
    if (pickError) {
      alert(pickError);
      return;
    }
    try {
      setEventPhotoUploading(true);
      const publicUrl = await uploadEventImage(file);
      setEditingEvent((prev) => (prev ? { ...prev, image_url: publicUrl } : prev));
    } catch (err) {
      const msg = (err as { message?: string } | null)?.message || "Failed to upload photo.";
      alert(msg);
    } finally {
      setEventPhotoUploading(false);
    }
  }

  async function deleteMemorial(id: string, name: string) {
    askConfirm(`Delete memorial for ${name}? This cannot be undone.`, async () => {
      const { error } = await supabase.from("memorials").delete().eq("id", id);
      if (error) { alert(error.message); return; }
      showToast("Memorial deleted.");
      await loadMemorials();
    });
  }

  async function loadDirectory() {
    const [dirRes, locRes] = await Promise.all([
      supabase.from("unit_directory").select("*").order("created_at", { ascending: false }),
      supabase.from("location_requests").select("*").order("created_at", { ascending: false }),
    ]);
    if (!dirRes.error) setDirectoryEntries((dirRes.data ?? []) as DirectoryEntry[]);
    if (!locRes.error) setLocationRequests((locRes.data ?? []) as LocationRequest[]);
  }

  async function markLocReviewed(id: string) {
    await supabase.from("location_requests").update({ reviewed: true }).eq("id", id);
    setLocationRequests((prev) => prev.map((r) => r.id === id ? { ...r, reviewed: true } : r));
    await loadPendingCounts();
  }

  async function deleteLocRequest(id: string) {
    await supabase.from("location_requests").delete().eq("id", id);
    setLocationRequests((prev) => prev.filter((r) => r.id !== id));
    await loadPendingCounts();
  }

  async function approveDirectoryEntry(id: string) {
    setActionLoading(id);
    const { error } = await supabase.from("unit_directory").update({ is_approved: true }).eq("id", id);
    if (error) { alert(error.message); } else { showToast("Entry approved!"); await Promise.all([loadDirectory(), loadPendingCounts()]); }
    setActionLoading(null);
  }

  async function denyDirectoryEntry(id: string) {
    askConfirm("Delete this directory submission?", async () => {
      setActionLoading(id);
      const { error } = await supabase.from("unit_directory").delete().eq("id", id);
      if (error) { alert(error.message); } else { showToast("Entry removed."); await Promise.all([loadDirectory(), loadPendingCounts()]); }
      setActionLoading(null);
    });
  }

  async function saveDirectoryEdit() {
    if (!editingDirectory) return;
    const name = editingDirectory.name.trim();
    const org = editingDirectory.org_type.trim();
    if (!name || !org) {
      alert("Name and organization type are required.");
      return;
    }
    setDirEditSaving(true);
    try {
      const { error } = await supabase
        .from("unit_directory")
        .update({
          org_type: org,
          name,
          phone: editingDirectory.phone?.trim() || null,
          state: editingDirectory.state?.trim() || null,
          base_city: editingDirectory.base_city?.trim() || null,
          unit_slug: editingDirectory.unit_slug?.trim() || null,
          photo_url: editingDirectory.photo_url?.trim() || null,
        })
        .eq("id", editingDirectory.id);
      if (error) {
        alert(error.message);
      } else {
        showToast("Directory entry updated.");
        setEditingDirectory(null);
        await loadDirectory();
      }
    } finally {
      setDirEditSaving(false);
    }
  }

  const tabStyle = (tab: Tab): React.CSSProperties => ({
    padding: "9px 20px",
    borderRadius: 10,
    border: "none",
    fontWeight: 700,
    fontSize: 14,
    cursor: "pointer",
    background: activeTab === tab ? "#111" : t.badgeBg,
    color: activeTab === tab ? "white" : t.text,
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
  });

  const tabNotifyBadge = (count: number) =>
    count > 0 ? (
      <span
        style={{
          background: "#fbbf24",
          color: "black",
          borderRadius: 20,
          minWidth: 18,
          height: 18,
          fontSize: 10,
          fontWeight: 800,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 5px",
          lineHeight: 1,
          flexShrink: 0,
        }}
      >
        {formatNavBadgeCount(count)}
      </span>
    ) : null;

  const actionBtn = (color: string): React.CSSProperties => ({
    padding: "6px 14px",
    borderRadius: 8,
    border: "none",
    fontWeight: 700,
    fontSize: 13,
    cursor: "pointer",
    background: color,
    color: "white",
  });

  function memorialBioPreview(mem: Memorial, variant: "mobile" | "desktop") {
    const bio = mem.bio?.trim();
    if (!bio) return null;
    const expanded = memorialBioExpandedIds[mem.id] ?? false;
    const likelyNeedsToggle = bio.length > 90 || bio.includes("\n");
    const showToggle = likelyNeedsToggle || expanded;
    const fontSize = variant === "mobile" ? 13 : 12;
    const color = isDark ? "#ffffff" : variant === "mobile" ? t.textMuted : t.textFaint;
    const marginTop = variant === "mobile" ? 8 : 2;
    return (
      <div style={{ marginTop, minWidth: 0, width: "100%" }}>
        <div
          style={{
            fontSize,
            color,
            lineHeight: 1.5,
            wordBreak: "break-word",
            ...(expanded
              ? {}
              : {
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical" as const,
                  overflow: "hidden",
                }),
          }}
        >
          {bio}
        </div>
        {showToggle && (
          <button
            type="button"
            onClick={() =>
              setMemorialBioExpandedIds((prev) => ({
                ...prev,
                [mem.id]: !prev[mem.id],
              }))
            }
            style={{
              marginTop: 6,
              padding: 0,
              border: "none",
              background: "none",
              color: memorialTheme(mem.category, mem.service, memorialThemeOpts(mem)).color,
              fontWeight: 700,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ width: "100%", maxWidth: 1800, margin: "0 auto", padding: "24px 20px", boxSizing: "border-box", background: t.bg, minHeight: "100vh", color: t.text, overflowX: "clip" }}>
        <NavBar />
        <div style={{ marginTop: 40, textAlign: "center", color: t.textMuted }}>Loading...</div>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div style={{ width: "100%", maxWidth: 1800, margin: "0 auto", padding: "24px 20px", boxSizing: "border-box", background: t.bg, minHeight: "100vh", color: t.text, overflowX: "clip" }}>
        <NavBar />
        <div style={{ marginTop: 60, textAlign: "center" }}>
          <div style={{ fontSize: 48 }}>🚫</div>
          <div style={{ fontSize: 22, fontWeight: 900, marginTop: 12 }}>Access Denied</div>
          <div style={{ color: t.textMuted, marginTop: 8 }}>You don&apos;t have admin privileges.</div>
        </div>
      </div>
    );
  }

  const pendingBizCount = businesses.filter((b) => !b.is_approved).length;
  const pendingJobCount = jobs.filter((j) => !j.is_approved).length;
  const unreviewedFlagCount = flags.filter((f) => !f.reviewed).length;
  const adminTotalPending = sumAdminPending(pendingCounts);
  const directoryPendingTotal = pendingCounts.dir + pendingCounts.locReq;

  return (
    <NativeDesktopOnlyGate title="Admin" allowNative={isOwnerAdmin({ userId: currentAuthUser?.id, email: currentAuthUser?.email, isAdmin: authorized && adminActorUserId === currentAuthUser?.id })}>
    <div style={{ width: "100%", maxWidth: 1800, margin: "0 auto", padding: "24px 20px", boxSizing: "border-box", background: t.bg, minHeight: "100vh", color: t.text, overflowX: "clip" }}>
      <NavBar />

      {/* Toast */}
      {toast && (
        <div style={{ position: "fixed", bottom: 24, right: 24, background: "#111", color: "white", padding: "12px 20px", borderRadius: 12, fontWeight: 700, fontSize: 14, zIndex: 9999, boxShadow: "0 4px 20px rgba(0,0,0,0.2)" }}>
          ✓ {toast}
        </div>
      )}

      {/* Confirm Dialog */}
      {confirmDialog && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div style={{ background: t.surface, borderRadius: 16, padding: "28px 32px", maxWidth: 440, width: "100%", boxShadow: "0 8px 40px rgba(0,0,0,0.2)" }}>
            <div style={{ fontWeight: 900, fontSize: 18, marginBottom: 8, color: t.text }}>
              {confirmDialog.title ?? confirmDialog.message}
            </div>
            {confirmDialog.title && (
              <div style={{ fontSize: 15, color: t.text, fontWeight: 700, marginBottom: 10, lineHeight: 1.5 }}>
                {confirmDialog.message}
              </div>
            )}
            {confirmDialog.detail && (
              <div style={{ fontSize: 14, color: t.textMuted, lineHeight: 1.55, marginBottom: 12 }}>
                {confirmDialog.detail}
              </div>
            )}
            <div style={{ fontSize: 14, color: "#ef4444", fontWeight: 700, marginBottom: 24 }}>This action cannot be undone.</div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                onClick={() => setConfirmDialog(null)}
                style={{ padding: "10px 20px", borderRadius: 10, border: `1px solid ${t.border}`, background: t.surface, color: t.text, fontWeight: 700, cursor: "pointer", fontSize: 14 }}
              >
                Cancel
              </button>
              <button
                onClick={() => { confirmDialog.onConfirm(); setConfirmDialog(null); }}
                style={{ padding: "10px 20px", borderRadius: 10, border: "none", background: "#ef4444", color: "white", fontWeight: 700, cursor: "pointer", fontSize: 14 }}
              >
                {confirmDialog.confirmLabel ?? "Continue"}
              </button>
            </div>
          </div>
        </div>
      )}

      {editingDirectory && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 10001, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div style={{ background: t.surface, borderRadius: 16, padding: "24px 28px", maxWidth: 480, width: "100%", boxShadow: "0 8px 40px rgba(0,0,0,0.2)", maxHeight: "90vh", overflow: "auto" }}>
            <div style={{ fontWeight: 900, fontSize: 18, marginBottom: 6, color: t.text }}>Edit directory entry</div>
            <div style={{ fontSize: 13, color: t.textMuted, marginBottom: 16 }}>Update listing details, phone, location, slug, or photo URL.</div>
            <div style={{ display: "grid", gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Organization type</label>
              <input
                value={editingDirectory.org_type}
                onChange={(e) => setEditingDirectory({ ...editingDirectory, org_type: e.target.value })}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Name</label>
              <input
                value={editingDirectory.name}
                onChange={(e) => setEditingDirectory({ ...editingDirectory, name: e.target.value })}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Phone</label>
              <input
                value={editingDirectory.phone ?? ""}
                onChange={(e) => setEditingDirectory({ ...editingDirectory, phone: e.target.value || null })}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>State / region</label>
              <input
                value={editingDirectory.state ?? ""}
                onChange={(e) => setEditingDirectory({ ...editingDirectory, state: e.target.value || null })}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Base / city</label>
              <input
                value={editingDirectory.base_city ?? ""}
                onChange={(e) => setEditingDirectory({ ...editingDirectory, base_city: e.target.value || null })}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Unit slug (groups page)</label>
              <input
                value={editingDirectory.unit_slug ?? ""}
                onChange={(e) => setEditingDirectory({ ...editingDirectory, unit_slug: e.target.value || null })}
                placeholder="e.g. 192d-eod-bn"
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Photo URL</label>
              <input
                value={editingDirectory.photo_url ?? ""}
                onChange={(e) => setEditingDirectory({ ...editingDirectory, photo_url: e.target.value || null })}
                placeholder="https://…"
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              {editingDirectory.photo_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- admin preview
                <img src={editingDirectory.photo_url} alt="" style={{ width: 72, height: 72, borderRadius: 8, objectFit: "cover", border: `1px solid ${t.border}` }} />
              ) : null}
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
              <button
                type="button"
                onClick={() => setEditingDirectory(null)}
                disabled={dirEditSaving}
                style={{ padding: "10px 20px", borderRadius: 10, border: `1px solid ${t.border}`, background: t.surface, color: t.text, fontWeight: 700, cursor: "pointer", fontSize: 14 }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveDirectoryEdit()}
                disabled={dirEditSaving}
                style={{ padding: "10px 20px", borderRadius: 10, border: "none", background: "#1d4ed8", color: "white", fontWeight: 700, cursor: "pointer", fontSize: 14, opacity: dirEditSaving ? 0.7 : 1 }}
              >
                {dirEditSaving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {lemonLotModalRow && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            zIndex: 10002,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <div
            style={{
              background: t.surface,
              borderRadius: 16,
              padding: "24px 28px",
              maxWidth: 520,
              width: "100%",
              boxShadow: "0 8px 40px rgba(0,0,0,0.2)",
              maxHeight: "90vh",
              overflow: "auto",
            }}
          >
            <div style={{ fontWeight: 900, fontSize: 18, marginBottom: 6, color: t.text }}>Edit Lemon Lot listing</div>
            <div style={{ fontSize: 12, color: t.textMuted, marginBottom: 14 }}>
              <span style={{ fontFamily: "monospace" }}>{lemonLotModalRow.id}</span>
              {" · "}
              <Link href={`/profile/${lemonLotModalRow.user_id}`} style={{ color: "#2563eb", fontWeight: 700 }}>
                {lemonLotSellerLabels[lemonLotModalRow.user_id] ?? "Seller profile"}
              </Link>
            </div>
            <div style={{ display: "grid", gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Title</label>
              <input
                value={lemonLotModalRow.title}
                onChange={(e) => setLemonLotModalRow({ ...lemonLotModalRow, title: e.target.value })}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Category</label>
              <input
                list="lemon-lot-admin-categories"
                value={lemonLotModalRow.category}
                onChange={(e) => setLemonLotModalRow({ ...lemonLotModalRow, category: e.target.value })}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <datalist id="lemon-lot-admin-categories">
                {LEMON_LOT_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id} />
                ))}
              </datalist>
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Subcategory (optional)</label>
              <input
                value={lemonLotModalRow.subcategory ?? ""}
                onChange={(e) => setLemonLotModalRow({ ...lemonLotModalRow, subcategory: e.target.value || null })}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Description</label>
              <textarea
                value={lemonLotModalRow.description ?? ""}
                onChange={(e) => setLemonLotModalRow({ ...lemonLotModalRow, description: e.target.value || null })}
                rows={4}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14, resize: "vertical" }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Price</label>
              <input
                value={lemonLotModalRow.price ?? ""}
                onChange={(e) => setLemonLotModalRow({ ...lemonLotModalRow, price: e.target.value || null })}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Location</label>
              <input
                value={lemonLotModalRow.location ?? ""}
                onChange={(e) => setLemonLotModalRow({ ...lemonLotModalRow, location: e.target.value || null })}
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Status</label>
              <select
                value={lemonLotModalRow.status}
                onChange={(e) =>
                  setLemonLotModalRow({
                    ...lemonLotModalRow,
                    status: e.target.value as MarketplaceListingRow["status"],
                  })
                }
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              >
                <option value="active">active</option>
                <option value="expired">expired</option>
                <option value="removed">removed</option>
              </select>
              <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted }}>Expires (local)</label>
              <input
                type="datetime-local"
                value={isoToDatetimeLocalValue(lemonLotModalRow.expires_at)}
                onChange={(e) =>
                  setLemonLotModalRow({ ...lemonLotModalRow, expires_at: datetimeLocalValueToIso(e.target.value) })
                }
                style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.input, color: t.text, fontSize: 14 }}
              />
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: t.text, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={lemonLotModalRow.approved}
                  onChange={(e) => setLemonLotModalRow({ ...lemonLotModalRow, approved: e.target.checked })}
                />
                Approved (public when active and not expired)
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: t.text, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={lemonLotModalRow.featured}
                  onChange={(e) => setLemonLotModalRow({ ...lemonLotModalRow, featured: e.target.checked })}
                />
                Featured
              </label>
              <div style={{ fontSize: 12, color: t.textMuted, paddingTop: 4 }}>
                Listing mode: <strong style={{ color: t.text }}>{lemonLotModalRow.listing_mode}</strong>
                {lemonLotModalRow.external_url ? (
                  <>
                    {" · "}
                    <a href={lemonLotModalRow.external_url} target="_blank" rel="noopener noreferrer" style={{ color: "#2563eb", wordBreak: "break-all" }}>
                      {lemonLotModalRow.external_url}
                    </a>
                  </>
                ) : null}
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 20 }}>
              <button
                type="button"
                onClick={() =>
                  deleteLemonLotListing(lemonLotModalRow.id, displayListingTitle(lemonLotModalRow).slice(0, 80))
                }
                disabled={actionLoading === `lemonlot-${lemonLotModalRow.id}`}
                style={{ ...actionBtn("#ef4444"), marginRight: "auto" }}
              >
                {actionLoading === `lemonlot-${lemonLotModalRow.id}` ? "…" : "Delete listing"}
              </button>
              <button
                type="button"
                onClick={() => setLemonLotModalRow(null)}
                disabled={actionLoading === `lemonlot-save-${lemonLotModalRow.id}`}
                style={{ padding: "10px 20px", borderRadius: 10, border: `1px solid ${t.border}`, background: t.surface, color: t.text, fontWeight: 700, cursor: "pointer", fontSize: 14 }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveLemonLotModal()}
                disabled={actionLoading === `lemonlot-save-${lemonLotModalRow.id}` || !lemonLotModalRow.title.trim()}
                style={{
                  padding: "10px 20px",
                  borderRadius: 10,
                  border: "none",
                  background: "#1d4ed8",
                  color: "white",
                  fontWeight: 700,
                  cursor: "pointer",
                  fontSize: 14,
                  opacity: actionLoading === `lemonlot-save-${lemonLotModalRow.id}` ? 0.7 : 1,
                }}
              >
                {actionLoading === `lemonlot-save-${lemonLotModalRow.id}` ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ maxWidth: 1000, width: "100%", minWidth: 0, margin: "0 auto", boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 20, flexWrap: "wrap" }}>
          <h1 style={{ fontSize: 32, fontWeight: 900, margin: 0, color: t.text, display: "flex", alignItems: "center", gap: 10 }}>
            Admin Panel
            {tabNotifyBadge(adminTotalPending)}
          </h1>
          <span style={{ background: "#fef3c7", color: "#92400e", fontSize: 12, fontWeight: 800, padding: "3px 10px", borderRadius: 20, textTransform: "uppercase", letterSpacing: 0.5 }}>Admin Only</span>
          <a href="/admin/digests" style={{ color: t.textMuted, fontSize: 13, fontWeight: 800, textDecoration: "underline", textUnderlineOffset: 3 }}>
            Digest logs
          </a>
          <Link href="/admin/promotions" style={{ color: t.text, fontWeight: 800, textDecoration: "underline" }}>Promotions review</Link>
        </div>

        {/* Tabs */}
        {isMobile ? <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 24, alignItems: "center" }}>
          <label style={{ display: "grid", gap: 8, width: "100%", fontWeight: 700, color: t.text }}>
            Admin section
            <select value={activeTab} onChange={event => setActiveTab(event.target.value as Tab)} style={{ width: "100%", minWidth: 0, padding: "12px 10px", borderRadius: 10, border: `1px solid ${t.inputBorder}`, background: t.input, color: t.text, fontSize: 16 }}>
              {([
                ["businesses", "Businesses", pendingCounts.biz], ["business_org_pages", "Business Pages", pendingCounts.businessOrgPages],
                ["jobs", "Jobs", pendingCounts.jobs + pendingCounts.jobsStale], ["users", "Users", pendingCounts.users],
                ["groups", "Groups", 0], ["flags", "Flags", pendingCounts.flags],
                ["events", "Events", pendingCounts.events + pendingCounts.scrapbook + pendingCounts.memorialsIntl],
                ["bugs", "Bugs", pendingCounts.bugs], ["directory", "Directory", directoryPendingTotal],
                ["engagement", "Engagement", 0], ["infrastructure", "Infrastructure", 0], ["push", "Push", 0],
                ["news", "News", newsPendingCount], ["waitlist", "Waitlist", 0], ["lemon_lot", "Lemon Lot", 0],
                ["failed_auth", "Failed Auth", pendingCounts.failedAuth],
              ] as const).map(([value, label, count]) => <option key={value} value={value}>{label}{count > 0 ? ` (${formatNavBadgeCount(count)})` : ""}</option>)}
              {isOwnerAdmin({ userId: currentAuthUser?.id, email: currentAuthUser?.email, isAdmin: authorized }) ? <option value="rentals">Rentals</option> : null}
              {process.env.NEXT_PUBLIC_SHARED_PORTAL_AUTH_ENABLED === "1" && isOwnerAdmin({ userId: currentAuthUser?.id, email: currentAuthUser?.email, isAdmin: authorized }) ? <option value="portal_access">Portal access</option> : null}
            </select>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: t.textMuted }}>
            <input type="checkbox" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} /> Pending only
          </label>
        </div> : null}
        <div style={{ display: isMobile ? "none" : "flex", gap: 8, marginTop: 24, flexWrap: "wrap" }}>
          <button type="button" style={tabStyle("businesses")} onClick={() => setActiveTab("businesses")}>
            Businesses
            {tabNotifyBadge(pendingCounts.biz)}
          </button>
          <button type="button" style={tabStyle("business_org_pages")} onClick={() => setActiveTab("business_org_pages")}>
            Business Pages
            {tabNotifyBadge(pendingCounts.businessOrgPages)}
          </button>
          <button type="button" style={tabStyle("jobs")} onClick={() => setActiveTab("jobs")}>
            Jobs
            {tabNotifyBadge(pendingCounts.jobs + pendingCounts.jobsStale)}
          </button>
          <button type="button" style={tabStyle("users")} onClick={() => setActiveTab("users")}>
            Users
            {tabNotifyBadge(pendingCounts.users)}
          </button>
          <button type="button" style={tabStyle("groups")} onClick={() => setActiveTab("groups")}>
            Groups
          </button>
          <button type="button" style={tabStyle("flags")} onClick={() => setActiveTab("flags")}>
            Flags
            {tabNotifyBadge(pendingCounts.flags)}
          </button>
          <button type="button" style={tabStyle("events")} onClick={() => setActiveTab("events")}>
            Events
            {tabNotifyBadge(pendingCounts.events + pendingCounts.scrapbook + pendingCounts.memorialsIntl)}
          </button>
          <button type="button" style={tabStyle("bugs")} onClick={() => setActiveTab("bugs")}>
            Bugs
            {tabNotifyBadge(pendingCounts.bugs)}
          </button>
          <button type="button" style={tabStyle("directory")} onClick={() => setActiveTab("directory")}>
            Directory
            {tabNotifyBadge(directoryPendingTotal)}
          </button>
          <button type="button" style={tabStyle("engagement")} onClick={() => setActiveTab("engagement")}>
            Engagement
          </button>
          <button type="button" style={tabStyle("infrastructure")} onClick={() => setActiveTab("infrastructure")}>
            Infrastructure
          </button>
          <button type="button" style={tabStyle("push")} onClick={() => setActiveTab("push")}>
            Push
          </button>
          <button type="button" style={tabStyle("news")} onClick={() => setActiveTab("news")}>
            News
            {tabNotifyBadge(newsPendingCount)}
          </button>
          <button type="button" style={tabStyle("waitlist")} onClick={() => setActiveTab("waitlist")}>
            Waitlist
          </button>
          <button type="button" style={tabStyle("lemon_lot")} onClick={() => setActiveTab("lemon_lot")}>
            Lemon Lot
          </button>
          {isOwnerAdmin({ userId: currentAuthUser?.id, email: currentAuthUser?.email, isAdmin: authorized }) ? <button type="button" style={tabStyle("rentals")} onClick={() => setActiveTab("rentals")}>Rentals</button> : null}
          {process.env.NEXT_PUBLIC_SHARED_PORTAL_AUTH_ENABLED === "1" && isOwnerAdmin({ userId: currentAuthUser?.id, email: currentAuthUser?.email, isAdmin: authorized }) ? <button type="button" style={tabStyle("portal_access")} onClick={() => setActiveTab("portal_access")}>Portal access</button> : null}
          <button type="button" style={tabStyle("failed_auth")} onClick={() => setActiveTab("failed_auth")}>
            Failed Auth
            {tabNotifyBadge(pendingCounts.failedAuth)}
          </button>

          <label style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, cursor: "pointer", color: t.textMuted }}>
            <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} style={{ width: 16, height: 16, cursor: "pointer" }} />
            Pending only
          </label>
        </div>

        {activeTab === "rentals" && <AdminRentalsPanel />}
        {activeTab === "portal_access" && process.env.NEXT_PUBLIC_SHARED_PORTAL_AUTH_ENABLED === "1" && <PortalAccessAdmin />}

        {/* ── BUSINESSES TAB ── */}
        {activeTab === "businesses" && (
          <div style={{ marginTop: 20 }}>
            {bizClaimsPending.length > 0 && (
              <div
                style={{
                  marginBottom: 20,
                  border: `1px solid ${isDark ? "#854d0e" : "#fcd34d"}`,
                  borderRadius: 14,
                  padding: 16,
                  background: isDark ? "#1c1917" : "#fffbeb",
                }}
              >
                <div style={{ fontWeight: 900, fontSize: 16, color: t.text, marginBottom: 4 }}>Pending ownership claims</div>
                <div style={{ fontSize: 13, color: t.textMuted, marginBottom: 12, lineHeight: 1.45 }}>
                  Approving grants that user edit access for the listing. Other pending claims for the same listing are rejected automatically.
                </div>
                <div style={{ display: "grid", gap: 12 }}>
                  {bizClaimsPending.map((c) => (
                    <div key={c.id} style={{ border: `1px solid ${t.border}`, borderRadius: 10, padding: 12, background: t.surface }}>
                      <div style={{ fontWeight: 800, color: t.text }}>{c.listing_label}</div>
                      <div style={{ fontSize: 13, color: t.textMuted, marginTop: 4 }}>Claimant: {c.claimant_label}</div>
                      <div style={{ fontSize: 12, color: t.textFaint, marginTop: 2 }}>Requested {new Date(c.created_at).toLocaleString()}</div>
                      <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          style={{ ...actionBtn("#16a34a"), display: "flex", alignItems: "center", gap: 5 }}
                          disabled={actionLoading === `${c.id}-claim-ap`}
                          onClick={() => void approveBizClaim(c.id)}
                        >
                          {actionLoading === `${c.id}-claim-ap` && <span className="btn-spinner" />}
                          Approve
                        </button>
                        <button
                          type="button"
                          style={{ ...actionBtn("#6b7280"), display: "flex", alignItems: "center", gap: 5 }}
                          disabled={actionLoading === `${c.id}-claim-rj`}
                          onClick={() => rejectBizClaim(c.id)}
                        >
                          {actionLoading === `${c.id}-claim-rj` && <span className="btn-spinner" />}
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {businesses.length === 0 && (
              <div style={{ padding: 32, textAlign: "center", color: t.textFaint, border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface }}>
                {pendingOnly ? "No pending business submissions." : "No business listings found."}
              </div>
            )}
            <div style={{ display: "grid", gap: 14 }}>
              {businesses.map((biz) => (
                <div key={biz.id} style={{ border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface, overflow: "hidden" }}>
                  <div style={{ display: "flex", gap: 0 }}>
                    {biz.og_image && (
                      <img src={biz.og_image} alt="" style={{ width: 140, height: 110, objectFit: "cover", flexShrink: 0 }} />
                    )}
                    <div style={{ padding: 16, flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                        <div>
                          <div style={{ fontWeight: 900, fontSize: 17, color: t.text }}>{biz.business_name || biz.og_title || biz.og_site_name || "Unnamed"}</div>
                          <a href={biz.website_url} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: "#1d4ed8", wordBreak: "break-all" }}>{biz.website_url}</a>
                          {biz.custom_blurb && <div style={{ marginTop: 6, fontSize: 14, color: t.textMuted, lineHeight: 1.5 }}>{biz.custom_blurb}</div>}
                          {biz.og_description && !biz.custom_blurb && <div style={{ marginTop: 6, fontSize: 13, color: t.textMuted, lineHeight: 1.5 }}>{biz.og_description}</div>}
                          {(biz.poc_name || biz.phone_number || biz.contact_email || biz.city_state) && (
                            <div style={{ marginTop: 8, display: "grid", gap: 3 }}>
                              {biz.poc_name && <div style={{ fontSize: 12, color: t.textMuted }}><strong style={{ color: t.text }}>POC:</strong> {biz.poc_name}</div>}
                              {biz.phone_number && <div style={{ fontSize: 12, color: t.textMuted }}><strong style={{ color: t.text }}>Phone:</strong> {biz.phone_number}</div>}
                              {biz.contact_email && <div style={{ fontSize: 12, color: t.textMuted }}><strong style={{ color: t.text }}>Email:</strong> {biz.contact_email}</div>}
                              {biz.city_state && <div style={{ fontSize: 12, color: t.textMuted }}><strong style={{ color: t.text }}>Location:</strong> {biz.city_state}</div>}
                            </div>
                          )}
                          <BizListingTagChips tags={coerceTagsFromDb(biz.tags)} />
                          {biz.managed_by_user_id && biz.is_approved ? (
                            <div style={{ marginTop: 8, fontSize: 12, color: t.textMuted, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <span>
                                <strong style={{ color: t.text }}>Claimed by:</strong>{" "}
                                <Link
                                  href={`/profile/${biz.managed_by_user_id}`}
                                  style={{ color: "#1d4ed8", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 2 }}
                                >
                                  {bizManagerLabels[biz.managed_by_user_id] ?? `${biz.managed_by_user_id.slice(0, 8)}…`}
                                </Link>
                              </span>
                              <button
                                type="button"
                                style={{ ...actionBtn("#6b7280"), fontSize: 11, padding: "4px 9px" }}
                                disabled={actionLoading === `${biz.id}-revoke-mgr`}
                                onClick={() => revokeListingManager(biz.id)}
                              >
                                {actionLoading === `${biz.id}-revoke-mgr` && <span className="btn-spinner" />}
                                Revoke manager
                              </button>
                            </div>
                          ) : null}
                          <div style={{ marginTop: 6, fontSize: 12, color: t.textFaint }}>{new Date(biz.created_at).toLocaleDateString()}</div>
                        </div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
                          {biz.is_approved ? (
                            <>
                              <span style={{ background: "#dcfce7", color: "#15803d", fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 20 }}>Approved</span>
                              {!biz.is_featured && (
                                <button style={{ ...actionBtn("#f59e0b"), display: "flex", alignItems: "center", gap: 5 }} disabled={actionLoading === biz.id} onClick={() => toggleBusinessFeatured(biz.id, true)}>
                                  {actionLoading === biz.id && <span className="btn-spinner" />}
                                  Feature
                                </button>
                              )}
                              {biz.is_featured && (
                                <>
                                  <span style={{ background: "#fef3c7", color: "#92400e", fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 20 }}>Featured</span>
                                  <button style={{ ...actionBtn("#92400e"), display: "flex", alignItems: "center", gap: 5 }} disabled={actionLoading === biz.id} onClick={() => toggleBusinessFeatured(biz.id, false)}>
                                    {actionLoading === biz.id && <span className="btn-spinner" />}
                                    Unfeature
                                  </button>
                                </>
                              )}
                            </>
                          ) : (
                            <>
                              <button style={{ ...actionBtn("#16a34a"), display: "flex", alignItems: "center", gap: 5 }} disabled={actionLoading === biz.id} onClick={() => approveBusiness(biz.id, false)}>
                                {actionLoading === biz.id && <span className="btn-spinner" />}
                                Approve
                              </button>
                              <button style={{ ...actionBtn("#f59e0b"), display: "flex", alignItems: "center", gap: 5 }} disabled={actionLoading === biz.id} onClick={() => approveBusiness(biz.id, true)}>
                                {actionLoading === biz.id && <span className="btn-spinner" />}
                                Approve + Feature
                              </button>
                            </>
                          )}
                          <button style={{ ...actionBtn("#ef4444"), display: "flex", alignItems: "center", gap: 5 }} disabled={actionLoading === biz.id} onClick={() => rejectBusiness(biz.id)}>
                            {actionLoading === biz.id && <span className="btn-spinner" />}
                            Delete
                          </button>
                          <button
                            style={actionBtn(editingBiz?.id === biz.id ? "#6b7280" : "#374151")}
                            onClick={() => editingBiz?.id === biz.id ? setEditingBiz(null) : startEditBiz(biz)}
                          >
                            {editingBiz?.id === biz.id ? "Cancel" : "Edit"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                  {/* Inline edit form */}
                  {editingBiz?.id === biz.id && (
                    <div style={{ borderTop: `1px solid ${t.border}`, padding: 16, background: t.bg, display: "grid", gap: 10 }}>
                      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 2, color: t.text }}>Edit Listing</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, display: "block", marginBottom: 4 }}>Business Name</label>
                          <input
                            value={editingBiz.business_name}
                            onChange={(e) => setEditingBiz({ ...editingBiz, business_name: e.target.value })}
                            style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${t.inputBorder}`, fontSize: 14, boxSizing: "border-box", background: t.input, color: t.text }}
                            placeholder="Business Name"
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, display: "block", marginBottom: 4 }}>OG Title</label>
                          <input
                            value={editingBiz.og_title}
                            onChange={(e) => setEditingBiz({ ...editingBiz, og_title: e.target.value })}
                            style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${t.inputBorder}`, fontSize: 14, boxSizing: "border-box", background: t.input, color: t.text }}
                            placeholder="Page title from website"
                          />
                        </div>
                      </div>
                      <div>
                        <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, display: "block", marginBottom: 4 }}>Description / Blurb</label>
                        <textarea
                          value={editingBiz.custom_blurb || editingBiz.og_description}
                          onChange={(e) => setEditingBiz({ ...editingBiz, custom_blurb: e.target.value })}
                          rows={3}
                          style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${t.inputBorder}`, fontSize: 14, resize: "vertical", boxSizing: "border-box", background: t.input, color: t.text }}
                          placeholder="Custom description shown on the listing"
                        />
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, display: "block", marginBottom: 4 }}>POC Information</label>
                          <input
                            value={editingBiz.poc_name}
                            onChange={(e) => setEditingBiz({ ...editingBiz, poc_name: e.target.value })}
                            style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${t.inputBorder}`, fontSize: 14, boxSizing: "border-box", background: t.input, color: t.text }}
                            placeholder="Point of contact name"
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, display: "block", marginBottom: 4 }}>Phone Number</label>
                          <input
                            value={editingBiz.phone_number}
                            onChange={(e) => setEditingBiz({ ...editingBiz, phone_number: e.target.value })}
                            style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${t.inputBorder}`, fontSize: 14, boxSizing: "border-box", background: t.input, color: t.text }}
                            placeholder="(555) 555-5555"
                          />
                        </div>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, display: "block", marginBottom: 4 }}>Email</label>
                          <input
                            value={editingBiz.contact_email}
                            onChange={(e) => setEditingBiz({ ...editingBiz, contact_email: e.target.value })}
                            style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${t.inputBorder}`, fontSize: 14, boxSizing: "border-box", background: t.input, color: t.text }}
                            placeholder="support@example.org"
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, display: "block", marginBottom: 4 }}>City / State</label>
                          <input
                            value={editingBiz.city_state}
                            onChange={(e) => setEditingBiz({ ...editingBiz, city_state: e.target.value })}
                            style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${t.inputBorder}`, fontSize: 14, boxSizing: "border-box", background: t.input, color: t.text }}
                            placeholder="City, State"
                          />
                        </div>
                      </div>
                      <BizListingTagsField
                        value={editingBiz.tags}
                        onChange={(next) => setEditingBiz({ ...editingBiz, tags: next })}
                      />
                      <div>
                        <label style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, display: "block", marginBottom: 4 }}>Photo</label>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          {editingBiz.og_image && (
                            <img src={editingBiz.og_image} alt="" style={{ width: 80, height: 60, objectFit: "cover", borderRadius: 6, border: `1px solid ${t.border}` }} />
                          )}
                          <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 6 }}>
                            <input
                              value={editingBiz.og_image}
                              onChange={(e) => setEditingBiz({ ...editingBiz, og_image: e.target.value })}
                              style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${t.inputBorder}`, fontSize: 13, boxSizing: "border-box", background: t.input, color: t.text }}
                              placeholder="Image URL (paste or upload below)"
                            />
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <label style={{ padding: "6px 12px", borderRadius: 8, background: "#374151", color: "white", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                                {uploadingImage ? "Uploading..." : "Upload Photo"}
                                <input
                                  type="file"
                                  accept="image/*"
                                  style={{ display: "none" }}
                                  disabled={uploadingImage}
                                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImageUpload(f); }}
                                />
                              </label>
                              {editingBiz.og_image && (
                                <button style={{ ...actionBtn("#ef4444"), fontSize: 12 }} onClick={() => setEditingBiz({ ...editingBiz, og_image: "" })}>
                                  Remove Photo
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", paddingTop: 4 }}>
                        <button style={actionBtn("#6b7280")} onClick={() => setEditingBiz(null)}>Cancel</button>
                        <button
                          style={actionBtn("#16a34a")}
                          disabled={actionLoading === editingBiz.id + "-edit" || uploadingImage}
                          onClick={saveBizEdit}
                        >
                          {actionLoading === editingBiz.id + "-edit" ? "Saving..." : "Save Changes"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── BUSINESS / ORG PAGES TAB ── */}
        {activeTab === "business_org_pages" && (
          <div style={{ marginTop: 20, display: "grid", gap: 18 }}>
            <section style={{ border: `1px solid ${t.border}`, borderRadius: 14, padding: 14, background: t.surface }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Listed Business Pages</h2>
                  <p style={{ margin: "6px 0 0", color: t.textMuted, fontSize: 13 }}>
                    Approved, active pages shown on the public directory.
                  </p>
                </div>
                <Link href="/business-org" style={{ color: "#2563eb", fontWeight: 800, fontSize: 13 }}>
                  View public directory
                </Link>
              </div>
              <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
                {businessOrgListedPages.length === 0 ? (
                  <div style={{ color: t.textFaint }}>No listed business pages yet.</div>
                ) : (
                  businessOrgListedPages.map((page) => (
                    <article key={page.id} style={{ border: `1px solid ${t.border}`, borderRadius: 12, padding: 12, background: t.surface }}>
                      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                        <div style={{ width: 96, height: 62, borderRadius: 12, border: `1px solid ${t.border}`, background: t.surface, display: "grid", placeItems: "center", overflow: "hidden", flexShrink: 0 }}>
                          <img src={page.logo_url} alt={`${page.business_name} logo`} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 900, color: t.text, fontSize: 16 }}>{page.business_name}</div>
                          <div style={{ fontSize: 13, color: t.textMuted, marginTop: 3 }}>
                            {[page.page_type, page.location, page.business_email].filter(Boolean).join(" · ")}
                          </div>
                          <div style={{ fontSize: 13, color: t.textMuted, marginTop: 3 }}>
                            Status: {page.verification_status}
                            {page.website_url ? ` · ${page.website_url}` : ""}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                          <Link href={`/business-org/${page.id}`} style={{ ...actionBtn("#2563eb"), textDecoration: "none" }}>
                            Open page
                          </Link>
                          <button
                            type="button"
                            style={{ ...actionBtn("#f59e0b"), display: "flex", alignItems: "center", gap: 5 }}
                            disabled={actionLoading === `${page.id}-business-org-pause`}
                            onClick={() => void businessOrgListedPageAction(page.id, "pause", page.business_name)}
                          >
                            {actionLoading === `${page.id}-business-org-pause` && <span className="btn-spinner" />}
                            Pause
                          </button>
                          <button
                            type="button"
                            style={{ ...actionBtn("#ef4444"), display: "flex", alignItems: "center", gap: 5 }}
                            disabled={actionLoading === `${page.id}-business-org-delete`}
                            onClick={() => void businessOrgListedPageAction(page.id, "delete", page.business_name)}
                          >
                            {actionLoading === `${page.id}-business-org-delete` && <span className="btn-spinner" />}
                            Delete
                          </button>
                        </div>
                      </div>
                      <p style={{ color: t.textMuted, lineHeight: 1.45, margin: "10px 0 0" }}>{page.description}</p>
                    </article>
                  ))
                )}
              </div>
            </section>

            <section style={{ border: `1px solid ${t.border}`, borderRadius: 14, padding: 14, background: t.surface }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Paused Business Pages</h2>
                <p style={{ margin: "6px 0 0", color: t.textMuted, fontSize: 13 }}>
                  Approved pages hidden from the public directory. Owner accounts remain active.
                </p>
              </div>
              <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
                {businessOrgPausedPages.length === 0 ? (
                  <div style={{ color: t.textFaint }}>No paused business pages.</div>
                ) : (
                  businessOrgPausedPages.map((page) => (
                    <article key={page.id} style={{ border: `1px solid ${t.border}`, borderRadius: 12, padding: 12, background: t.surface }}>
                      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                        <div style={{ width: 96, height: 62, borderRadius: 12, border: `1px solid ${t.border}`, background: t.surface, display: "grid", placeItems: "center", overflow: "hidden", flexShrink: 0 }}>
                          <img src={page.logo_url} alt={`${page.business_name} logo`} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 900, color: t.text, fontSize: 16 }}>{page.business_name}</div>
                          <div style={{ fontSize: 13, color: t.textMuted, marginTop: 3 }}>
                            {[page.page_type, page.location, page.business_email].filter(Boolean).join(" · ")}
                          </div>
                          <div style={{ fontSize: 13, color: t.textMuted, marginTop: 3 }}>
                            Status: {page.verification_status}
                            {page.website_url ? ` · ${page.website_url}` : ""}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                          <button
                            type="button"
                            style={{ ...actionBtn("#16a34a"), display: "flex", alignItems: "center", gap: 5 }}
                            disabled={actionLoading === `${page.id}-business-org-resume`}
                            onClick={() => void businessOrgListedPageAction(page.id, "resume", page.business_name)}
                          >
                            {actionLoading === `${page.id}-business-org-resume` && <span className="btn-spinner" />}
                            Resume
                          </button>
                          <button
                            type="button"
                            style={{ ...actionBtn("#ef4444"), display: "flex", alignItems: "center", gap: 5 }}
                            disabled={actionLoading === `${page.id}-business-org-delete`}
                            onClick={() => void businessOrgListedPageAction(page.id, "delete", page.business_name)}
                          >
                            {actionLoading === `${page.id}-business-org-delete` && <span className="btn-spinner" />}
                            Delete
                          </button>
                        </div>
                      </div>
                      <p style={{ color: t.textMuted, lineHeight: 1.45, margin: "10px 0 0" }}>{page.description}</p>
                    </article>
                  ))
                )}
              </div>
            </section>

            <section style={{ border: `1px solid ${t.border}`, borderRadius: 14, padding: 14, background: t.surface }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Pending Business / Organization Pages</h2>
              <p style={{ margin: "6px 0 0", color: t.textMuted, fontSize: 13 }}>
                Linked Email Validation is a health check against the owning auth account. Do not approve mismatches.
              </p>
              <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
                {businessOrgPages.length === 0 ? (
                  <div style={{ color: t.textFaint }}>No pending Business / Organization pages.</div>
                ) : (
                  businessOrgPages.map((page) => (
                    <article key={page.id} style={{ border: `1px solid ${t.border}`, borderRadius: 12, padding: 12, background: t.surface }}>
                      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                        <div style={{ width: 96, height: 62, borderRadius: 12, border: `1px solid ${t.border}`, background: t.surface, display: "grid", placeItems: "center", overflow: "hidden" }}>
                          <img src={page.logo_url} alt={`${page.business_name} logo`} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 900, color: t.text }}>{page.business_name}</div>
                          <div style={{ fontSize: 13, color: t.textMuted }}>Business Email: {page.business_email}</div>
                          <div style={{ fontSize: 13, color: t.textMuted }}>Linked Account Email: {page.linked_account_email}</div>
                          <div style={{ fontSize: 13, color: t.textMuted }}>Authenticated User Email: {page.owner_auth_email ?? "Unknown"}</div>
                        </div>
                      </div>
                      <p style={{ color: t.textMuted, lineHeight: 1.45 }}>{page.description}</p>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        <span
                          style={{
                            borderRadius: 999,
                            padding: "5px 9px",
                            fontSize: 12,
                            fontWeight: 900,
                            background: page.linked_email_matches_account ? "#dcfce7" : "#fee2e2",
                            color: page.linked_email_matches_account ? "#166534" : "#991b1b",
                          }}
                        >
                          Linked Email Validation: {page.linked_email_matches_account ? "YES" : "NO"}
                        </span>
                        <span style={{ fontSize: 12, color: t.textMuted }}>Review: {page.verification_status}</span>
                        <span style={{ fontSize: 12, color: t.textMuted }}>Status: {page.verification_status}</span>
                        <button
                          type="button"
                          style={{ ...actionBtn("#16a34a"), display: "flex", alignItems: "center", gap: 5 }}
                          disabled={!page.linked_email_matches_account || actionLoading === `${page.id}-business-org-approve`}
                          onClick={() => void reviewBusinessOrgPage(page.id, "approve")}
                        >
                          {actionLoading === `${page.id}-business-org-approve` && <span className="btn-spinner" />}
                          Approve
                        </button>
                        <button
                          type="button"
                          style={{ ...actionBtn("#6b7280"), display: "flex", alignItems: "center", gap: 5 }}
                          disabled={actionLoading === `${page.id}-business-org-deny`}
                          onClick={() => void reviewBusinessOrgPage(page.id, "deny")}
                        >
                          {actionLoading === `${page.id}-business-org-deny` && <span className="btn-spinner" />}
                          Deny
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>

            <section style={{ border: `1px solid ${t.border}`, borderRadius: 14, padding: 14, background: t.surface }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Pending Directory Link Requests</h2>
              <p style={{ margin: "6px 0 0", color: t.textMuted, fontSize: 13 }}>
                Approve a link to send directory visitors to the business profile inside EOD HUB instead of an external website.
              </p>
              <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
                {businessOrgClaims.length === 0 ? (
                  <div style={{ color: t.textFaint }}>No pending business page claims.</div>
                ) : (
                  businessOrgClaims.map((claim) => {
                    const listing = Array.isArray(claim.business_listings) ? claim.business_listings[0] : claim.business_listings;
                    const page = Array.isArray(claim.business_organization_pages) ? claim.business_organization_pages[0] : claim.business_organization_pages;
                    const listingLabel = listing?.business_name || listing?.og_title || listing?.website_url || claim.business_listing_id.slice(0, 8);
                    return (
                      <article key={claim.id} style={{ border: `1px solid ${t.border}`, borderRadius: 12, padding: 12, background: t.surface }}>
                        <div style={{ fontWeight: 900, color: t.text }}>{listingLabel}</div>
                        <div style={{ fontSize: 13, color: t.textMuted, marginTop: 4 }}>Claiming page: {page?.business_name ?? claim.business_org_page_id}</div>
                        <div style={{ fontSize: 13, color: t.textMuted }}>Page email: {page?.business_email ?? "Unknown"}</div>
                        <div style={{ fontSize: 12, color: t.textFaint, marginTop: 2 }}>Requested {new Date(claim.created_at).toLocaleString()}</div>
                        <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            style={{ ...actionBtn("#16a34a"), display: "flex", alignItems: "center", gap: 5 }}
                            disabled={actionLoading === `${claim.id}-business-org-claim-approve`}
                            onClick={() => void reviewBusinessOrgClaim(claim.id, "approve")}
                          >
                            {actionLoading === `${claim.id}-business-org-claim-approve` && <span className="btn-spinner" />}
                            Approve
                          </button>
                          <button
                            type="button"
                            style={{ ...actionBtn("#6b7280"), display: "flex", alignItems: "center", gap: 5 }}
                            disabled={actionLoading === `${claim.id}-business-org-claim-deny`}
                            onClick={() => void reviewBusinessOrgClaim(claim.id, "deny")}
                          >
                            {actionLoading === `${claim.id}-business-org-claim-deny` && <span className="btn-spinner" />}
                            Deny
                          </button>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        )}

        {/* ── JOBS TAB ── */}
        {activeTab === "jobs" && (
          <div style={{ marginTop: 20 }}>
            <div style={{ marginBottom: 14 }}>
              <button type="button" onClick={() => void sendJobReport()} disabled={reportSending} style={actionBtn("#153d29")}>
                {reportSending ? "Sending…" : "Send Job Report now"}
              </button>
              <p style={{ color: t.textMuted, fontSize: 13, margin: "6px 0 0" }}>Scheduled for 8:00 a.m. Eastern. After a late ingest, approve the jobs here, then send any new unsent listings.</p>
            </div>
            <UpcomingInsights />
            {/* Sub-filter: switch between submission queue and stale-report queue */}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14, alignItems: "center" }}>
              <button
                type="button"
                onClick={() => setJobsSubTab("submissions")}
                style={{
                  padding: "6px 14px",
                  borderRadius: 20,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  border: jobsSubTab === "submissions" ? "none" : `1px solid ${t.border}`,
                  background: jobsSubTab === "submissions" ? "#111" : t.surface,
                  color: jobsSubTab === "submissions" ? "white" : t.badgeText,
                }}
              >
                Submissions
                <span style={{ opacity: 0.7, marginLeft: 6 }}>({pendingCounts.jobs})</span>
              </button>
              <button
                type="button"
                onClick={() => setJobsSubTab("stale")}
                style={{
                  padding: "6px 14px",
                  borderRadius: 20,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  border: jobsSubTab === "stale" ? "none" : `1px solid ${t.border}`,
                  background: jobsSubTab === "stale" ? "#111" : t.surface,
                  color: jobsSubTab === "stale" ? "white" : t.badgeText,
                }}
              >
                Reported Stale
                <span style={{ opacity: 0.7, marginLeft: 6 }}>({staleFlagGroups.filter((g) => g.openCount > 0).length})</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminPostJobOpen(true)}
                style={{
                  marginLeft: "auto",
                  padding: "7px 16px",
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: "pointer",
                  border: "none",
                  background: "#7c3aed",
                  color: "white",
                }}
              >
                + Post Job
              </button>
            </div>

            {jobsSubTab === "stale" && (
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ fontSize: 13, color: t.textMuted }}>
                  Listings flagged by members as broken links, expired postings, or
                  otherwise stale. Verify, then either delete the job or dismiss the
                  reports.
                </div>
                {staleFlagsLoading && (
                  <div style={{ padding: 24, textAlign: "center", color: t.textFaint }}>
                    Loading reports…
                  </div>
                )}
                {!staleFlagsLoading && staleFlagGroups.filter((g) => g.openCount > 0).length === 0 && (
                  <div style={{ padding: 32, textAlign: "center", color: t.textFaint, border: `1px dashed ${t.border}`, borderRadius: 14, background: t.surface }}>
                    No stale-job reports right now.
                  </div>
                )}
                {staleFlagGroups
                  .filter((g) => g.openCount > 0)
                  .map((group) => {
                    const isResolving = resolvingStaleJobId === group.job.id;
                    return (
                      <div
                        key={group.job.id}
                        style={{
                          border: `1px solid ${t.border}`,
                          borderRadius: 14,
                          padding: 16,
                          background: t.surface,
                          display: "grid",
                          gap: 10,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 900, fontSize: 17, color: t.text }}>
                              {group.job.title || "Untitled Job"}
                            </div>
                            <div style={{ marginTop: 4, fontSize: 14, color: t.textMuted }}>
                              {group.job.company_name || "Unknown company"}
                            </div>
                            <div style={{ marginTop: 2, fontSize: 13, color: t.textMuted }}>
                              {[group.job.location, group.job.category].filter(Boolean).join(" · ")}
                            </div>
                            <div style={{ marginTop: 8, display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12, color: t.textFaint, alignItems: "center" }}>
                              {group.job.apply_url && (
                                <a href={group.job.apply_url} target="_blank" rel="noreferrer" style={{ color: "#1d4ed8" }}>
                                  Check link ↗
                                </a>
                              )}
                              {group.job.source_type && (
                                <span style={{ background: t.badgeBg, color: t.badgeText, borderRadius: 20, padding: "1px 8px" }}>
                                  {group.job.source_type}
                                </span>
                              )}
                              <span style={{ background: "#fef9c3", color: "#854d0e", borderRadius: 20, padding: "1px 8px", fontWeight: 800 }}>
                                {group.openCount} report{group.openCount === 1 ? "" : "s"}
                              </span>
                              {group.job.created_at && (
                                <span>Posted {new Date(group.job.created_at).toLocaleDateString()}</span>
                              )}
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              style={{ ...actionBtn("#ef4444"), opacity: isResolving ? 0.6 : 1 }}
                              disabled={isResolving}
                              onClick={() => resolveStaleFlag(group.job.id, "delete_job")}
                            >
                              {isResolving ? "..." : "Delete job"}
                            </button>
                            <button
                              type="button"
                              style={{ ...actionBtn("#6b7280"), opacity: isResolving ? 0.6 : 1 }}
                              disabled={isResolving}
                              onClick={() => resolveStaleFlag(group.job.id, "dismiss")}
                            >
                              Dismiss reports
                            </button>
                          </div>
                        </div>

                        <div style={{ borderTop: `1px dashed ${t.border}`, paddingTop: 10, display: "grid", gap: 8 }}>
                          {group.flags
                            .filter((f) => f.status === "open")
                            .map((flag) => {
                              const reporterName =
                                flag.reporter?.display_name ||
                                [flag.reporter?.first_name, flag.reporter?.last_name].filter(Boolean).join(" ") ||
                                flag.reporter?.email ||
                                "Unknown member";
                              return (
                                <div key={flag.id} style={{ fontSize: 13, color: t.text, lineHeight: 1.45 }}>
                                  <span style={{ background: "#fef3c7", color: "#92400e", fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 20, marginRight: 8 }}>
                                    {STALE_FLAG_REASON_LABELS[flag.reason] ?? flag.reason}
                                  </span>
                                  <strong>{reporterName}</strong>
                                  {flag.reporter?.service && (
                                    <span style={{ color: t.textMuted }}> · {flag.reporter.service}</span>
                                  )}
                                  <span style={{ color: t.textFaint, marginLeft: 8, fontSize: 12 }}>
                                    {new Date(flag.created_at).toLocaleString()}
                                  </span>
                                  {flag.notes && (
                                    <div style={{ marginTop: 4, color: t.textMuted, fontSize: 13, fontStyle: "italic" }}>
                                      “{flag.notes}”
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}

            {jobsSubTab === "submissions" && (
              <>
            <section aria-label="Import health" style={{ marginBottom: 16 }}>
              <strong>Import health</strong>
              <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,210px),1fr))", marginTop: 8 }}>
                {imports.map(run => {
                  const local = run.source === "linkedin";
                  const warning = !["ok","running"].includes(run.status) && !(local && run.status === "no runs recorded");
                  const names: Record<string, string> = { usajobs: "USAJobs", adzuna: "Adzuna", reliefweb: "ReliefWeb", linkedin: "LinkedIn (local)" };
                  return <div key={run.source} role={warning ? "alert" : undefined} style={{ padding: 10, borderRadius: 10, border: "1px solid " + (warning ? "#d97706" : t.border), fontSize: 13 }}>
                    <strong>{names[run.source]} · {warning ? "⚠ " : ""}{run.status}</strong>
                    {run.started_at && <div>{new Date(run.started_at).toLocaleString()}</div>}
                    {run.imported != null && <div>{run.imported} new · {run.refreshed} refreshed · {run.skipped} skipped</div>}
                    {!!run.errors && <div>{run.errors} {run.errors === 1 ? "error" : "errors"} · {run.stage}</div>}
                  </div>;
                })}
              </div>
            </section>
            <JobReviewPreferencesPanel key={jobRulesRevision} targets={excludeJobTypes} queueSize={jobsPriorityCounts.all} onClose={() => setExcludeJobTypes(null)} onChanged={async () => { await Promise.all([loadJobs(), loadPendingCounts()]); }} />
            <label style={{display:"block",color:t.text,fontSize:14,marginBottom:12}}>Search approval listings
              <div style={{display:"flex",gap:8,marginTop:6}}><input type="search" maxLength={200} value={jobsSearch} onChange={event=>{setJobsSearch(event.target.value);setSelectedJobs(new Set());jobsRequest.current++;setJobsLoading(true);}} placeholder="Title, employer, location or description…" style={{width:"100%",minWidth:0,padding:"10px 12px",borderRadius:8,border:"1px solid "+t.border,background:t.input,color:t.text}}/>{jobsSearch?<button type="button" style={actionBtn("#475569")} onClick={()=>{setJobsSearch("");setSelectedJobs(new Set());jobsRequest.current++;setJobsLoading(true);}}>Clear</button>:null}</div>
              <small style={{color:t.textMuted}}>Searches the entire queue as you type. All entered words must match; your priority and pending filters still apply.</small>
            </label>
            <div aria-label="Job priority filters" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
              {([['high', 'Direct EOD'], ['possible', 'Transferable careers'], ['low', 'Low confidence'], ['all', 'Review queue'], ['gold', 'Gold highlights'], ['filtered', 'Filtered out']] as const).map(([value, label]) => (
                <button key={value} aria-pressed={jobsPriority === value} disabled={jobsLoading || batchActing || !!actionLoading} style={{ ...actionBtn(jobsPriority === value ? "#4f46e5" : "#475569"), opacity: jobsLoading ? 0.65 : 1 }} onClick={() => {if(value==="gold")setPendingOnly(false);setJobsPriority(value);}}>{label} ({jobsPriorityCounts[value]})</button>
              ))}
            </div>
            <p style={{ color: t.textMuted, fontSize: 13, marginTop: 0 }}>Highest positive scores first across every source. Every imported job requires manual approval. Direct mission evidence keeps jobs in review even when a title exclusion matches. Check Transferable careers and Low confidence for broader results. Gold highlights and priority rules remain available.</p>
            <nav aria-label="Job review pages" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
              <span role="status" style={{ color: t.textMuted, fontSize: 14 }}>
                {jobsLoading ? "Loading jobs…" : `${jobsTotal.toLocaleString()} matching ${pendingOnly ? "pending " : ""}jobs of ${(jobsPriorityCounts.all + jobsPriorityCounts.filtered).toLocaleString()} total · Page ${jobsPage} of ${Math.max(1, Math.ceil(jobsTotal / jobsPageSize))} · ${jobsPageSize} per page`}
              </span>
              <button style={actionBtn("#475569")} disabled={jobsLoading || batchActing || !!actionLoading || jobsPage === 1} onClick={() => void loadJobs(jobsPage - 1)}>Previous</button>
              <label style={{ color: t.textMuted, fontSize: 13 }}>Page {" "}
                <select aria-label="Choose job review page" value={jobsPage} disabled={jobsLoading || batchActing || !!actionLoading} onChange={event => void loadJobs(Number(event.target.value))} style={{ background: t.surface, color: t.text, border: `1px solid ${t.border}`, borderRadius: 8, padding: 6 }}>
                  {Array.from({ length: Math.max(1, Math.ceil(jobsTotal / jobsPageSize)) }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
                </select>
              </label>
              <button style={actionBtn("#475569")} disabled={jobsLoading || batchActing || !!actionLoading || jobsPage * jobsPageSize >= jobsTotal} onClick={() => void loadJobs(jobsPage + 1)}>Next</button>
              <button style={actionBtn("#475569")} disabled={jobsLoading || batchActing || !!actionLoading} onClick={() => void loadJobs()}>Refresh page</button>
            </nav>
            {jobsError && <p role="alert" style={{ color: "#dc2626" }}>{jobsError}</p>}
            <div style={{ pointerEvents: jobsLoading ? "none" : undefined, opacity: jobsLoading ? 0.5 : 1 }} aria-busy={jobsLoading}>
            {/* Batch toolbar */}
            {jobs.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 700, cursor: "pointer", color: t.textMuted }}>
                  <input
                    type="checkbox"
                    style={{ width: 16, height: 16, cursor: "pointer" }}
                    checked={selectedJobs.size === jobs.length && jobs.length > 0}
                    onChange={(e) => setSelectedJobs(e.target.checked ? new Set(jobs.map((j) => j.id)) : new Set())}
                  />
                  Select this page
                </label>
                {selectedJobs.size > 0 && (
                  <>
                    <span style={{ fontSize: 13, color: t.textMuted }}>{selectedJobs.size} selected</span>
                    <button
                      style={{ ...actionBtn("#16a34a"), opacity: batchActing ? 0.6 : 1 }}
                      disabled={batchActing}
                      onClick={batchApproveJobs}
                    >
                      {batchActing ? "..." : `Approve ${selectedJobs.size}`}
                    </button>
                    <button
                      style={{ ...actionBtn("#ef4444"), opacity: batchActing ? 0.6 : 1 }}
                      disabled={batchActing}
                      onClick={batchRejectJobs}
                    >
                      {batchActing ? "..." : `Delete ${selectedJobs.size}`}
                    </button>
                    <button
                      style={actionBtn("#991b1b")}
                      disabled={batchActing || !!actionLoading || jobsLoading}
                      onClick={() => setExcludeJobTypes(jobs.filter(job => selectedJobs.has(job.id)))}
                    >
                      Exclude exact titles ({selectedJobs.size})
                    </button>
                  </>
                )}
              </div>
            )}
            {jobs.length === 0 && (
              <div style={{ padding: 32, textAlign: "center", color: t.textFaint, border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface }}>
                {jobsSearchDebounced.query ? "No jobs match this search and the selected filters. Try fewer words or clear the search." : jobsPriority !== "all" ? "No jobs in this priority tier. Choose another tier or All jobs." : pendingOnly ? "No pending job submissions." : "No jobs found."}
              </div>
            )}
            <div style={{ display: "grid", gap: 14 }}>
              {jobs.map((job) => (
                <div
                  key={job.id}
                  style={{ border: `1px solid ${selectedJobs.has(job.id) ? "#6366f1" : t.border}`, borderRadius: 14, padding: 16, background: selectedJobs.has(job.id) ? (t.bg === "#fff" || t.bg === "#f9fafb" ? "#f5f3ff" : "#1e1b4b22") : t.surface, transition: "border-color 0.1s",...goldCardStyle(job) }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flex: 1, minWidth: 0 }}>
                      <input
                        type="checkbox"
                        checked={selectedJobs.has(job.id)}
                        onChange={() => toggleJobSelection(job.id)}
                        style={{ width: 16, height: 16, marginTop: 3, cursor: "pointer", flexShrink: 0 }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 900, fontSize: 17, color: t.text }}>{job.title || "Untitled Job"}</div>
                        <JobGoldLabels job={job}/>
                        {jobsPriority === "filtered" && <p>AI flagged as unrelated · {job.job_intake_reviews?.reason}. You can still approve this listing.</p>}
                        {job.review_priority && <div style={{ marginTop: 6, color: t.textMuted, fontSize: 13 }}>
                          <strong style={{ color: job.review_priority.band === "high" ? "#16a34a" : job.review_priority.band === "possible" ? "#d97706" : t.textMuted }}>{job.review_priority.score}/100 · {job.review_priority.band === "high" ? "Direct EOD" : job.review_priority.band === "possible" ? "Transferable career" : "Low confidence"}</strong>
                          <div>{job.review_priority.reasons.slice(0, 4).join(" · ")}</div>
                        </div>}
                        <div style={{ marginTop: 4, fontSize: 14, color: t.textMuted }}>{job.company_name || "Unknown company"}</div>
                        <div style={{ marginTop: 2, fontSize: 13, color: t.textMuted }}>{[job.location, job.category].filter(Boolean).join(" · ")}</div>
                        {job.description && (
                          <div style={{ marginTop: 8, fontSize: 13, color: t.textMuted, lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" as const, overflow: "hidden" }}>
                            {job.description}
                          </div>
                        )}
                        {(job.pay_min != null || job.pay_max != null || job.clearance) && (
                          <div style={{ marginTop: 6, fontSize: 13, color: t.textMuted }}>
                            {job.pay_min != null && job.pay_max != null
                              ? `$${job.pay_min.toLocaleString()}–$${job.pay_max.toLocaleString()}`
                              : job.pay_min != null
                                ? `From $${job.pay_min.toLocaleString()}`
                                : job.pay_max != null
                                  ? `Up to $${job.pay_max.toLocaleString()}`
                                  : null}
                            {(job.pay_min != null || job.pay_max != null) && job.clearance ? " · " : ""}
                            {job.clearance ? `Clearance: ${job.clearance}` : ""}
                          </div>
                        )}
                        <div style={{ marginTop: 6, fontSize: 12, color: t.textFaint, display: "flex", gap: 12, flexWrap: "wrap" }}>
                          {job.apply_url && <a href={job.apply_url} target="_blank" rel="noreferrer" style={{ color: "#1d4ed8" }}>View posting ↗</a>}
                          {job.source_type?.toLowerCase() === "reliefweb" && (job.import_metadata?.source_url || job.apply_url) && (
                            <a href={job.import_metadata?.source_url || job.apply_url || "#"} target="_blank" rel="noreferrer" style={{ color: "#1d4ed8" }}>View on ReliefWeb ↗</a>
                          )}
                          <span>{job.created_at ? new Date(job.created_at).toLocaleDateString() : ""}</span>
                          <span style={{ background: t.badgeBg, color: t.badgeText, borderRadius: 20, padding: "1px 8px" }}>{formatJobSourceBadge(job.source_type)}</span>
                          {job.source_type?.toLowerCase() === "reliefweb" && job.relevance_score != null && (
                            <span style={{ background: job.import_metadata?.strong_match ? "#dcfce7" : t.badgeBg, color: job.import_metadata?.strong_match ? "#15803d" : t.badgeText, borderRadius: 20, padding: "1px 8px", fontWeight: 700 }}>
                              Score: {job.relevance_score}{job.import_metadata?.strong_match ? " · Strong match" : ""}
                            </span>
                          )}
                        </div>
                        {job.source_type?.toLowerCase() === "reliefweb" && (
                          <div style={{ marginTop: 8, fontSize: 12, color: t.textMuted, lineHeight: 1.5 }}>
                            {job.import_metadata?.organization && (
                              <div><strong>Organization:</strong> {job.import_metadata.organization}</div>
                            )}
                            {job.import_metadata?.countries && job.import_metadata.countries.length > 0 && (
                              <div><strong>Countries:</strong> {job.import_metadata.countries.join(", ")}</div>
                            )}
                            {job.import_metadata?.deadline && (
                              <div><strong>Deadline:</strong> {new Date(job.import_metadata.deadline).toLocaleDateString()}</div>
                            )}
                            {job.import_metadata?.matched_keywords && job.import_metadata.matched_keywords.length > 0 && (
                              <div style={{ marginTop: 4, display: "flex", flexWrap: "wrap", gap: 4 }}>
                                {job.import_metadata.matched_keywords.slice(0, 12).map((kw) => (
                                  <span key={kw} style={{ background: t.badgeBg, color: t.badgeText, borderRadius: 12, padding: "2px 8px", fontSize: 11 }}>{kw}</span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
                      <JobHighlightEditor job={job} onChanged={async()=>{await loadJobs();setJobRulesRevision(v=>v+1);}}/>
                      <button
                        style={actionBtn(editingJob?.id === job.id ? "#6b7280" : "#374151")}
                        onClick={() => editingJob?.id === job.id ? setEditingJob(null) : startEditJob(job)}
                      >
                        {editingJob?.id === job.id ? "Cancel" : "Edit"}
                      </button>
                      {job.is_approved && (
                        <span style={{ background: "#dcfce7", color: "#15803d", fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 20 }}>Live</span>
                      )}
                      {!job.is_approved && (
                        <button style={{ ...actionBtn("#16a34a"), display: "flex", alignItems: "center", gap: 5 }} disabled={actionLoading === job.id} onClick={() => approveJob(job.id)}>
                          {actionLoading === job.id && <span className="btn-spinner" />}
                          Approve
                        </button>
                      )}
                      <button style={{ ...actionBtn("#ef4444"), display: "flex", alignItems: "center", gap: 5 }} disabled={actionLoading === job.id} onClick={() => rejectJob(job.id)}>
                        {actionLoading === job.id && <span className="btn-spinner" />}
                        Delete
                      </button>
                      {!job.is_approved && <button style={actionBtn("#b45309")} disabled={!!actionLoading || batchActing} onClick={() => rejectJob(job.id, true)}>Not relevant</button>}
                      <button style={actionBtn("#991b1b")} disabled={!!actionLoading || batchActing} onClick={() => setExcludeJobTypes([job])}>Exclude exact title</button>
                    </div>
                  </div>
                  {job.is_approved ? (insights.isError ? <button onClick={() => insights.refetch()}>Retry loading insights</button> : insights.data && (() => {
                    const row = insights.data.rows.find(r => r.job_id === job.id);
                    return <InsightPanel key={row?.revision ?? job.id} id={job.id} row={row} enabled={insights.data.enabled} />;
                  })()) : <label style={{ display: "block", marginTop: 12, fontSize: 13 }}>
                    <input type="checkbox" disabled={batchActing || actionLoading === job.id} checked={insightIds.has(job.id)} onChange={e => {
                      const next = new Set(insightIds);
                      if (e.target.checked) next.add(job.id); else next.delete(job.id);
                      setInsightIds(next);
                    }} /> <strong>Generate Career Insight</strong>
                    <span style={{display:"block", color:t.textMuted}}>Generate AI-powered career guidance explaining how military EOD experience may translate to this position, including resume recommendations and potential qualification gaps.</span>
                  </label>}
                  {editingJob?.id === job.id && (
                    <div style={{ marginTop: 14, borderTop: `1px dashed ${t.border}`, paddingTop: 14, display: "grid", gap: 12 }}>
                      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                        <label style={{ display: "grid", gap: 6, fontSize: 13, color: t.textMuted }}>
                          Title
                          <input
                            value={editingJob.title}
                            onChange={(e) => setEditingJob({ ...editingJob, title: e.target.value })}
                            style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 10, padding: "8px 12px", background: t.input, color: t.text }}
                          />
                        </label>
                        <label style={{ display: "grid", gap: 6, fontSize: 13, color: t.textMuted }}>
                          Company
                          <input
                            value={editingJob.company_name}
                            onChange={(e) => setEditingJob({ ...editingJob, company_name: e.target.value })}
                            style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 10, padding: "8px 12px", background: t.input, color: t.text }}
                          />
                        </label>
                        <label style={{ display: "grid", gap: 6, fontSize: 13, color: t.textMuted }}>
                          Location
                          <input
                            value={editingJob.location}
                            onChange={(e) => setEditingJob({ ...editingJob, location: e.target.value })}
                            style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 10, padding: "8px 12px", background: t.input, color: t.text }}
                          />
                        </label>
                        <label style={{ display: "grid", gap: 6, fontSize: 13, color: t.textMuted }}>
                          Category
                          <input
                            value={editingJob.category}
                            onChange={(e) => setEditingJob({ ...editingJob, category: e.target.value })}
                            style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 10, padding: "8px 12px", background: t.input, color: t.text }}
                          />
                        </label>
                        <label style={{ display: "grid", gap: 6, fontSize: 13, color: t.textMuted }}>
                          Apply URL
                          <input
                            value={editingJob.apply_url}
                            onChange={(e) => setEditingJob({ ...editingJob, apply_url: e.target.value })}
                            style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 10, padding: "8px 12px", background: t.input, color: t.text }}
                          />
                        </label>
                        <label style={{ display: "grid", gap: 6, fontSize: 13, color: t.textMuted }}>
                          Clearance
                          <input
                            value={editingJob.clearance}
                            onChange={(e) => setEditingJob({ ...editingJob, clearance: e.target.value })}
                            placeholder="Secret, TS/SCI, Public Trust, etc."
                            style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 10, padding: "8px 12px", background: t.input, color: t.text }}
                          />
                        </label>
                        <label style={{ display: "grid", gap: 6, fontSize: 13, color: t.textMuted }}>
                          Pay min (USD)
                          <input
                            type="number"
                            min={0}
                            value={editingJob.pay_min}
                            onChange={(e) => setEditingJob({ ...editingJob, pay_min: e.target.value })}
                            placeholder="80000"
                            style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 10, padding: "8px 12px", background: t.input, color: t.text }}
                          />
                        </label>
                        <label style={{ display: "grid", gap: 6, fontSize: 13, color: t.textMuted }}>
                          Pay max (USD)
                          <input
                            type="number"
                            min={0}
                            value={editingJob.pay_max}
                            onChange={(e) => setEditingJob({ ...editingJob, pay_max: e.target.value })}
                            placeholder="120000"
                            style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 10, padding: "8px 12px", background: t.input, color: t.text }}
                          />
                        </label>
                      </div>
                      <label style={{ display: "grid", gap: 6, fontSize: 13, color: t.textMuted }}>
                        Description
                        <textarea
                          value={editingJob.description}
                          onChange={(e) => setEditingJob({ ...editingJob, description: e.target.value })}
                          rows={10}
                          placeholder="Override imported description or add salary/details here."
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 10, padding: "10px 12px", background: t.input, color: t.text, resize: "vertical" }}
                        />
                      </label>
                      <JobFacetEditor value={editingJob.filter_overrides} onChange={filter_overrides => setEditingJob({ ...editingJob, filter_overrides })} />
                      <div>
                        <button
                          style={actionBtn("#111")}
                          disabled={actionLoading === editingJob.id + "-edit"}
                          onClick={() => void saveJobEdit()}
                        >
                          {actionLoading === editingJob.id + "-edit" ? "Saving..." : "Save Changes"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
            </div>
            <nav aria-label="Job review pages at bottom" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 16 }}>
              <button style={actionBtn("#475569")} disabled={jobsLoading || batchActing || !!actionLoading || jobsPage === 1} onClick={() => void loadJobs(jobsPage - 1)}>Previous</button>
              <span style={{ color: t.textMuted }}>Page {jobsPage} of {Math.max(1, Math.ceil(jobsTotal / jobsPageSize))}</span>
              <button style={actionBtn("#475569")} disabled={jobsLoading || batchActing || !!actionLoading || jobsPage * jobsPageSize >= jobsTotal} onClick={() => void loadJobs(jobsPage + 1)}>Next</button>
            </nav>
              </>
            )}
          </div>
        )}

        {/* ── GROUPS TAB ── */}
        {activeTab === "groups" && (
          <div style={{ marginTop: 20, display: "grid", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 900, fontSize: 18, color: t.text }}>Manage Groups</div>
                <div style={{ marginTop: 3, fontSize: 13, color: t.textMuted }}>
                  Delete groups and their group-specific members, posts, and join requests.
                </div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadGroups(groupSearch);
                }}
                style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
              >
                <input
                  value={groupSearch}
                  onChange={(e) => setGroupSearch(e.target.value)}
                  placeholder="Search groups..."
                  style={{
                    border: `1px solid ${t.inputBorder}`,
                    borderRadius: 10,
                    padding: "8px 12px",
                    background: t.input,
                    color: t.text,
                    minWidth: 220,
                  }}
                />
                <button type="submit" style={actionBtn("#374151")}>Search</button>
                {groupSearch && (
                  <button
                    type="button"
                    style={actionBtn("#6b7280")}
                    onClick={() => {
                      setGroupSearch("");
                      void loadGroups("");
                    }}
                  >
                    Clear
                  </button>
                )}
              </form>
            </div>

            {groups.length === 0 && (
              <div style={{ padding: 32, textAlign: "center", color: t.textFaint, border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface }}>
                No groups found.
              </div>
            )}

            <div style={{ display: "grid", gap: 12 }}>
              {groups.map((group) => (
                <div key={group.id} style={{ border: `1px solid ${t.border}`, borderRadius: 14, padding: 16, background: t.surface }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", gap: 12, minWidth: 0, flex: 1 }}>
                      {group.cover_photo_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={group.cover_photo_url}
                          alt=""
                          style={{ width: 72, height: 72, borderRadius: 12, objectFit: "cover", flexShrink: 0 }}
                        />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <Link href={`/units/${encodeURIComponent(group.slug)}`} style={{ color: t.text, textDecoration: "none", fontWeight: 900, fontSize: 17 }}>
                            {group.name}
                          </Link>
                          {group.type && (
                            <span style={{ background: t.badgeBg, color: t.badgeText, borderRadius: 999, padding: "2px 8px", fontSize: 11, fontWeight: 800, textTransform: "uppercase" }}>
                              {group.type}
                            </span>
                          )}
                        </div>
                        {group.description && (
                          <div style={{ marginTop: 6, color: t.textMuted, fontSize: 13, lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" as const, overflow: "hidden" }}>
                            {group.description}
                          </div>
                        )}
                        <div style={{ marginTop: 8, display: "flex", gap: 12, flexWrap: "wrap", color: t.textFaint, fontSize: 12 }}>
                          <span>{group.member_count} member{group.member_count === 1 ? "" : "s"}</span>
                          <span>{group.post_count} post{group.post_count === 1 ? "" : "s"}</span>
                          <span>Owner: {group.owner_name ?? "Unknown"}</span>
                          {group.created_at && <span>Created {new Date(group.created_at).toLocaleDateString()}</span>}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
                      <Link href={`/units/${encodeURIComponent(group.slug)}`} style={{ ...actionBtn("#374151"), textDecoration: "none" }}>
                        View
                      </Link>
                      <button
                        type="button"
                        style={{ ...actionBtn("#ef4444"), display: "flex", alignItems: "center", gap: 5 }}
                        disabled={actionLoading === group.id + "-delete"}
                        onClick={() => deleteGroup(group)}
                      >
                        {actionLoading === group.id + "-delete" && <span className="btn-spinner" />}
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── FLAGS TAB ── */}
        {activeTab === "flags" && (
          <div style={{ marginTop: 20 }}>
            {flags.length === 0 && (
              <div style={{ padding: 32, textAlign: "center", color: t.textFaint, border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface }}>
                No flags yet.
              </div>
            )}
            <div style={{ display: "grid", gap: 12 }}>
              {flags.map((flag) => (
                <div key={flag.id} style={{ border: `1px solid ${flag.reviewed ? t.border : "#fca5a5"}`, borderRadius: 14, padding: 16, background: flag.reviewed ? t.surface : "#fff5f5" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                        <span style={{ background: flag.content_type === "post" || flag.content_type === "unit_post" ? "#dbeafe" : flag.content_type === "message" || flag.content_type === "chatroom_message" ? "#ede9fe" : "#fef9c3", color: flag.content_type === "post" || flag.content_type === "unit_post" ? "#1d4ed8" : flag.content_type === "message" || flag.content_type === "chatroom_message" ? "#6d28d9" : "#854d0e", fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 20, textTransform: "uppercase" }}>
                          {flag.content_type}
                        </span>
                        {flag.reviewed && <span style={{ background: t.badgeBg, color: t.badgeText, fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>Reviewed</span>}
                        <span style={{ fontSize: 12, color: t.textFaint }}>{new Date(flag.created_at).toLocaleString()}</span>
                      </div>
                      {flag.reporter_name && (
                        <div style={{ fontSize: 13, color: t.textMuted, marginBottom: 4 }}>Flagged by: <strong>{flag.reporter_name}</strong></div>
                      )}
                      {flag.content_preview && (
                        <div style={{ fontSize: 14, color: t.text, lineHeight: 1.5, background: t.surfaceHover, borderRadius: 8, padding: "8px 12px", marginTop: 6, display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical" as const, overflow: "hidden" }}>
                          {flag.content_preview}
                        </div>
                      )}
                      {!flag.content_preview && (
                        <div style={{ fontSize: 13, color: t.textFaint, fontStyle: "italic" }}>Content may have been deleted already.</div>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                      {!flag.reviewed && (
                        <button style={{ ...actionBtn("#6b7280"), display: "flex", alignItems: "center", gap: 5 }} disabled={actionLoading === flag.id} onClick={() => dismissFlag(flag.id)}>
                          {actionLoading === flag.id && <span className="btn-spinner" />}
                          Dismiss
                        </button>
                      )}
                      {flag.content_preview && (
                        <button style={{ ...actionBtn("#ef4444"), display: "flex", alignItems: "center", gap: 5 }} disabled={actionLoading === flag.id + "-remove"} onClick={() => removeFlaggedContent(flag)}>
                          {actionLoading === flag.id + "-remove" && <span className="btn-spinner" />}
                          Remove Content
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── USERS TAB ── */}
        {activeTab === "users" && (
          <div style={{ marginTop: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
              <div style={{ display: "flex", gap: 6 }}>
                {(["all", "pending", "onboarding", "unverified", "verified", "denied"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => {
                      setUserFilter(f);
                      setUsersShowAll(false);
                    }}
                    style={{
                      padding: "6px 14px", borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: "pointer",
                      border: userFilter === f ? "none" : `1px solid ${t.border}`,
                      background: userFilter === f ? "#111" : t.surface,
                      color: userFilter === f ? "white" : t.badgeText,
                    }}
                  >
                    {f === "onboarding" ? "Onboarding" : f === "unverified" ? "Unverified" : f.charAt(0).toUpperCase() + f.slice(1)}
                    {" "}
                    {f === "pending" && userFilter !== f ? (
                      <span style={{ opacity: 0.7 }}>({pendingCounts.users})</span>
                    ) : userFilter === f ? (
                      <span style={{ opacity: 0.7 }}>
                        ({userSearch.trim()
                          ? visibleUsers.length
                          : usersShowAll
                            ? users.length
                            : usersTotalCount || users.length})
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setUsersShowAll(false);
                  }}
                  placeholder="Search name, email, service…"
                  aria-label="Search users"
                  style={{
                    border: `1px solid ${t.inputBorder}`,
                    borderRadius: 10,
                    padding: "8px 12px",
                    background: t.input,
                    color: t.text,
                    minWidth: 220,
                    fontSize: 13,
                  }}
                />
                {userSearch.trim() && (
                  <button
                    type="button"
                    style={actionBtn("#6b7280")}
                    onClick={() => {
                      setUserSearch("");
                      setUsersShowAll(false);
                    }}
                  >
                    Clear
                  </button>
                )}
                {!usersShowAll && !userSearch.trim() && usersTotalCount > users.length && (
                  <button
                    type="button"
                    style={actionBtn("#1d4ed8")}
                    onClick={() => setUsersShowAll(true)}
                  >
                    Show all ({usersTotalCount})
                  </button>
                )}
                {usersShowAll && (
                  <button
                    type="button"
                    style={actionBtn("#6b7280")}
                    onClick={() => setUsersShowAll(false)}
                  >
                    Show first 50
                  </button>
                )}
                <button type="button" onClick={() => void loadUsers()} style={actionBtn("#374151")} disabled={usersLoading}>
                  {usersLoading ? "Loading…" : "↻ Refresh"}
                </button>
                <button
                  type="button"
                  onClick={() => void exportSignupOutreachCsv()}
                  style={{
                    ...actionBtn("#1d4ed8"),
                    opacity: usersExportLoading ? 0.5 : 1,
                    cursor: usersExportLoading ? "not-allowed" : "pointer",
                  }}
                  disabled={usersExportLoading}
                  title="Download Unverified and Onboarding users in one CSV for email outreach"
                >
                  {usersExportLoading ? "Exporting…" : "Export outreach CSV"}
                </button>
                <button
                  type="button"
                  onClick={() => void exportUsersCsv()}
                  style={{
                    ...actionBtn("#374151"),
                    opacity: usersExportLoading || usersTotalCount === 0 ? 0.5 : 1,
                    cursor: usersExportLoading || usersTotalCount === 0 ? "not-allowed" : "pointer",
                  }}
                  disabled={usersExportLoading || usersTotalCount === 0}
                  title="Download users in the current tab only (Unverified, Onboarding, Pending, etc.)"
                >
                  Export tab CSV
                </button>
              </div>
            </div>
            {!usersShowAll && !userSearch.trim() && users.length > 0 && usersTotalCount > users.length && (
              <div style={{ fontSize: 12, color: t.textMuted, marginBottom: 10 }}>
                Showing {users.length} of {usersTotalCount} users in this filter. Use search or Show all for the full list.
              </div>
            )}
            {userSearch.trim() && visibleUsers.length > 0 && (
              <div style={{ fontSize: 12, color: t.textMuted, marginBottom: 10 }}>
                {visibleUsers.length} match{visibleUsers.length === 1 ? "" : "es"} for &ldquo;{userSearch.trim()}&rdquo;
              </div>
            )}
            {visibleUsers.length === 0 && !usersLoading && (
              <div
                style={{
                  padding: 32,
                  textAlign: "center",
                  color: t.textFaint,
                  border: `1px solid ${t.border}`,
                  borderRadius: 14,
                  background: t.surface,
                  marginBottom: 10,
                }}
              >
                {userSearch.trim() ? "No users match your search." : "No users in this filter."}
              </div>
            )}
            <div style={{ display: "grid", gap: 10 }}>
              {visibleUsers.map((u) => {
                const name = adminUserDisplayName(u);
                const isGrandfathered = isGrandfatheredSignupProfile(u);
                const isIncompleteSignup = !!u.signup_incomplete || blocksSignupApproval(u);
                const missingSignupFields =
                  !hasRequiredSignupNames(u) ? signupProfileMissingFields(u).filter((f) => f === "first name" || f === "last name") : [];
                const canVerify = !blocksSignupApproval(u);
                const isVerified = u.verification_status === "verified";
                const isDenied = u.verification_status === "denied";
                const isPending = isAtAdminReviewTier(u);
                const isAwaitingEmail =
                  !isVerified && !isDenied && !isIncompleteSignup && !u.email_verified;
                return (
                  <div key={u.user_id} style={{ border: `1px solid ${isDenied ? "#fca5a5" : t.border}`, borderRadius: 12, padding: "12px 16px", background: isDenied ? "#fff5f5" : t.surface, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 800, fontSize: 15, color: t.text }}>{name}</span>
                        {u.is_admin && <span style={{ background: "#fef3c7", color: "#92400e", fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 20 }}>ADMIN</span>}
                        {u.is_employer ? (
                          <span style={{ background: u.employer_verified ? "#dbeafe" : "#e5e7eb", color: u.employer_verified ? "#1e40af" : "#374151", fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 20 }}>
                            {u.employer_verified ? "✓ Employer" : "Employer"}
                          </span>
                        ) : (
                          <span style={{ background: "#f3f4f6", color: "#6b7280", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>Member</span>
                        )}
                        {isIncompleteSignup && !isGrandfathered && <span style={{ background: "#ffedd5", color: "#c2410c", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>Incomplete signup</span>}
                        {isIncompleteSignup && isGrandfathered && <span style={{ background: "#e5e7eb", color: "#4b5563", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>Legacy profile</span>}
                        {isAwaitingEmail && <span style={{ background: "#e0e7ff", color: "#3730a3", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>Awaiting email verification</span>}
                        {isVerified && <span style={{ background: "#dcfce7", color: "#15803d", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>Verified</span>}
                        {isPending && <span style={{ background: "#fef9c3", color: "#854d0e", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>Pending</span>}
                        {isDenied && <span style={{ background: "#fee2e2", color: "#b91c1c", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>Denied</span>}
                        {u.has_eod_cert && <span style={{ background: "#dbeafe", color: "#1e40af", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>Cert on file</span>}
                      </div>
                      <div style={{ fontSize: 13, color: t.textMuted, marginTop: 3 }}>
                        {(u.is_employer || u.account_type === "employer")
                          ? [u.company_name, u.email].filter(Boolean).join(" · ")
                          : [u.role, u.service, membershipCountryName(u.country) ?? null, u.email].filter(Boolean).join(" · ")}
                      </div>
                      {missingSignupFields.length > 0 && (
                        <div style={{ fontSize: 12, color: isGrandfathered ? t.textMuted : "#c2410c", marginTop: 4, fontWeight: 600 }}>
                          {isGrandfathered ? "Legacy — missing " : "Missing: "}
                          {missingSignupFields.join(", ")}
                        </div>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {/* Verification */}
                      {!isVerified && (
                        <button
                          style={actionBtn(canVerify ? "#16a34a" : "#9ca3af")}
                          disabled={actionLoading === u.user_id + "-verify" || !canVerify}
                          title={
                            !canVerify
                              ? "New signup must finish onboarding with first and last name"
                              : undefined
                          }
                          onClick={() => setVerification(u.user_id, "verified")}
                        >
                          {actionLoading === u.user_id + "-verify" ? "..." : "Verify"}
                        </button>
                      )}
                      {!isVerified && !isDenied && (
                        <button
                          style={actionBtn("#ef4444")}
                          disabled={actionLoading === u.user_id + "-deny"}
                          onClick={() => denyUser(u.user_id)}
                        >
                          {actionLoading === u.user_id + "-deny" ? "..." : "Deny"}
                        </button>
                      )}
                      {isVerified && (
                        <button
                          style={{ ...actionBtn("#6b7280"), fontSize: 12 }}
                          disabled={actionLoading === u.user_id + "-verify"}
                          onClick={() => setVerification(u.user_id, "pending")}
                        >
                          Unverify
                        </button>
                      )}

                      {/* Employer toggles */}
                      <button
                        style={actionBtn(u.is_employer ? "#1e40af" : "#6b7280")}
                        disabled={actionLoading === u.user_id + "-employer"}
                        onClick={() => toggleEmployer(u.user_id, u.is_employer)}
                      >
                        {actionLoading === u.user_id + "-employer" ? "..." : u.is_employer ? "Remove Employer" : "Make Employer"}
                      </button>
                      {u.is_employer && (
                        <button
                          style={actionBtn(u.employer_verified ? "#6b7280" : "#16a34a")}
                          disabled={actionLoading === u.user_id + "-empverify"}
                          onClick={() => toggleEmployerVerified(u.user_id, u.employer_verified)}
                        >
                          {actionLoading === u.user_id + "-empverify" ? "..." : u.employer_verified ? "Unverify Employer" : "Verify Employer"}
                        </button>
                      )}

                      {/* Admin toggle */}
                      <button
                        style={actionBtn(u.is_admin ? "#ef4444" : "#6366f1")}
                        disabled={actionLoading === u.user_id + "-admin"}
                        onClick={() => toggleAdmin(u.user_id, u.is_admin)}
                      >
                        {actionLoading === u.user_id + "-admin" ? "..." : u.is_admin ? "Remove Admin" : "Make Admin"}
                      </button>

                      {/* View wall */}
                      <a href={`/profile/${u.user_id}`} target="_blank" rel="noreferrer" style={{ ...actionBtn("#374151"), textDecoration: "none", display: "inline-block" }}>
                        View
                      </a>

                      {u.has_eod_cert && (
                        <button
                          style={actionBtn("#1d4ed8")}
                          disabled={actionLoading === u.user_id + "-cert"}
                          title={u.eod_cert_file_name || "View EOD certificate"}
                          onClick={() => void viewEodCert(u.user_id)}
                        >
                          {actionLoading === u.user_id + "-cert" ? "..." : "View cert"}
                        </button>
                      )}

                      {/* Delete user */}
                      <button
                        style={actionBtn("#ef4444")}
                        disabled={actionLoading === u.user_id + "-delete"}
                        onClick={() => deleteUser(u)}
                      >
                        {actionLoading === u.user_id + "-delete" ? "..." : "Delete"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {/* ── BUGS TAB ── */}
        {activeTab === "bugs" && (
          <div style={{ marginTop: 20, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setBugsFilter("open")}
                style={{
                  ...tabStyle("bugs"),
                  background: bugsFilter === "open" ? "#111" : t.badgeBg,
                  color: bugsFilter === "open" ? "white" : t.text,
                  fontSize: 13,
                  padding: "6px 14px",
                }}
              >
                New only
              </button>
              <button
                type="button"
                onClick={() => setBugsFilter("all")}
                style={{
                  ...tabStyle("bugs"),
                  background: bugsFilter === "all" ? "#111" : t.badgeBg,
                  color: bugsFilter === "all" ? "white" : t.text,
                  fontSize: 13,
                  padding: "6px 14px",
                }}
              >
                All
              </button>
            </div>

            {bugReports.length === 0 && (
              <div style={{ color: t.textFaint, fontSize: 14, padding: 20 }}>No bug reports found.</div>
            )}

            {bugReports.map((r) => {
              const bodyText = r.description?.trim() || r.message?.trim() || "—";
              const titleLine = r.title?.trim() || "—";
              const busyStatus = actionLoading === `${r.id}-status`;
              const busyNotes = actionLoading === `${r.id}-notes`;
              const busyDelete = actionLoading === r.id;
              return (
                <div
                  key={r.id}
                  style={{
                    border: `1px solid ${t.border}`,
                    borderRadius: 12,
                    padding: 18,
                    background: t.surface,
                    display: "grid",
                    gap: 14,
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start", justifyContent: "space-between" }}>
                    <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 15, color: t.text, wordBreak: "break-word" }}>{titleLine}</div>
                      <div style={{ fontSize: 12, color: t.textFaint, marginTop: 4 }}>
                        {r.user_id ? (
                          <>
                            <Link
                              href={`/sidebar?with=${encodeURIComponent(r.user_id)}`}
                              title="Open Sidebars conversation with this reporter"
                              style={{ color: "#2563eb", fontWeight: 700, textDecoration: "none" }}
                            >
                              {r.reporter_name ?? "Unknown"}
                            </Link>
                            {" · "}
                            {new Date(r.created_at).toLocaleString()}
                          </>
                        ) : (
                          <>
                            {r.reporter_name ?? "Unknown"} · {new Date(r.created_at).toLocaleString()}
                          </>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: t.textMuted, marginTop: 6, wordBreak: "break-all" }}>
                        <strong style={{ color: t.textMuted }}>User ID:</strong> {r.user_id ?? "—"}
                      </div>
                      <div style={{ fontSize: 11, color: t.textMuted, marginTop: 4, wordBreak: "break-all" }}>
                        <strong style={{ color: t.textMuted }}>Page:</strong> {r.page_url ?? "—"}
                      </div>
                      <div style={{ fontSize: 11, color: t.textMuted, marginTop: 4, wordBreak: "break-word" }}>
                        <strong style={{ color: t.textMuted }}>Agent:</strong> {r.user_agent ?? "—"}
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "stretch", minWidth: 160 }}>
                      <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Status</label>
                      <select
                        value={r.status}
                        disabled={busyStatus}
                        onChange={(e) => void updateBugReportStatus(r.id, e.target.value as BugReportStatus)}
                        style={{
                          padding: "8px 10px",
                          borderRadius: 8,
                          border: `1px solid ${t.border}`,
                          background: t.input,
                          color: t.text,
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: busyStatus ? "not-allowed" : "pointer",
                        }}
                      >
                        <option value="new">new</option>
                        <option value="reviewing">reviewing</option>
                        <option value="fixed">fixed</option>
                        <option value="ignored">ignored</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: t.textMuted, marginBottom: 6 }}>Description</div>
                    <div style={{ fontSize: 14, color: t.text, lineHeight: 1.55, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{bodyText}</div>
                  </div>

                  {r.screenshot_url ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Screenshot</span>
                      <a href={r.screenshot_url} target="_blank" rel="noreferrer" title="Open full image">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={r.screenshot_url}
                          alt="Bug screenshot thumbnail"
                          style={{
                            width: 72,
                            height: 72,
                            objectFit: "cover",
                            borderRadius: 8,
                            border: `1px solid ${t.border}`,
                            cursor: "pointer",
                          }}
                        />
                      </a>
                    </div>
                  ) : null}

                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: t.textMuted, marginBottom: 6 }}>Admin notes</div>
                    <textarea
                      value={bugNotesDraft[r.id] ?? ""}
                      onChange={(e) => setBugNotesDraft((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      rows={3}
                      placeholder="Internal notes…"
                      disabled={busyNotes}
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        border: `1px solid ${t.border}`,
                        borderRadius: 10,
                        padding: "10px 12px",
                        fontSize: 13,
                        resize: "vertical",
                        background: t.input,
                        color: t.text,
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void saveBugReportNotes(r.id)}
                      disabled={busyNotes}
                      style={{ ...actionBtn("#2563eb"), marginTop: 8, display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      {busyNotes ? <span className="btn-spinner" /> : null}
                      Save notes
                    </button>
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => deleteBugReport(r.id)}
                      disabled={busyDelete || busyStatus || busyNotes}
                      style={{ ...actionBtn("#ef4444"), display: "flex", alignItems: "center", gap: 5 }}
                    >
                      {busyDelete ? <span className="btn-spinner" /> : null}
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── DIRECTORY TAB ── */}
        {activeTab === "directory" && (
          <div style={{ marginTop: 20, display: "grid", gap: 20 }}>

            {/* Location requests */}
            {locationRequests.filter(r => !r.reviewed).length > 0 && (
              <div style={{ border: `1px solid #fbbf24`, borderRadius: 14, background: t.surface, padding: 20 }}>
                <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 12, color: t.text }}>
                  📍 Location Requests <span style={{ background: "#fef3c7", color: "#92400e", borderRadius: 20, padding: "2px 10px", fontSize: 12, marginLeft: 6 }}>{locationRequests.filter(r => !r.reviewed).length} new</span>
                </div>
                <div style={{ fontSize: 13, color: t.textMuted, marginBottom: 14 }}>
                  These are user-requested locations. Add them to the <code>OVERSEAS_LOCATIONS</code> array in <code>app/directory/page.tsx</code>, then mark reviewed.
                </div>
                <div style={{ display: "grid", gap: 8 }}>
                  {locationRequests.filter(r => !r.reviewed).map((req) => (
                    <div key={req.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", border: `1px solid ${t.border}`, borderRadius: 8, background: t.bg }}>
                      <span style={{ flex: 1, fontWeight: 700, color: t.text }}>{req.location_name}</span>
                      <span style={{ fontSize: 12, color: t.textFaint }}>{new Date(req.created_at).toLocaleDateString()}</span>
                      <button onClick={() => markLocReviewed(req.id)} style={{ background: "#16a34a", color: "white", border: "none", borderRadius: 6, padding: "4px 12px", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                        Mark Done
                      </button>
                      <button onClick={() => deleteLocRequest(req.id)} style={{ background: "#ef4444", color: "white", border: "none", borderRadius: 6, padding: "4px 10px", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Unit submissions */}
            <div>
            <div style={{ marginBottom: 14, fontSize: 14, color: t.textMuted }}>
              Showing all submissions — approve to make them public, or delete to reject.
            </div>
            {directoryEntries.length === 0 && (
              <div style={{ padding: 32, textAlign: "center", color: t.textFaint, border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface }}>
                No directory submissions.
              </div>
            )}
            <div style={{ display: "grid", gap: 10 }}>
              {directoryEntries.map((entry) => (
                <div key={entry.id} style={{ border: `1px solid ${t.border}`, borderRadius: 12, background: t.surface, padding: "14px 18px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  {!entry.is_approved && (
                    <span style={{ background: "#fef3c7", color: "#92400e", borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 800, flexShrink: 0 }}>PENDING</span>
                  )}
                  {entry.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- admin preview
                    <img src={entry.photo_url} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: "cover", flexShrink: 0, border: `1px solid ${t.border}` }} />
                  ) : null}
                  <span style={{ background: "#374151", color: "#fff", borderRadius: 6, padding: "3px 10px", fontSize: 12, fontWeight: 800, whiteSpace: "nowrap", flexShrink: 0 }}>{entry.org_type}</span>
                  <div style={{ flex: 1, minWidth: 120 }}>
                    <div style={{ fontWeight: 800, fontSize: 15, color: t.text }}>{entry.name}</div>
                    <div style={{ fontSize: 13, color: t.textMuted, marginTop: 2 }}>
                      {[entry.state, entry.base_city, entry.phone, entry.unit_slug ? `slug: ${entry.unit_slug}` : null].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                    {!entry.is_approved && (
                      <button
                        onClick={() => approveDirectoryEntry(entry.id)}
                        disabled={actionLoading === entry.id}
                        style={{ ...actionBtn("#16a34a"), display: "flex", alignItems: "center", gap: 5 }}
                      >
                        {actionLoading === entry.id && <span className="btn-spinner" />}
                        Approve
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingDirectory({ ...entry })}
                      style={{ ...actionBtn("#374151"), display: "flex", alignItems: "center", gap: 5 }}
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => denyDirectoryEntry(entry.id)}
                      disabled={actionLoading === entry.id}
                      style={{ ...actionBtn("#ef4444"), display: "flex", alignItems: "center", gap: 5 }}
                    >
                      {actionLoading === entry.id && <span className="btn-spinner" />}
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
            </div>{/* end unit submissions */}
          </div>
        )}

        {/* ── ENGAGEMENT TAB ── */}
        {activeTab === "engagement" && (
          <div style={{ marginTop: 20, display: "grid", gap: 16 }}>
            {/* Header: range selector + refresh */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(["today", "7d", "30d"] as const).map((r) => {
                  const active = engagementRange === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setEngagementRange(r)}
                      style={{
                        padding: "7px 14px",
                        borderRadius: 8,
                        border: "none",
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: "pointer",
                        background: active ? "#111" : t.badgeBg,
                        color: active ? "white" : t.text,
                      }}
                    >
                      {r === "today" ? "Today" : r === "7d" ? "Last 7 days" : "Last 30 days"}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: t.textMuted }}>
                {engagement?.generated_at && (
                  <span>Updated {new Date(engagement.generated_at).toLocaleTimeString()}</span>
                )}
                <button
                  type="button"
                  onClick={() => void loadEngagement(engagementRange)}
                  disabled={engagementLoading}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 8,
                    border: `1px solid ${t.border}`,
                    background: t.surface,
                    color: t.text,
                    fontWeight: 600,
                    fontSize: 12,
                    cursor: engagementLoading ? "default" : "pointer",
                    opacity: engagementLoading ? 0.6 : 1,
                  }}
                >
                  {engagementLoading ? "Refreshing…" : "Refresh"}
                </button>
              </div>
            </div>

            {!engagement && engagementLoading && (
              <div style={{ padding: 24, textAlign: "center", color: t.textMuted, border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface }}>
                Loading engagement data…
              </div>
            )}

            {!engagement && !engagementLoading && (
              <div style={{ padding: 24, textAlign: "center", color: t.textFaint, border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface }}>
                No data yet. Once visitors start hitting the site, metrics will appear here.
              </div>
            )}

            {engagement && (
              <>
                {/* KPI ROW */}
                <div
                  style={{
                    display: "grid",
                    gap: 12,
                    gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)",
                  }}
                >
                  <KpiCard
                    t={t}
                    label="New signups"
                    value={engagement.kpis.new_signups.toLocaleString()}
                    delta={pctDelta(engagement.kpis.new_signups, engagement.kpis.new_signups_prev)}
                    sub={`Total users: ${engagement.kpis.total_users.toLocaleString()}`}
                  />
                  <KpiCard
                    t={t}
                    label="Visits"
                    value={engagement.kpis.visits.toLocaleString()}
                    delta={pctDelta(engagement.kpis.visits, engagement.kpis.visits_prev)}
                    sub={`Unique: ${engagement.kpis.unique_visitors_in_range.toLocaleString()}`}
                  />
                  <KpiCard
                    t={t}
                    label="Avg session"
                    value={formatDuration(engagement.kpis.avg_session_ms)}
                    sub="Active time per session"
                  />
                  <KpiCard
                    t={t}
                    label="Total time on platform"
                    value={formatDurationLong(engagement.kpis.total_active_ms)}
                    sub="Sum across all users"
                  />
                </div>

                {/* DAU / WAU / MAU strip */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)",
                    gap: 12,
                  }}
                >
                  <KpiCard t={t} label="Daily active users" value={engagement.kpis.dau.toLocaleString()} sub="Last 24 hours" subtle />
                  <KpiCard t={t} label="Weekly active users" value={engagement.kpis.wau.toLocaleString()} sub="Last 7 days" subtle />
                  <KpiCard t={t} label="Monthly active users" value={engagement.kpis.mau.toLocaleString()} sub="Last 30 days" subtle />
                </div>

                {engagement.traffic_by_hour && (
                  <TrafficByHourChart
                    data={engagement.traffic_by_hour}
                    rangeLabel={
                      engagementRange === "today"
                        ? "today"
                        : engagementRange === "7d"
                          ? "last 7 days"
                          : "last 30 days"
                    }
                    formatDuration={formatDuration}
                    t={t}
                    isMobile={isMobile}
                  />
                )}

                {/* Top pages by time + Most engaged users */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                    gap: 12,
                  }}
                >
                  <div style={{ border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface, padding: 16, minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 12, color: t.text }}>
                      Top pages by time spent
                    </div>
                    {engagement.top_pages.length === 0 ? (
                      <div style={{ fontSize: 13, color: t.textFaint }}>No page data yet.</div>
                    ) : (
                      <div style={{ display: "grid", gap: 8 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 70px 70px 70px", fontSize: 11, fontWeight: 700, color: t.textMuted, paddingBottom: 6, borderBottom: `1px solid ${t.borderLight}` }}>
                          <div>Path</div>
                          <div style={{ textAlign: "right" }}>Time</div>
                          <div style={{ textAlign: "right" }}>Visits</div>
                          <div style={{ textAlign: "right" }}>Avg</div>
                        </div>
                        {engagement.top_pages.map((p) => (
                          <div
                            key={p.path}
                            style={{
                              display: "grid",
                              gridTemplateColumns: "1fr 70px 70px 70px",
                              fontSize: 13,
                              alignItems: "center",
                              color: t.text,
                              padding: "4px 0",
                            }}
                          >
                            <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingRight: 6 }} title={p.path}>
                              {p.path}
                            </div>
                            <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{formatDuration(p.total_ms)}</div>
                            <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: t.textMuted }}>{p.visits}</div>
                            <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: t.textMuted }}>{formatDuration(p.avg_ms)}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface, padding: 16, minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 12, color: t.text }}>
                      Most engaged users
                    </div>
                    {engagement.most_engaged_users.length === 0 ? (
                      <div style={{ fontSize: 13, color: t.textFaint }}>No authenticated activity yet.</div>
                    ) : (
                      <div style={{ display: "grid", gap: 8 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 70px 70px", fontSize: 11, fontWeight: 700, color: t.textMuted, paddingBottom: 6, borderBottom: `1px solid ${t.borderLight}` }}>
                          <div>User</div>
                          <div style={{ textAlign: "right" }}>Time</div>
                          <div style={{ textAlign: "right" }}>Sessions</div>
                        </div>
                        {engagement.most_engaged_users.map((u) => (
                          <div
                            key={u.user_id}
                            style={{
                              display: "grid",
                              gridTemplateColumns: "1fr 70px 70px",
                              fontSize: 13,
                              alignItems: "center",
                              color: t.text,
                              padding: "4px 0",
                            }}
                          >
                            <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingRight: 6 }} title={u.user_id}>
                              {u.display_name || <span style={{ color: t.textFaint }}>unnamed</span>}
                            </div>
                            <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{formatDuration(u.total_ms)}</div>
                            <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: t.textMuted }}>{u.sessions}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Deep-link footer */}
                <div
                  style={{
                    border: `1px solid ${t.border}`,
                    borderRadius: 14,
                    background: t.surface,
                    padding: 14,
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div style={{ fontSize: 12, color: t.textMuted, maxWidth: 540 }}>
                    For raw pageviews, top referrers, devices, and Core Web Vitals, open the native dashboards.
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <a
                      href="https://vercel.com/dashboard"
                      target="_blank"
                      rel="noreferrer noopener"
                      style={{ padding: "7px 14px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.bg, color: t.text, fontWeight: 700, fontSize: 12, textDecoration: "none" }}
                    >
                      Vercel Analytics ↗
                    </a>
                    <a
                      href="https://supabase.com/dashboard"
                      target="_blank"
                      rel="noreferrer noopener"
                      style={{ padding: "7px 14px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.bg, color: t.text, fontWeight: 700, fontSize: 12, textDecoration: "none" }}
                    >
                      Supabase Logs ↗
                    </a>
                  </div>
                </div>
              </>
            )}

            {/* Page Analytics — authenticated time-on-page by major app section */}
            <div style={{ border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface, padding: 16, minWidth: 0 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  marginBottom: 12,
                }}
              >
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14, color: t.text }}>Page Analytics</div>
                  <div style={{ fontSize: 12, color: t.textMuted, marginTop: 4 }}>
                    Time spent on major app pages (signed-in users only).
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(
                      [
                        ["24h", "Last 24 hours"],
                        ["7d", "Last 7 days"],
                        ["30d", "Last 30 days"],
                        ["all", "All time"],
                      ] as const
                    ).map(([r, label]) => {
                      const active = pageAnalyticsRange === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setPageAnalyticsRange(r)}
                          style={{
                            padding: "7px 14px",
                            borderRadius: 8,
                            border: "none",
                            fontWeight: 700,
                            fontSize: 13,
                            cursor: "pointer",
                            background: active ? "#111" : t.badgeBg,
                            color: active ? "white" : t.text,
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {pageAnalytics?.generated_at && (
                    <span style={{ fontSize: 12, color: t.textMuted }}>
                      Updated {new Date(pageAnalytics.generated_at).toLocaleTimeString()}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadPageAnalytics(pageAnalyticsRange)}
                    disabled={pageAnalyticsLoading}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 8,
                      border: `1px solid ${t.border}`,
                      background: t.surface,
                      color: t.text,
                      fontWeight: 600,
                      fontSize: 12,
                      cursor: pageAnalyticsLoading ? "default" : "pointer",
                      opacity: pageAnalyticsLoading ? 0.6 : 1,
                    }}
                  >
                    {pageAnalyticsLoading ? "Refreshing…" : "Refresh"}
                  </button>
                </div>
              </div>

              {pageAnalyticsLoading && !pageAnalytics && (
                <div style={{ fontSize: 13, color: t.textMuted, padding: "8px 0" }}>
                  Loading page analytics…
                </div>
              )}

              {!pageAnalyticsLoading && pageAnalytics && pageAnalytics.pages.length === 0 && (
                <div style={{ fontSize: 13, color: t.textFaint }}>No page session data yet.</div>
              )}

              {pageAnalytics && pageAnalytics.pages.length > 0 && (
                <div style={{ display: "grid", gap: 8, overflowX: "auto" }}>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: isMobile
                        ? "minmax(120px, 1fr) 56px 56px 72px 72px"
                        : "minmax(140px, 1.2fr) 72px 72px 88px 88px minmax(120px, 1fr)",
                      fontSize: 11,
                      fontWeight: 700,
                      color: t.textMuted,
                      paddingBottom: 6,
                      borderBottom: `1px solid ${t.borderLight}`,
                      minWidth: isMobile ? 480 : 640,
                    }}
                  >
                    <div>Page path</div>
                    <div style={{ textAlign: "right" }}>Visits</div>
                    <div style={{ textAlign: "right" }}>Users</div>
                    <div style={{ textAlign: "right" }}>Total time</div>
                    <div style={{ textAlign: "right" }}>Avg visit</div>
                    {!isMobile && <div style={{ textAlign: "right" }}>Most recent</div>}
                  </div>
                  {pageAnalytics.pages.map((row) => (
                    <div
                      key={row.page_path}
                      style={{
                        display: "grid",
                        gridTemplateColumns: isMobile
                          ? "minmax(120px, 1fr) 56px 56px 72px 72px"
                          : "minmax(140px, 1.2fr) 72px 72px 88px 88px minmax(120px, 1fr)",
                        fontSize: 13,
                        alignItems: "center",
                        color: t.text,
                        padding: "4px 0",
                        minWidth: isMobile ? 480 : 640,
                      }}
                    >
                      <div
                        style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingRight: 6 }}
                        title={row.page_path}
                      >
                        {row.page_path}
                      </div>
                      <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.total_visits}</div>
                      <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: t.textMuted }}>
                        {row.unique_users}
                      </div>
                      <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {formatDuration(row.total_seconds * 1000)}
                      </div>
                      <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: t.textMuted }}>
                        {formatDuration(row.avg_seconds * 1000)}
                      </div>
                      {!isMobile && (
                        <div style={{ textAlign: "right", fontSize: 12, color: t.textMuted }}>
                          {new Date(row.most_recent_visit).toLocaleString()}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "infrastructure" && (
          <SupabaseUsagePanel t={t} isDark={isDark} />
        )}

        {activeTab === "push" && <AdminPushCampaignsPanel />}

        {/* ── NEWS TAB ── */}
        {activeTab === "news" && (
          <div style={{ marginTop: 20, display: "grid", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "space-between" }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(["pending", "published", "rejected"] as const).map((f) => {
                  const active = newsFilter === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => { setNewsFilter(f); setNewsSelected(new Set()); }}
                      style={{
                        padding: "7px 14px",
                        borderRadius: 8,
                        border: "none",
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: "pointer",
                        background: active ? "#111" : t.badgeBg,
                        color: active ? "white" : t.text,
                      }}
                    >
                      {f === "pending" ? "Pending review" : f === "published" ? "In feed" : "Rejected"}
                      {f === "pending" && newsPendingCount > 0 && (
                        <span style={{ marginLeft: 6, padding: "1px 6px", borderRadius: 999, background: active ? "white" : "#ef4444", color: active ? "#111" : "white", fontSize: 11 }}>{newsPendingCount}</span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {newsRunStats && (
                  <span style={{ fontSize: 12, color: t.textMuted, maxWidth: 360 }}>{newsRunStats}</span>
                )}
                <button
                  type="button"
                  onClick={() => void loadPreview()}
                  disabled={previewLoading}
                  style={{
                    padding: "7px 14px",
                    borderRadius: 8,
                    border: `1px solid ${t.border}`,
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: previewLoading ? "default" : "pointer",
                    background: t.surface,
                    color: t.text,
                    opacity: previewLoading ? 0.7 : 1,
                  }}
                  title="Run the pipeline read-only and show every candidate (passed AND dropped)"
                >
                  {previewLoading ? "Scanning…" : "Preview pipeline"}
                </button>
                <button
                  type="button"
                  onClick={() => void triggerNewsIngestion()}
                  disabled={newsRunning}
                  style={{
                    padding: "7px 14px",
                    borderRadius: 8,
                    border: "none",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: newsRunning ? "default" : "pointer",
                    background: newsRunning ? t.badgeBg : "#1d4ed8",
                    color: newsRunning ? t.text : "white",
                    opacity: newsRunning ? 0.7 : 1,
                  }}
                >
                  {newsRunning ? "Running…" : "Run ingestion now"}
                </button>
              </div>
            </div>

            <div style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.5 }}>
              External stories are pulled only when you click <strong>Run ingestion now</strong> below. Nothing reaches the public feed until you approve it here. Keyword scoring is a first pass; an <strong>AI relevance judge</strong> (Vercel AI Gateway) keeps only stories that explicitly involve bomb tech / EOD / UXO / IED / bomb squad work. Use <strong>Preview pipeline</strong> to inspect every candidate.
            </div>

            <div
              style={{
                border: `1px solid ${t.border}`,
                borderRadius: 14,
                background: t.surface,
                padding: 14,
                display: "grid",
                gap: 10,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 14, color: t.text }}>Manual RUMINT source</div>
              <div style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.45 }}>
                Paste a story URL and tab out — we fetch Open Graph title, description, image, and outlet name into the fields below. Optionally edit those values or pick a photo to override the scraped image, then publish straight to the feed as a RUMINT shadow post (no pending review).
              </div>
              <input
                type="url"
                value={manualNewsUrl}
                onChange={(e) => {
                  setManualNewsUrl(e.target.value);
                  if (!e.target.value.trim()) clearManualNewsUrlPreview();
                }}
                onBlur={() => { void loadManualNewsUrlPreview(manualNewsUrl); }}
                placeholder="https://…"
                disabled={manualNewsBusy || manualNewsUrlPreviewLoading}
                style={{
                  width: "100%",
                  maxWidth: 560,
                  padding: "10px 12px",
                  borderRadius: 8,
                  border: `1px solid ${t.border}`,
                  background: t.bg,
                  color: t.text,
                  fontSize: 14,
                }}
              />
              {manualNewsUrlPreviewLoading ? (
                <div style={{ fontSize: 12, color: t.textMuted }}>Fetching page title, summary, and image…</div>
              ) : null}
              {manualNewsUrlPreviewError ? (
                <div style={{ fontSize: 12, color: "#f87171" }}>{manualNewsUrlPreviewError}</div>
              ) : null}
              {manualNewsUrlPreview && !manualNewsUrlPreviewLoading ? (
                <div
                  style={{
                    display: "flex",
                    gap: 12,
                    alignItems: "flex-start",
                    maxWidth: 560,
                    padding: 10,
                    borderRadius: 10,
                    border: `1px solid ${t.border}`,
                    background: t.bg,
                  }}
                >
                  {(manualNewsImageUrl || manualNewsUrlPreview.image) ? (
                    <img
                      src={httpsAssetUrl(manualNewsImageUrl ?? manualNewsUrlPreview.image)}
                      alt=""
                      style={{
                        width: 120,
                        height: 80,
                        objectFit: "cover",
                        borderRadius: 8,
                        border: `1px solid ${t.border}`,
                        flexShrink: 0,
                      }}
                    />
                  ) : null}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    {manualNewsUrlPreview.siteName ? (
                      <div style={{ fontSize: 11, fontWeight: 800, color: t.textMuted, textTransform: "uppercase", letterSpacing: 0.6 }}>
                        {manualNewsUrlPreview.siteName}
                      </div>
                    ) : null}
                    <div style={{ marginTop: manualNewsUrlPreview.siteName ? 4 : 0, fontSize: 13, fontWeight: 800, color: t.text, lineHeight: 1.35 }}>
                      {manualNewsHeadline.trim() || manualNewsUrlPreview.title || "No title found"}
                    </div>
                    {(manualNewsSummary.trim() || manualNewsUrlPreview.description) ? (
                      <div style={{ marginTop: 6, fontSize: 12, color: t.textMuted, lineHeight: 1.45 }}>
                        {manualNewsSummary.trim() || sanitizeRumintOgDescription(manualNewsUrlPreview.description) || manualNewsUrlPreview.description}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <div style={{ display: "grid", gap: 8, maxWidth: 560 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Override headline (optional)</label>
                <input
                  type="text"
                  value={manualNewsHeadline}
                  onChange={(e) => setManualNewsHeadline(e.target.value)}
                  placeholder="Leave blank to use page title / OG title"
                  disabled={manualNewsBusy}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    border: `1px solid ${t.border}`,
                    background: t.bg,
                    color: t.text,
                    fontSize: 13,
                  }}
                />
              </div>
              <div style={{ display: "grid", gap: 8, maxWidth: 560 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Override summary (optional)</label>
                <textarea
                  value={manualNewsSummary}
                  onChange={(e) => setManualNewsSummary(e.target.value)}
                  placeholder="Leave blank to use meta description"
                  disabled={manualNewsBusy}
                  rows={3}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    border: `1px solid ${t.border}`,
                    background: t.bg,
                    color: t.text,
                    fontSize: 13,
                    resize: "vertical",
                  }}
                />
              </div>
              <div style={{ display: "grid", gap: 8, maxWidth: 560 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Override photo (optional)</label>
                {manualNewsImageUrl && (
                  <img
                    src={manualNewsImageUrl}
                    alt=""
                    style={{ width: 120, height: 80, objectFit: "cover", borderRadius: 8, border: `1px solid ${t.border}` }}
                  />
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <label
                    style={{
                      padding: "8px 14px",
                      borderRadius: 8,
                      border: "none",
                      background: "#374151",
                      color: "white",
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: manualNewsImageUploading || manualNewsBusy ? "default" : "pointer",
                      opacity: manualNewsImageUploading || manualNewsBusy ? 0.7 : 1,
                    }}
                  >
                    {manualNewsImageUploading ? "Uploading…" : manualNewsImageUrl ? "Change photo" : "Choose photo"}
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      disabled={manualNewsImageUploading || manualNewsBusy}
                      onChange={(e) => {
                        void handleManualNewsImagePick(e.target.files?.[0] ?? null);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                  {manualNewsImageUrl && (
                    <button
                      type="button"
                      onClick={() => setManualNewsImageUrl(null)}
                      disabled={manualNewsBusy}
                      style={{
                        padding: "8px 14px",
                        borderRadius: 8,
                        border: `1px solid ${t.border}`,
                        background: t.surface,
                        color: t.text,
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: manualNewsBusy ? "default" : "pointer",
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void submitManualNews()}
                disabled={manualNewsBusy}
                style={{
                  justifySelf: "start",
                  padding: "8px 16px",
                  borderRadius: 8,
                  border: "none",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: manualNewsBusy ? "default" : "pointer",
                  background: manualNewsBusy ? t.badgeBg : "#0f766e",
                  color: manualNewsBusy ? t.text : "white",
                  opacity: manualNewsBusy ? 0.75 : 1,
                }}
              >
                {manualNewsBusy ? "Publishing…" : "Publish to feed"}
              </button>
            </div>

            {newsItems.length > 0 && (
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "8px 12px", border: `1px solid ${t.border}`, borderRadius: 10, background: t.surface }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: t.text, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={newsSelected.size === newsItems.length && newsItems.length > 0}
                    ref={(el) => {
                      if (el) el.indeterminate = newsSelected.size > 0 && newsSelected.size < newsItems.length;
                    }}
                    onChange={toggleNewsSelectAll}
                  />
                  {newsSelected.size > 0 ? `${newsSelected.size} selected` : "Select all"}
                </label>
                {newsSelected.size > 0 && (
                  <>
                    {newsFilter === "pending" && (
                      <button
                        type="button"
                        onClick={bulkApproveSelected}
                        disabled={newsBulkBusy}
                        style={{ padding: "5px 11px", borderRadius: 8, border: "none", background: "#16a34a", color: "white", fontWeight: 700, fontSize: 12, cursor: newsBulkBusy ? "default" : "pointer", opacity: newsBulkBusy ? 0.7 : 1 }}
                      >
                        Approve selected
                      </button>
                    )}
                    {newsFilter !== "rejected" && (
                      <button
                        type="button"
                        onClick={bulkRejectSelected}
                        disabled={newsBulkBusy}
                        style={{ padding: "5px 11px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.bg, color: t.text, fontWeight: 700, fontSize: 12, cursor: newsBulkBusy ? "default" : "pointer", opacity: newsBulkBusy ? 0.7 : 1 }}
                      >
                        Reject selected
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={bulkDeleteSelected}
                      disabled={newsBulkBusy}
                      style={{ padding: "5px 11px", borderRadius: 8, border: "none", background: "#ef4444", color: "white", fontWeight: 700, fontSize: 12, cursor: newsBulkBusy ? "default" : "pointer", opacity: newsBulkBusy ? 0.7 : 1 }}
                    >
                      Delete selected
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewsSelected(new Set())}
                      disabled={newsBulkBusy}
                      style={{ padding: "5px 11px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.bg, color: t.textMuted, fontWeight: 700, fontSize: 12, cursor: "pointer" }}
                    >
                      Clear
                    </button>
                  </>
                )}
                <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {newsFilter === "pending" && newsPendingCount > 0 && (
                    <button
                      type="button"
                      onClick={bulkRejectAllPending}
                      disabled={newsBulkBusy}
                      style={{ padding: "5px 11px", borderRadius: 8, border: `1px dashed ${t.border}`, background: t.bg, color: t.text, fontWeight: 700, fontSize: 12, cursor: newsBulkBusy ? "default" : "pointer", opacity: newsBulkBusy ? 0.7 : 1 }}
                      title="Reject every pending item — useful for clearing junk batches"
                    >
                      Reject all pending ({newsPendingCount})
                    </button>
                  )}
                  {newsFilter === "rejected" && (
                    <button
                      type="button"
                      onClick={bulkDeleteAllRejected}
                      disabled={newsBulkBusy}
                      style={{ padding: "5px 11px", borderRadius: 8, border: "none", background: "#ef4444", color: "white", fontWeight: 700, fontSize: 12, cursor: newsBulkBusy ? "default" : "pointer", opacity: newsBulkBusy ? 0.7 : 1 }}
                      title="Permanently delete every rejected item from the database"
                    >
                      Empty rejected
                    </button>
                  )}
                </div>
              </div>
            )}

            {previewResult && (() => {
              // Hide anything we've already acted on (dismissed → blocklist, or
              // sent → pending). Keeps the working queue shrinking as we triage.
              const visibleCandidates = previewResult.candidates
                .filter((c) => !previewDismissedKeys.has(c.dedupe_key) && !previewInsertedKeys.has(c.dedupe_key))
                .filter((c) => previewStatusFilter === "all" || c.status === previewStatusFilter)
                .filter((c) => {
                  const q = previewSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    c.headline.toLowerCase().includes(q) ||
                    (c.summary ?? "").toLowerCase().includes(q) ||
                    (c.source_name ?? "").toLowerCase().includes(q)
                  );
                });
              const dismissableVisible = visibleCandidates;
              const actionableVisible = visibleCandidates;
              const selectedActionable = actionableVisible.filter((c) => previewSelected.has(c.dedupe_key));
              const allActionableSelected = actionableVisible.length > 0 && selectedActionable.length === actionableVisible.length;
              const someActionableSelected = selectedActionable.length > 0 && !allActionableSelected;
              return (
              <div style={{ border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface, padding: 14, display: "grid", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 2 }}>
                      Pipeline preview · {previewResult.totalFetched} candidates fetched
                      {previewResult.blockedCount > 0 && (
                        <span style={{ fontWeight: 600, color: t.textMuted, marginLeft: 6 }}>
                          ({previewResult.blockedCount} hidden by blocklist)
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.5 }}>
                      Read-only scan. <strong>Send to pending</strong> for items the scorer dropped that should have been kept. <strong>Dismiss</strong> for junk you never want to see again — that dedupe key is permanently blocked from future runs.
                    </div>
                    {previewResult.queryLaneStats && previewResult.queryLaneStats.length > 0 && (
                      <div style={{ marginTop: 10, fontSize: 11, color: t.textMuted, maxWidth: "100%" }}>
                        <div style={{ fontWeight: 800, marginBottom: 6, color: t.text }}>Source / query lane performance (this scan)</div>
                        <div style={{ overflowX: "auto", border: `1px solid ${t.border}`, borderRadius: 8, background: t.bg }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                            <thead>
                              <tr style={{ textAlign: "left", borderBottom: `1px solid ${t.border}` }}>
                                <th style={{ padding: "6px 8px", fontWeight: 800 }}>Lane</th>
                                <th style={{ padding: "6px 6px", fontWeight: 800, textAlign: "right" }}>Fetched</th>
                                <th style={{ padding: "6px 6px", fontWeight: 800, textAlign: "right", color: "#166534" }}>Would insert</th>
                                <th style={{ padding: "6px 6px", fontWeight: 800, textAlign: "right" }}>Low score</th>
                                <th style={{ padding: "6px 6px", fontWeight: 800, textAlign: "right" }}>No kw</th>
                                <th style={{ padding: "6px 6px", fontWeight: 800, textAlign: "right" }}>Neg</th>
                                <th style={{ padding: "6px 6px", fontWeight: 800, textAlign: "right" }}>Dup DB</th>
                                <th style={{ padding: "6px 8px", fontWeight: 800, textAlign: "right" }}>Dup batch</th>
                              </tr>
                            </thead>
                            <tbody>
                              {previewResult.queryLaneStats.map((row) => (
                                <tr key={row.lane} style={{ borderBottom: `1px solid ${t.border}` }}>
                                  <td style={{ padding: "6px 8px", wordBreak: "break-word", maxWidth: 280 }}>{row.lane}</td>
                                  <td style={{ padding: "6px 6px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.fetched}</td>
                                  <td style={{ padding: "6px 6px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.would_insert}</td>
                                  <td style={{ padding: "6px 6px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.below_threshold}</td>
                                  <td style={{ padding: "6px 6px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.no_positive_hits}</td>
                                  <td style={{ padding: "6px 6px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.negative_in_title}</td>
                                  <td style={{ padding: "6px 6px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.duplicate_in_db}</td>
                                  <td style={{ padding: "6px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.duplicate_in_batch}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => { setPreviewResult(null); setPreviewSearch(""); setPreviewStatusFilter("all"); setPreviewDismissedKeys(new Set()); setPreviewSelected(new Set()); }}
                    style={{ padding: "5px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.bg, color: t.text, fontWeight: 700, fontSize: 12, cursor: "pointer" }}
                  >
                    Close
                  </button>
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {(["all", "would_insert", "ai_rejected", "ai_unavailable", "below_threshold", "no_positive_hits", "negative_in_title", "duplicate_in_db", "duplicate_in_batch"] as const).map((s) => {
                    const active = previewStatusFilter === s;
                    const count = s === "all" ? previewResult.candidates.length : (previewResult.byStatus[s] ?? 0);
                    const label =
                      s === "all" ? "All"
                      : s === "would_insert" ? "Would insert"
                      : s === "ai_rejected" ? "AI rejected"
                      : s === "ai_unavailable" ? "AI unavailable"
                      : s === "below_threshold" ? "Below threshold"
                      : s === "no_positive_hits" ? "No EOD keyword"
                      : s === "negative_in_title" ? "Negative phrase"
                      : s === "duplicate_in_db" ? "Already in DB"
                      : "Dup in batch";
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => { setPreviewStatusFilter(s); setPreviewSelected(new Set()); }}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 999,
                          border: "none",
                          background: active ? "#111" : t.badgeBg,
                          color: active ? "white" : t.text,
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {label} · {count}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    placeholder="Filter by headline / source / summary…"
                    style={{ flex: 1, minWidth: 220, border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "7px 11px", fontSize: 13, background: t.input, color: t.text }}
                  />
                  {(() => {
                    const remaining = previewResult.candidates.filter(
                      (c) => !previewDismissedKeys.has(c.dedupe_key) && !previewInsertedKeys.has(c.dedupe_key)
                    ).length;
                    const acted = previewResult.candidates.length - remaining;
                    return (
                      <span style={{ fontSize: 11, color: t.textMuted }}>
                        showing {visibleCandidates.length} of {remaining} left{acted > 0 ? ` · ${acted} done` : ""}
                      </span>
                    );
                  })()}
                  {dismissableVisible.length > 0 && previewStatusFilter !== "would_insert" && (
                    <button
                      type="button"
                      onClick={() => void dismissVisiblePreview(visibleCandidates)}
                      disabled={previewBulkDismissing}
                      style={{ padding: "5px 11px", borderRadius: 8, border: "none", background: "#ef4444", color: "white", fontSize: 12, fontWeight: 700, cursor: previewBulkDismissing ? "default" : "pointer", opacity: previewBulkDismissing ? 0.7 : 1 }}
                      title="Add every visible dedupe key to the permanent blocklist"
                    >
                      {previewBulkDismissing ? "Dismissing…" : `Dismiss all visible (${dismissableVisible.length})`}
                    </button>
                  )}
                </div>

                {actionableVisible.length > 0 && (
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "6px 10px", border: `1px solid ${t.border}`, borderRadius: 8, background: t.bg }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: t.text, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={allActionableSelected}
                        ref={(el) => { if (el) el.indeterminate = someActionableSelected; }}
                        onChange={() => {
                          if (allActionableSelected) clearPreviewSelected();
                          else setPreviewSelected(new Set(actionableVisible.map((c) => c.dedupe_key)));
                        }}
                      />
                      {selectedActionable.length > 0 ? `${selectedActionable.length} selected` : `Select all (${actionableVisible.length})`}
                    </label>
                    {selectedActionable.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => void bulkSendSelectedToPending(selectedActionable)}
                          disabled={previewBulkSending || previewBulkDismissing}
                          style={{ padding: "5px 11px", borderRadius: 8, border: "none", background: "#16a34a", color: "white", fontSize: 12, fontWeight: 700, cursor: previewBulkSending ? "default" : "pointer", opacity: previewBulkSending ? 0.7 : 1 }}
                          title="Force-insert selected candidates into the pending queue"
                        >
                          {previewBulkSending ? "Sending…" : `Send ${selectedActionable.length} to pending`}
                        </button>
                        <button
                          type="button"
                          onClick={() => void bulkDismissSelected(selectedActionable)}
                          disabled={previewBulkDismissing || previewBulkSending}
                          style={{ padding: "5px 11px", borderRadius: 8, border: "none", background: "#ef4444", color: "white", fontSize: 12, fontWeight: 700, cursor: previewBulkDismissing ? "default" : "pointer", opacity: previewBulkDismissing ? 0.7 : 1 }}
                          title="Add selected dedupe keys to the permanent blocklist"
                        >
                          {previewBulkDismissing ? "Dismissing…" : `Dismiss ${selectedActionable.length}`}
                        </button>
                        <button
                          type="button"
                          onClick={clearPreviewSelected}
                          style={{ padding: "5px 11px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.surface, color: t.textMuted, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                        >
                          Clear
                        </button>
                      </>
                    )}
                  </div>
                )}

                <div style={{ display: "grid", gap: 8, maxHeight: 600, overflowY: "auto" }}>
                  {visibleCandidates.map((c, i) => {
                      const inserted = previewInsertedKeys.has(c.dedupe_key);
                      const isInserting = previewInsertingKey === c.dedupe_key;
                      const dismissed = previewDismissedKeys.has(c.dedupe_key);
                      const isDismissing = previewDismissingKey === c.dedupe_key;
                      const statusColor: Record<PreviewStatus, { bg: string; fg: string }> = {
                        would_insert: { bg: isDark ? "#0c3a1f" : "#dcfce7", fg: isDark ? "#86efac" : "#166534" },
                        ai_rejected: { bg: isDark ? "#3a2a00" : "#ffedd5", fg: isDark ? "#fdba74" : "#9a3412" },
                        ai_unavailable: { bg: isDark ? "#1e293b" : "#e2e8f0", fg: isDark ? "#94a3b8" : "#475569" },
                        below_threshold: { bg: isDark ? "#3a2a00" : "#fef9c3", fg: isDark ? "#fde68a" : "#854d0e" },
                        no_positive_hits: { bg: isDark ? "#3a0c0c" : "#fee2e2", fg: isDark ? "#fca5a5" : "#991b1b" },
                        negative_in_title: { bg: isDark ? "#3a0c0c" : "#fee2e2", fg: isDark ? "#fca5a5" : "#991b1b" },
                        duplicate_in_db: { bg: t.badgeBg, fg: t.textMuted },
                        duplicate_in_batch: { bg: t.badgeBg, fg: t.textMuted },
                      };
                      const sc = statusColor[c.status];
                      const statusLabel: Record<PreviewStatus, string> = {
                        would_insert: "would insert",
                        ai_rejected: "AI rejected",
                        ai_unavailable: "AI unavailable",
                        below_threshold: "below threshold",
                        no_positive_hits: "no EOD keyword",
                        negative_in_title: "negative phrase",
                        duplicate_in_db: "already in db",
                        duplicate_in_batch: "dup in batch",
                      };
                      const b = c.breakdown;
                      const selectable = !dismissed && !inserted;
                      const selected = previewSelected.has(c.dedupe_key);
                      return (
                        <div key={`${c.dedupe_key}-${i}`} style={{ border: `1px solid ${selected ? "#1d4ed8" : t.border}`, borderRadius: 10, padding: 10, background: t.bg, display: "grid", gap: 6, opacity: dismissed ? 0.45 : 1, filter: dismissed ? "saturate(0.4)" : "none" }}>
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                            {selectable && (
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => togglePreviewSelected(c.dedupe_key)}
                                style={{ cursor: "pointer" }}
                                aria-label="Select candidate"
                              />
                            )}
                            <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.4, textTransform: "uppercase", padding: "2px 7px", borderRadius: 999, background: sc.bg, color: sc.fg }}>
                              {statusLabel[c.status]}
                            </span>
                            <span style={{ fontSize: 11, color: t.textMuted, background: t.badgeBg, padding: "2px 7px", borderRadius: 999, fontVariantNumeric: "tabular-nums" }}>
                              score {b.score} <span style={{ opacity: 0.6 }}>(raw {b.rawScore})</span>
                            </span>
                            {c.enriched_from_body && (
                              <span
                                style={{ fontSize: 10, fontWeight: 800, padding: "1px 6px", borderRadius: 999, background: isDark ? "#0c2a4a" : "#dbeafe", color: isDark ? "#93c5fd" : "#1e40af" }}
                                title={c.score_before_body !== null ? `Snippet score was ${c.score_before_body}; body fetch raised it to ${b.score}` : "Body fetched"}
                              >
                                BODY
                                {c.score_before_body !== null && b.score > c.score_before_body
                                  ? ` +${b.score - c.score_before_body}`
                                  : ""}
                              </span>
                            )}
                            <span style={{ fontSize: 11, color: t.textMuted }}>
                              T:{b.titleHits} B:{b.bodyHits}
                              {typeof b.leBoostAmount === "number" && b.leBoostAmount > 0 ? ` · LE+${b.leBoostAmount}` : ""}
                              {typeof b.compoundAmount === "number" && b.compoundAmount > 0 ? ` · cmp+${b.compoundAmount}` : ""}
                              {b.hasContext ? " · ctx" : ""} {b.freshnessBonus ? `· fresh+${b.freshnessBonus}` : ""} {b.sourceWeight ? `· src+${b.sourceWeight}` : ""} {b.negativeIn ? `· neg(${b.negativeIn})` : ""}
                            </span>
                            <span style={{ fontSize: 11, fontWeight: 700, color: t.text, marginLeft: "auto" }}>{c.source_name || "external"}</span>
                            {c.is_satire && (
                              <span style={{ fontSize: 10, fontWeight: 800, padding: "1px 6px", borderRadius: 999, background: isDark ? "#3a2a00" : "#fef3c7", color: isDark ? "#fde68a" : "#92400e" }}>SATIRE</span>
                            )}
                          </div>
                          <a href={c.source_url} target="_blank" rel="noreferrer noopener" style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.3, color: t.text, textDecoration: "none" }}>
                            {c.headline}
                          </a>
                          {c.summary && (
                            <div style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.45 }}>
                              {c.summary.length > 240 ? `${c.summary.slice(0, 240)}…` : c.summary}
                            </div>
                          )}
                          {c.intake_debug && (
                            <div style={{ fontSize: 11, color: t.textMuted, lineHeight: 1.45, padding: "8px 10px", borderRadius: 8, background: t.badgeBg, border: `1px solid ${t.border}` }}>
                              <div><strong style={{ color: t.text }}>Intake</strong> · provider {c.intake_debug.provider} · final score {c.intake_debug.final_score}</div>
                              {c.intake_debug.matched_queries.length > 0 && (
                                <div style={{ marginTop: 4 }}>
                                  <span style={{ fontWeight: 700, color: t.text }}>Queries:</span> {c.intake_debug.matched_queries.join(" · ")}
                                </div>
                              )}
                              {c.intake_debug.matched_terms.length > 0 && (
                                <div style={{ marginTop: 4 }}>
                                  <span style={{ fontWeight: 700, color: t.text }}>Matched terms:</span> {c.intake_debug.matched_terms.slice(0, 24).join(", ")}{c.intake_debug.matched_terms.length > 24 ? "…" : ""}
                                </div>
                              )}
                              <div style={{ marginTop: 4, fontStyle: "italic" }}>{c.intake_debug.inclusion_reason.length > 360 ? `${c.intake_debug.inclusion_reason.slice(0, 360)}…` : c.intake_debug.inclusion_reason}</div>
                            </div>
                          )}
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                            <a href={c.source_url} target="_blank" rel="noreferrer noopener" style={{ fontSize: 10, color: "#1d4ed8", wordBreak: "break-all", flex: 1 }}>
                              {c.source_url}
                            </a>
                            {c.status !== "would_insert" && c.status !== "duplicate_in_db" && !inserted && !dismissed && (
                              <button
                                type="button"
                                onClick={() => void insertPreviewCandidate(c)}
                                disabled={isInserting}
                                style={{ padding: "5px 11px", borderRadius: 8, border: "none", background: "#16a34a", color: "white", fontSize: 12, fontWeight: 700, cursor: isInserting ? "default" : "pointer", opacity: isInserting ? 0.7 : 1 }}
                                title="Force-insert this candidate into the pending queue"
                              >
                                {isInserting ? "Sending…" : "Send to pending"}
                              </button>
                            )}
                            {!inserted && !dismissed && (
                              <button
                                type="button"
                                onClick={() => void dismissOnePreview(c)}
                                disabled={isDismissing}
                                style={{ padding: "5px 11px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.surface, color: t.text, fontSize: 12, fontWeight: 700, cursor: isDismissing ? "default" : "pointer", opacity: isDismissing ? 0.7 : 1 }}
                                title="Permanently block this dedupe key from future ingestion runs"
                              >
                                {isDismissing ? "Dismissing…" : "Dismiss"}
                              </button>
                            )}
                            {inserted && (
                              <span style={{ fontSize: 11, fontWeight: 700, color: "#16a34a" }}>✓ Sent</span>
                            )}
                            {dismissed && (
                              <span style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>✓ Blocked</span>
                            )}
                            {c.status === "duplicate_in_db" && (
                              <span style={{ fontSize: 11, color: t.textFaint }}>already in db</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
              );
            })()}

            {newsLoading && (
              <div style={{ padding: 24, textAlign: "center", color: t.textMuted, border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface }}>
                Loading…
              </div>
            )}

            {!newsLoading && newsItems.length === 0 && (
              <div style={{ padding: 24, textAlign: "center", color: t.textFaint, border: `1px solid ${t.border}`, borderRadius: 14, background: t.surface }}>
                {newsFilter === "pending" ? "No items waiting for review." : newsFilter === "published" ? "Nothing has been approved into the feed yet." : "No items have been rejected."}
              </div>
            )}

            <div style={{ display: "grid", gap: 12 }}>
              {newsItems.map((n) => (
                <div key={n.id} style={{ border: `1px solid ${newsSelected.has(n.id) ? "#1d4ed8" : t.border}`, borderRadius: 14, background: t.surface, padding: 14, display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
                    <input
                      type="checkbox"
                      checked={newsSelected.has(n.id)}
                      onChange={() => toggleNewsSelected(n.id)}
                      style={{ marginTop: 4, cursor: "pointer" }}
                      aria-label="Select item"
                    />
                    {(newsManualImageOverrides[n.id]?.trim() || n.thumbnail_url) && (
                      <a href={n.source_url} target="_blank" rel="noreferrer noopener">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={(newsManualImageOverrides[n.id]?.trim() || n.thumbnail_url) ?? ""}
                          alt=""
                          style={{ width: 120, height: 80, objectFit: "cover", borderRadius: 8, flexShrink: 0 }}
                        />
                      </a>
                    )}
                    <div style={{ flex: 1, minWidth: 240 }}>
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <span style={{
                          fontSize: 10, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase",
                          padding: "2px 7px", borderRadius: 999,
                          background: n.is_satire ? (isDark ? "#3a2a00" : "#fef3c7") : (isDark ? "#0c2a4a" : "#dbeafe"),
                          color: n.is_satire ? (isDark ? "#fde68a" : "#92400e") : (isDark ? "#93c5fd" : "#1e40af"),
                        }}>
                          {n.is_satire ? "Satire" : "Newswire"}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: t.text }}>{n.source_name || "external"}</span>
                        {typeof n.relevance_score === "number" && (
                          <span style={{ fontSize: 11, color: t.textMuted, background: t.badgeBg, padding: "2px 7px", borderRadius: 999 }}>
                            score {n.relevance_score.toFixed(0)}
                          </span>
                        )}
                        <span style={{ fontSize: 11, color: t.textFaint, marginLeft: "auto" }}>
                          {n.published_at ? new Date(n.published_at).toLocaleString() : new Date(n.ingested_at).toLocaleString()}
                        </span>
                      </div>
                      <a href={n.source_url} target="_blank" rel="noreferrer noopener" style={{ display: "block", marginTop: 6, fontWeight: 800, fontSize: 16, lineHeight: 1.3, color: t.text, textDecoration: "none" }}>
                        {n.headline}
                      </a>
                      {n.summary && (
                        <div style={{ marginTop: 6, fontSize: 13, color: t.textMuted, lineHeight: 1.5 }}>{n.summary}</div>
                      )}
                      {n.raw_payload?.intake_debug && (
                        <div style={{ marginTop: 8, fontSize: 11, color: t.textMuted, lineHeight: 1.45, padding: "8px 10px", borderRadius: 8, background: t.bg, border: `1px solid ${t.border}` }}>
                          <div><strong style={{ color: t.text }}>Intake debug</strong> · score {n.raw_payload.intake_debug.final_score} · {n.raw_payload.intake_debug.provider}</div>
                          {n.raw_payload.intake_debug.matched_queries.length > 0 && (
                            <div style={{ marginTop: 4 }}><strong style={{ color: t.text }}>Queries:</strong> {n.raw_payload.intake_debug.matched_queries.join(" · ")}</div>
                          )}
                          {n.raw_payload.intake_debug.matched_terms.length > 0 && (
                            <div style={{ marginTop: 4 }}><strong style={{ color: t.text }}>Terms:</strong> {n.raw_payload.intake_debug.matched_terms.slice(0, 20).join(", ")}{n.raw_payload.intake_debug.matched_terms.length > 20 ? "…" : ""}</div>
                          )}
                          <div style={{ marginTop: 4, fontStyle: "italic" }}>{n.raw_payload.intake_debug.inclusion_reason.length > 300 ? `${n.raw_payload.intake_debug.inclusion_reason.slice(0, 300)}…` : n.raw_payload.intake_debug.inclusion_reason}</div>
                        </div>
                      )}
                      <a href={n.source_url} target="_blank" rel="noreferrer noopener" style={{ display: "inline-block", marginTop: 6, fontSize: 11, color: "#1d4ed8", wordBreak: "break-all" }}>
                        {n.source_url}
                      </a>
                    </div>
                  </div>
                  {(newsFilter === "pending" || newsFilter === "published") && (
                    <div style={{ display: "grid", gap: 8 }}>
                      <div style={{ display: "grid", gap: 5 }}>
                        <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>
                          Override photo (optional)
                        </label>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                          <label
                            style={{
                              padding: "7px 12px",
                              borderRadius: 8,
                              border: "none",
                              background: "#374151",
                              color: "white",
                              fontWeight: 700,
                              fontSize: 12,
                              cursor: newsManualImageUploadingId === n.id || newsManualImageSavingId === n.id ? "default" : "pointer",
                              opacity: newsManualImageUploadingId === n.id || newsManualImageSavingId === n.id ? 0.7 : 1,
                            }}
                          >
                            {newsManualImageUploadingId === n.id
                              ? "Uploading…"
                              : newsManualImageSavingId === n.id
                                ? "Saving…"
                                : (newsManualImageOverrides[n.id] ?? "").trim()
                                  ? "Change photo"
                                  : "Choose photo"}
                            <input
                              type="file"
                              accept="image/*"
                              style={{ display: "none" }}
                              disabled={newsManualImageUploadingId === n.id || newsManualImageSavingId === n.id}
                              onChange={(e) => {
                                const file = e.target.files?.[0] ?? null;
                                void handleNewsThumbnailPick(n.id, file);
                                e.currentTarget.value = "";
                              }}
                            />
                          </label>
                          {(newsManualImageOverrides[n.id] ?? "").trim().length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setNewsManualImageOverrides((prev) => ({ ...prev, [n.id]: "" }));
                                void saveNewsManualImageOverride(n.id, null);
                              }}
                              disabled={newsManualImageSavingId === n.id}
                              style={{ padding: "7px 12px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.surface, color: t.text, fontWeight: 700, fontSize: 12, cursor: newsManualImageSavingId === n.id ? "default" : "pointer", opacity: newsManualImageSavingId === n.id ? 0.7 : 1 }}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                        {newsFilter === "pending" && (
                          <>
                            <button
                              type="button"
                              onClick={() => void actOnNewsItem(n.id, "reject")}
                              disabled={newsActingId === n.id}
                              style={{ padding: "7px 14px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.surface, color: t.text, fontWeight: 700, fontSize: 13, cursor: newsActingId === n.id ? "default" : "pointer", opacity: newsActingId === n.id ? 0.7 : 1 }}
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => void actOnNewsItem(n.id, "approve")}
                              disabled={newsActingId === n.id}
                              style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#16a34a", color: "white", fontWeight: 700, fontSize: 13, cursor: newsActingId === n.id ? "default" : "pointer", opacity: newsActingId === n.id ? 0.7 : 1 }}
                            >
                              {newsActingId === n.id ? "Saving…" : "Approve to feed"}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                  {newsFilter !== "pending" && n.reviewed_at && (
                    <div style={{ fontSize: 11, color: t.textFaint, textAlign: "right" }}>
                      Reviewed {new Date(n.reviewed_at).toLocaleString()}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── WAITLIST TAB ── */}
        {activeTab === "waitlist" && (
          <div style={{ marginTop: 20, display: "grid", gap: 16 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 12,
                justifyContent: "space-between",
                border: `1px solid ${t.border}`,
                borderRadius: 12,
                padding: "14px 16px",
                background: t.surface,
              }}
            >
              <div>
                <div style={{ fontSize: 13, color: t.textMuted, fontWeight: 600 }}>Member waitlist</div>
                <div style={{ fontSize: 12, color: t.textMuted, marginTop: 4, maxWidth: 420, lineHeight: 1.45 }}>
                  Pre-signup leads for recruiting and approvals. Admin-only — removed automatically when a member is approved.
                </div>
                <div style={{ fontSize: 22, fontWeight: 900, color: t.text, marginTop: 8 }}>
                  {waitlistLoading ? "…" : `${waitlistRows.length.toLocaleString()} total`}
                  {waitlistSearch.trim() ? (
                    <span style={{ fontSize: 14, fontWeight: 600, color: t.textMuted, marginLeft: 8 }}>
                      ({filteredWaitlistRows.length} shown)
                    </span>
                  ) : null}
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", flex: 1, justifyContent: "flex-end", minWidth: 0 }}>
                <input
                  type="search"
                  value={waitlistSearch}
                  onChange={(e) => setWaitlistSearch(e.target.value)}
                  placeholder="Search name, email, or service…"
                  aria-label="Filter waitlist by name, email, or service"
                  style={{
                    minWidth: 200,
                    maxWidth: 360,
                    flex: "1 1 200px",
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: `1px solid ${t.inputBorder}`,
                    background: t.input,
                    color: t.text,
                    fontSize: 14,
                    boxSizing: "border-box",
                  }}
                />
                <button type="button" onClick={() => void downloadWaitlistCsv(filteredWaitlistRows).catch(() => alert("Could not export the waitlist. Please try again."))} disabled={filteredWaitlistRows.length === 0} style={{ ...actionBtn("#374151"), opacity: filteredWaitlistRows.length === 0 ? 0.5 : 1, cursor: filteredWaitlistRows.length === 0 ? "not-allowed" : "pointer" }}>
                  Export CSV
                </button>
                <button type="button" onClick={() => void loadWaitlist()} disabled={waitlistLoading} style={{ ...actionBtn("#111"), opacity: waitlistLoading ? 0.7 : 1 }}>
                  {waitlistLoading ? "…" : "↻ Refresh"}
                </button>
              </div>
            </div>

            {waitlistError && (
              <div style={{ border: "1px solid #fca5a5", borderRadius: 12, padding: 14, background: isDark ? "#2a1515" : "#fff5f5", color: "#b91c1c", fontSize: 14, fontWeight: 600 }}>
                {waitlistError}
              </div>
            )}

            {!waitlistLoading && !waitlistError && waitlistRows.length === 0 && (
              <div style={{ color: t.textFaint, fontSize: 14, padding: 16, border: `1px dashed ${t.border}`, borderRadius: 12 }}>
                No waitlist signups yet.
              </div>
            )}

            {waitlistLoading && waitlistRows.length === 0 && !waitlistError && (
              <div style={{ color: t.textMuted, fontSize: 14, padding: 16 }}>Loading waitlist…</div>
            )}

            {filteredWaitlistRows.length > 0 && !isMobile && (
              <div style={{ border: `1px solid ${t.border}`, borderRadius: 12, overflow: "hidden", background: t.surface }}>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: 600 }}>
                    <thead>
                      <tr style={{ background: t.badgeBg, color: t.text, textAlign: "left" }}>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}` }}>Name</th>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}` }}>Email</th>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}` }}>Service</th>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}`, whiteSpace: "nowrap" }}>Joined Date</th>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}`, width: 100, textAlign: "right" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredWaitlistRows.map((r) => (
                        <tr key={r.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                          <td style={{ padding: "12px 14px", fontWeight: 600, color: t.text, verticalAlign: "top" }}>{waitlistDisplayName(r)}</td>
                          <td style={{ padding: "12px 14px", color: t.text, wordBreak: "break-all", verticalAlign: "top" }}>{r.email}</td>
                          <td style={{ padding: "12px 14px", color: t.textMuted, verticalAlign: "top" }}>{r.service?.trim() || "—"}</td>
                          <td style={{ padding: "12px 14px", color: t.textMuted, whiteSpace: "nowrap", verticalAlign: "top" }}>
                            {new Date(r.created_at).toLocaleString()}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right", verticalAlign: "top" }}>
                            <button
                              type="button"
                              onClick={() => deleteWaitlistSignup(r.id, r.email)}
                              disabled={actionLoading === `waitlist-${r.id}`}
                              style={{ ...actionBtn("#ef4444"), fontSize: 12, padding: "6px 12px" }}
                            >
                              {actionLoading === `waitlist-${r.id}` ? "…" : "Delete"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {filteredWaitlistRows.length > 0 && isMobile && (
              <div style={{ display: "grid", gap: 10 }}>
                {filteredWaitlistRows.map((r) => (
                  <div key={r.id} style={{ border: `1px solid ${t.border}`, borderRadius: 12, padding: 14, background: t.surface }}>
                    <div style={{ fontWeight: 800, fontSize: 15, color: t.text }}>{waitlistDisplayName(r)}</div>
                    <div style={{ fontSize: 13, color: t.text, marginTop: 6, wordBreak: "break-all" }}>{r.email}</div>
                    <div style={{ fontSize: 13, color: t.textMuted, marginTop: 6 }}>Service: {r.service?.trim() || "—"}</div>
                    <div style={{ fontSize: 12, color: t.textFaint, marginTop: 8 }}>Joined {new Date(r.created_at).toLocaleString()}</div>
                    <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        onClick={() => deleteWaitlistSignup(r.id, r.email)}
                        disabled={actionLoading === `waitlist-${r.id}`}
                        style={{ ...actionBtn("#ef4444"), fontSize: 12, padding: "6px 12px" }}
                      >
                        {actionLoading === `waitlist-${r.id}` ? "…" : "Delete"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!waitlistLoading && waitlistRows.length > 0 && filteredWaitlistRows.length === 0 && (
              <div style={{ color: t.textMuted, fontSize: 14, padding: 12 }}>No rows match your search.</div>
            )}
          </div>
        )}

        {/* ── LEMON LOT TAB ── */}
        {activeTab === "lemon_lot" && (
          <div style={{ marginTop: 20, display: "grid", gap: 16 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 12,
                justifyContent: "space-between",
                border: `1px solid ${t.border}`,
                borderRadius: 12,
                padding: "14px 16px",
                background: t.surface,
              }}
            >
              <div>
                <div style={{ fontSize: 13, color: t.textMuted, fontWeight: 600 }}>Lemon Lot (marketplace)</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: t.text, marginTop: 2 }}>
                  {lemonLotLoading ? "…" : `${lemonLotRows.length.toLocaleString()} listings`}
                  {lemonLotSearch.trim() ? (
                    <span style={{ fontSize: 14, fontWeight: 600, color: t.textMuted, marginLeft: 8 }}>
                      ({filteredLemonLotRows.length} shown)
                    </span>
                  ) : null}
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", flex: 1, justifyContent: "flex-end", minWidth: 0 }}>
                <input
                  type="search"
                  value={lemonLotSearch}
                  onChange={(e) => setLemonLotSearch(e.target.value)}
                  placeholder="Search title, seller, category, id…"
                  aria-label="Filter Lemon Lot listings"
                  style={{
                    minWidth: 200,
                    maxWidth: 360,
                    flex: "1 1 200px",
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: `1px solid ${t.inputBorder}`,
                    background: t.input,
                    color: t.text,
                    fontSize: 14,
                    boxSizing: "border-box",
                  }}
                />
                <button
                  type="button"
                  onClick={() => void loadLemonLot()}
                  disabled={lemonLotLoading}
                  style={{ ...actionBtn("#111"), opacity: lemonLotLoading ? 0.7 : 1 }}
                >
                  {lemonLotLoading ? "…" : "↻ Refresh"}
                </button>
              </div>
            </div>

            {lemonLotError && (
              <div
                style={{
                  border: "1px solid #fca5a5",
                  borderRadius: 12,
                  padding: 14,
                  background: isDark ? "#2a1515" : "#fff5f5",
                  color: "#b91c1c",
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                {lemonLotError}
              </div>
            )}

            {!lemonLotLoading && !lemonLotError && lemonLotRows.length === 0 && (
              <div style={{ color: t.textFaint, fontSize: 14, padding: 16, border: `1px dashed ${t.border}`, borderRadius: 12 }}>
                No marketplace listings yet.
              </div>
            )}

            {lemonLotLoading && lemonLotRows.length === 0 && !lemonLotError && (
              <div style={{ color: t.textMuted, fontSize: 14, padding: 16 }}>Loading listings…</div>
            )}

            {filteredLemonLotRows.length > 0 && !isMobile && (
              <div style={{ border: `1px solid ${t.border}`, borderRadius: 12, overflow: "hidden", background: t.surface }}>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: 720 }}>
                    <thead>
                      <tr style={{ background: t.badgeBg, color: t.text, textAlign: "left" }}>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}` }}>Title</th>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}` }}>Seller</th>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}` }}>Category</th>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}` }}>Status</th>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}`, whiteSpace: "nowrap" }}>Approved</th>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}`, whiteSpace: "nowrap" }}>Created</th>
                        <th style={{ padding: "12px 14px", fontWeight: 800, borderBottom: `1px solid ${t.border}`, width: 160, textAlign: "right" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLemonLotRows.map((r) => {
                        const title = displayListingTitle(r);
                        return (
                          <tr key={r.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                            <td style={{ padding: "12px 14px", fontWeight: 600, color: t.text, verticalAlign: "top", maxWidth: 220 }}>
                              <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</span>
                              <span style={{ fontSize: 11, color: t.textFaint, fontFamily: "monospace" }}>{r.id.slice(0, 8)}…</span>
                            </td>
                            <td style={{ padding: "12px 14px", color: t.text, verticalAlign: "top" }}>
                              <Link href={`/profile/${r.user_id}`} style={{ color: "#2563eb", fontWeight: 600 }}>
                                {lemonLotSellerLabels[r.user_id] ?? r.user_id.slice(0, 8)}
                              </Link>
                            </td>
                            <td style={{ padding: "12px 14px", color: t.textMuted, verticalAlign: "top" }}>{r.category}</td>
                            <td style={{ padding: "12px 14px", color: t.textMuted, verticalAlign: "top" }}>{r.status}</td>
                            <td style={{ padding: "12px 14px", color: t.textMuted, verticalAlign: "top" }}>{r.approved ? "Yes" : "No"}</td>
                            <td style={{ padding: "12px 14px", color: t.textMuted, whiteSpace: "nowrap", verticalAlign: "top" }}>
                              {new Date(r.created_at).toLocaleString()}
                            </td>
                            <td style={{ padding: "12px 14px", textAlign: "right", verticalAlign: "top" }}>
                              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
                                <button
                                  type="button"
                                  onClick={() => setLemonLotModalRow({ ...r })}
                                  disabled={actionLoading === `lemonlot-save-${r.id}`}
                                  style={{ ...actionBtn("#1d4ed8"), fontSize: 12, padding: "6px 12px" }}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteLemonLotListing(r.id, title.slice(0, 120))}
                                  disabled={actionLoading === `lemonlot-${r.id}`}
                                  style={{ ...actionBtn("#ef4444"), fontSize: 12, padding: "6px 12px" }}
                                >
                                  {actionLoading === `lemonlot-${r.id}` ? "…" : "Delete"}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {filteredLemonLotRows.length > 0 && isMobile && (
              <div style={{ display: "grid", gap: 10 }}>
                {filteredLemonLotRows.map((r) => {
                  const title = displayListingTitle(r);
                  return (
                    <div key={r.id} style={{ border: `1px solid ${t.border}`, borderRadius: 12, padding: 14, background: t.surface }}>
                      <div style={{ fontWeight: 800, fontSize: 15, color: t.text }}>{title}</div>
                      <div style={{ fontSize: 12, color: t.textFaint, marginTop: 4, fontFamily: "monospace" }}>{r.id}</div>
                      <div style={{ fontSize: 13, color: t.textMuted, marginTop: 8 }}>
                        Seller:{" "}
                        <Link href={`/profile/${r.user_id}`} style={{ color: "#2563eb", fontWeight: 600 }}>
                          {lemonLotSellerLabels[r.user_id] ?? r.user_id.slice(0, 8)}
                        </Link>
                      </div>
                      <div style={{ fontSize: 13, color: t.textMuted, marginTop: 4 }}>
                        {r.category} · {r.status} · {r.approved ? "approved" : "not approved"}
                      </div>
                      <div style={{ fontSize: 12, color: t.textFaint, marginTop: 8 }}>{new Date(r.created_at).toLocaleString()}</div>
                      <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() => setLemonLotModalRow({ ...r })}
                          style={{ ...actionBtn("#1d4ed8"), fontSize: 12, padding: "6px 12px" }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteLemonLotListing(r.id, title.slice(0, 120))}
                          disabled={actionLoading === `lemonlot-${r.id}`}
                          style={{ ...actionBtn("#ef4444"), fontSize: 12, padding: "6px 12px" }}
                        >
                          {actionLoading === `lemonlot-${r.id}` ? "…" : "Delete"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!lemonLotLoading && lemonLotRows.length > 0 && filteredLemonLotRows.length === 0 && (
              <div style={{ color: t.textMuted, fontSize: 14, padding: 12 }}>No rows match your search.</div>
            )}
          </div>
        )}

        {/* ── EVENTS TAB ── */}
        {activeTab === "events" && (
          <div style={{ marginTop: 20, display: "grid", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {eventsAdminScrapbookReviewOpen ? (
                <button
                  type="button"
                  onClick={() => setEventsAdminScrapbookReviewOpen(false)}
                  style={{
                    ...tabStyle("events"),
                    background: "#111",
                    color: "white",
                    fontSize: 13,
                    padding: "6px 14px",
                  }}
                >
                  ← Events & memorials
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setEventsAdminScrapbookReviewOpen(true)}
                  style={{
                    ...tabStyle("events"),
                    background: t.badgeBg,
                    color: t.text,
                    fontSize: 13,
                    padding: "6px 14px",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  Scrapbook review
                  {tabNotifyBadge(pendingCounts.scrapbook)}
                </button>
              )}
            </div>

            {!eventsAdminScrapbookReviewOpen && (
              <div style={{ border: `1px solid ${t.border}`, borderRadius: 14, padding: 24, background: t.surface }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-start", marginBottom: 16 }}>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 6 }}>
                      Pending EODWF imports
                      {pendingCounts.events > 0 ? (
                        <span style={{ marginLeft: 8, verticalAlign: "middle" }}>{tabNotifyBadge(pendingCounts.events)}</span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: 14, color: t.textMuted }}>
                      Preview the calendar card as it will appear, then approve to publish or reject to delete.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void pullEodwfEventsNow()}
                    disabled={eodwfPulling}
                    style={{
                      ...actionBtn("#1d4ed8"),
                      fontSize: 13,
                      padding: "10px 16px",
                      opacity: eodwfPulling ? 0.7 : 1,
                    }}
                  >
                    {eodwfPulling ? "Pulling…" : "Pull from EODWF now"}
                  </button>
                </div>

                {pendingImportEvents.length === 0 ? (
                  <div style={{ color: t.textFaint, fontSize: 14 }}>
                    No pending imports. Use “Pull from EODWF now” or wait for the monthly cron.
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 16 }}>
                    {pendingImportEvents.map((ev) => {
                      const previewOpen = pendingEventPreviewId === ev.id;
                      const busy = pendingEventActionId === ev.id;
                      return (
                        <div key={ev.id} style={{ display: "grid", gap: 10 }}>
                          <EventCalendarCard
                            event={ev}
                            theme={t}
                            sourceLabel={sourceTypeLabel(ev.source_type)}
                            onOpen={() => setPendingEventPreviewId(previewOpen ? null : ev.id)}
                          />
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              onClick={() => setPendingEventPreviewId(previewOpen ? null : ev.id)}
                              style={{ ...actionBtn("#374151"), fontSize: 12, padding: "6px 12px" }}
                            >
                              {previewOpen ? "Hide full card" : "Preview full card"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEvent({
                                  id: ev.id,
                                  title: ev.title,
                                  description: ev.description ?? "",
                                  date: ev.date,
                                  organization: ev.organization ?? "",
                                  signup_url: ev.signup_url ?? "",
                                  image_url: ev.image_url ?? "",
                                  location: ev.location ?? "",
                                  event_time: ev.event_time ?? "",
                                  poc_name: ev.poc_name ?? "",
                                  poc_phone: ev.poc_phone ?? "",
                                });
                              }}
                              style={{ ...actionBtn("#1d4ed8"), fontSize: 12, padding: "6px 12px" }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void approvePendingEvent(ev.id)}
                              style={{ ...actionBtn("#15803d"), fontSize: 12, padding: "6px 12px" }}
                            >
                              {busy ? "…" : "Approve"}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => rejectPendingEvent(ev.id, ev.title)}
                              style={{ ...actionBtn("#ef4444"), fontSize: 12, padding: "6px 12px" }}
                            >
                              Reject
                            </button>
                          </div>
                          {previewOpen && (
                            <div
                              style={{
                                border: `1px solid ${t.border}`,
                                borderRadius: 12,
                                padding: 16,
                                background: t.bg,
                              }}
                            >
                              <div style={{ fontSize: 12, fontWeight: 800, color: t.textMuted, marginBottom: 12, textTransform: "uppercase", letterSpacing: 0.6 }}>
                                Publish preview
                              </div>
                              <EventDetailPanel event={ev} theme={t} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {!eventsAdminScrapbookReviewOpen && (
            <>
            <AdminCircuitPanel
              theme={t}
              eventIds={adminEvents.map((ev) => ({ id: ev.id, title: ev.title || "Untitled Event" }))}
            />
            <div style={{ border: `1px solid ${t.border}`, borderRadius: 14, padding: 24, background: t.surface }}>
              <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 6 }}>Manage Events</div>
              <div style={{ fontSize: 14, color: t.textMuted, marginBottom: 16 }}>
                Review, edit, or delete published calendar events (same data as the Events page).
              </div>

              {adminEvents.length > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                  <input
                    type="search"
                    value={eventSearch}
                    onChange={(e) => setEventSearch(e.target.value)}
                    placeholder="Search by title, organization, location, POC..."
                    style={{
                      flex: 1,
                      border: `1px solid ${t.inputBorder}`,
                      borderRadius: 10,
                      padding: "8px 12px",
                      fontSize: 14,
                      background: t.input,
                      color: t.text,
                      outline: "none",
                    }}
                  />
                  {eventSearch.trim() && (
                    <span style={{ fontSize: 12, color: t.textMuted, whiteSpace: "nowrap" }}>
                      {filteredAdminEvents.length} / {adminEvents.length}
                    </span>
                  )}
                </div>
              )}

              {adminEvents.length === 0 && (
                <div style={{ color: t.textFaint, fontSize: 14 }}>No events yet.</div>
              )}
              {adminEvents.length > 0 && filteredAdminEvents.length === 0 && (
                <div style={{ color: t.textFaint, fontSize: 14 }}>No events match “{eventSearch}”.</div>
              )}

              <div style={{ display: "grid", gap: 12, minWidth: 0, width: "100%" }}>
                {filteredAdminEvents.map((ev) => (
                  <div key={ev.id}>
                    {editingEvent?.id === ev.id ? (
                      <div style={{ border: "2px solid #1e3a5f", borderRadius: 12, padding: 16, display: "grid", gap: 10 }}>
                        <input
                          value={editingEvent.title}
                          onChange={(e) => setEditingEvent((p) => p && ({ ...p, title: e.target.value }))}
                          placeholder="Event title"
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        <input
                          type="date"
                          value={editingEvent.date}
                          onChange={(e) => setEditingEvent((p) => p && ({ ...p, date: e.target.value }))}
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        <input
                          value={editingEvent.organization}
                          onChange={(e) => setEditingEvent((p) => p && ({ ...p, organization: e.target.value }))}
                          placeholder="Organization (optional)"
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        <input
                          value={editingEvent.signup_url}
                          onChange={(e) => setEditingEvent((p) => p && ({ ...p, signup_url: e.target.value }))}
                          placeholder="Sign-up URL (optional)"
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        <input
                          value={editingEvent.event_time}
                          onChange={(e) => setEditingEvent((p) => p && ({ ...p, event_time: e.target.value }))}
                          placeholder='Time (e.g. "6:00 PM EST")'
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        <input
                          value={editingEvent.location}
                          onChange={(e) => setEditingEvent((p) => p && ({ ...p, location: e.target.value }))}
                          placeholder="Location / address (optional)"
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        <input
                          value={editingEvent.poc_name}
                          onChange={(e) => setEditingEvent((p) => p && ({ ...p, poc_name: e.target.value }))}
                          placeholder="POC name (optional)"
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        <input
                          value={editingEvent.poc_phone}
                          onChange={(e) => setEditingEvent((p) => p && ({ ...p, poc_phone: e.target.value }))}
                          placeholder="POC phone (optional)"
                          type="tel"
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        <input
                          value={editingEvent.image_url}
                          onChange={(e) => setEditingEvent((p) => p && ({ ...p, image_url: e.target.value }))}
                          placeholder="Cover image URL (optional)"
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        <input
                          ref={eventPhotoInputRef}
                          type="file"
                          accept="image/*"
                          style={{ display: "none" }}
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            void handleEventPhotoPick(file);
                            e.currentTarget.value = "";
                          }}
                        />
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() => eventPhotoInputRef.current?.click()}
                            disabled={eventPhotoUploading}
                            style={{
                              background: "#1e3a5f",
                              color: "white",
                              border: "none",
                              borderRadius: 8,
                              padding: "7px 12px",
                              fontWeight: 700,
                              fontSize: 13,
                              cursor: eventPhotoUploading ? "not-allowed" : "pointer",
                              opacity: eventPhotoUploading ? 0.6 : 1,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {eventPhotoUploading ? "Uploading..." : editingEvent.image_url?.trim() ? "Change Photo" : "Add Photo"}
                          </button>
                          {editingEvent.image_url?.trim() && (
                            <button
                              type="button"
                              onClick={() => setEditingEvent((p) => (p ? { ...p, image_url: "" } : p))}
                              disabled={eventPhotoUploading}
                              style={{
                                background: t.badgeBg,
                                color: t.text,
                                border: `1px solid ${t.border}`,
                                borderRadius: 8,
                                padding: "7px 12px",
                                fontWeight: 700,
                                fontSize: 13,
                                cursor: eventPhotoUploading ? "not-allowed" : "pointer",
                                opacity: eventPhotoUploading ? 0.6 : 1,
                                whiteSpace: "nowrap",
                              }}
                            >
                              Clear Photo
                            </button>
                          )}
                        </div>
                        {editingEvent.image_url?.trim() && (
                          <div style={{ position: "relative", width: 160, height: 100 }}>
                            <img
                              src={editingEvent.image_url}
                              alt=""
                              style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 8, border: `2px solid ${t.border}` }}
                            />
                            <button
                              type="button"
                              onClick={() => eventPhotoInputRef.current?.click()}
                              disabled={eventPhotoUploading}
                              style={{
                                position: "absolute",
                                inset: 0,
                                border: "none",
                                borderRadius: 8,
                                background: "rgba(0,0,0,0.38)",
                                color: "white",
                                fontSize: 11,
                                fontWeight: 800,
                                cursor: eventPhotoUploading ? "not-allowed" : "pointer",
                              }}
                              title="Change event photo"
                            >
                              {eventPhotoUploading ? "Uploading..." : "Change Photo"}
                            </button>
                          </div>
                        )}
                        <textarea
                          value={editingEvent.description}
                          onChange={(e) => setEditingEvent((p) => p && ({ ...p, description: e.target.value }))}
                          placeholder="Description (optional)"
                          rows={4}
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text, resize: "vertical" }}
                        />
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={updateAdminEvent}
                            disabled={eventEditSaving || !editingEvent.title.trim() || !editingEvent.date}
                            style={{ background: "#1e3a5f", color: "white", border: "none", borderRadius: 8, padding: "8px 18px", fontWeight: 800, fontSize: 14, cursor: "pointer", opacity: eventEditSaving ? 0.6 : 1 }}
                          >
                            {eventEditSaving ? "Saving..." : "Save Changes"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingEvent(null)}
                            style={{ background: t.badgeBg, color: t.text, border: "none", borderRadius: 8, padding: "8px 18px", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : isMobile ? (
                      <div
                        style={{
                          border: `1px solid ${t.border}`,
                          borderRadius: 14,
                          padding: 16,
                          background: t.bg,
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                          boxSizing: "border-box",
                          width: "100%",
                          maxWidth: "100%",
                        }}
                      >
                        <div style={{ fontWeight: 800, fontSize: 16, lineHeight: 1.25 }}>{ev.title}</div>
                        <div style={{ fontSize: 13, color: t.textMuted }}>
                          {new Date(`${ev.date}T12:00:00`).toLocaleDateString("en-US", {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                          {ev.organization ? ` · ${ev.organization}` : ""}
                        </div>
                        {ev.description && (
                          <div style={{ fontSize: 13, color: t.textMuted, lineHeight: 1.45, wordBreak: "break-word" }}>{ev.description}</div>
                        )}
                        {ev.signup_url && (
                          <a href={ev.signup_url} target="_blank" rel="noreferrer" style={{ fontSize: 12, fontWeight: 700, color: "#7c3aed", wordBreak: "break-all" }}>
                            Sign-up link ↗
                          </a>
                        )}
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingEvent({
                                id: ev.id,
                                title: ev.title,
                                description: ev.description ?? "",
                                date: ev.date,
                                organization: ev.organization ?? "",
                                signup_url: ev.signup_url ?? "",
                                image_url: ev.image_url ?? "",
                                location: ev.location ?? "",
                                event_time: ev.event_time ?? "",
                                poc_name: ev.poc_name ?? "",
                                poc_phone: ev.poc_phone ?? "",
                              })
                            }
                            style={{ background: "#1e3a5f", color: "white", border: "none", borderRadius: 8, padding: "8px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteAdminEvent(ev.id, ev.title)}
                            style={{ background: "#ef4444", color: "white", border: "none", borderRadius: 8, padding: "8px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap", minWidth: 0, width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: 10, border: `1px solid ${t.border}`, background: t.bg, overflow: "hidden" }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 800, fontSize: 14, wordBreak: "break-word" }}>{ev.title}</div>
                          <div style={{ fontSize: 12, color: t.textMuted, marginTop: 2 }}>
                            {new Date(`${ev.date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                            {ev.organization ? ` · ${ev.organization}` : ""}
                          </div>
                          {ev.description && (
                            <div style={{ fontSize: 12, color: t.textFaint, marginTop: 2, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                              {ev.description}
                            </div>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexShrink: 0, marginLeft: "auto", flexWrap: "wrap", justifyContent: "flex-end", maxWidth: "100%" }}>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingEvent({
                                id: ev.id,
                                title: ev.title,
                                description: ev.description ?? "",
                                date: ev.date,
                                organization: ev.organization ?? "",
                                signup_url: ev.signup_url ?? "",
                                image_url: ev.image_url ?? "",
                                location: ev.location ?? "",
                                event_time: ev.event_time ?? "",
                                poc_name: ev.poc_name ?? "",
                                poc_phone: ev.poc_phone ?? "",
                              })
                            }
                            style={{ background: "#1e3a5f", color: "white", border: "none", borderRadius: 8, padding: "6px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteAdminEvent(ev.id, ev.title)}
                            style={{ background: "#ef4444", color: "white", border: "none", borderRadius: 8, padding: "6px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Add memorial (admin) */}
            <div style={{ border: `1px solid ${t.border}`, borderRadius: 14, padding: 24, background: t.surface }}>
              <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 6 }}>Add Memorial</div>
              <div style={{ fontSize: 14, color: t.textMuted, marginBottom: 16, lineHeight: 1.6 }}>
                {memWizPath === "us"
                  ? "Paste an EODWF or Bomb Tech Memorial URL and click Get info, or fill in manually. Admin adds publish immediately."
                  : "International path: country + bio required. Admin adds publish immediately (no review queue)."}
              </div>
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ display: "grid", gap: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: t.text }}>Path</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
                    {([
                      { value: "us" as const, label: "United States" },
                      { value: "international" as const, label: "International" },
                    ]).map((option) => {
                      const selected = memWizPath === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            setMemWizPath(option.value);
                            setMemWizCategory("military");
                            setMemWizService("");
                            setMemWizCountry("");
                            setMemWizOrganization("");
                            setMemWizMsg(null);
                          }}
                          style={{
                            border: `2px solid ${selected ? memorialAddWizTheme.color : t.border}`,
                            borderRadius: 12,
                            padding: "10px 12px",
                            background: selected ? memorialAddWizTheme.color : t.surface,
                            color: selected ? "white" : t.text,
                            cursor: "pointer",
                            textAlign: "left",
                          }}
                        >
                          <div style={{ fontWeight: 900, fontSize: 14 }}>{option.label}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                {memWizPath === "international" && (
                  <div style={{ display: "grid", gap: 6, maxWidth: 360 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Country *</label>
                    <select
                      value={memWizCountry}
                      onChange={(e) => setMemWizCountry(e.target.value)}
                      style={{
                        border: `1px solid ${t.inputBorder}`,
                        borderRadius: 8,
                        padding: "8px 10px",
                        fontSize: 14,
                        background: t.input,
                        color: t.text,
                        fontWeight: 600,
                      }}
                    >
                      <option value="">Select country</option>
                      {INTERNATIONAL_MEMORIAL_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div style={{ display: "grid", gap: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: t.text }}>Memorial type</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
                    {(memWizPath === "us" ? US_MEMORIAL_CATEGORIES : INTERNATIONAL_MEMORIAL_CATEGORIES).map((option) => {
                      const color =
                        memWizPath === "international"
                          ? MEMORIAL_JOINT_PURPLE
                          : option.value === "leo_fed" || option.value === "law_enforcement" || option.value === "federal" || option.value === "civil_service"
                            ? MEMORIAL_LEO_COLOR
                            : option.value === "humanitarian_mine_action"
                              ? MEMORIAL_HMA_COLOR
                              : MEMORIAL_MILITARY_COLOR;
                      const selected = memWizCategory === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            setMemWizCategory(option.value);
                            if (option.value !== "military") setMemWizService("");
                          }}
                          style={{
                            border: `2px solid ${selected ? color : t.border}`,
                            borderRadius: 12,
                            padding: "10px 12px",
                            background: selected ? color : t.surface,
                            color: selected ? "white" : t.text,
                            cursor: "pointer",
                            textAlign: "left",
                          }}
                        >
                          <div style={{ fontWeight: 900, fontSize: 14 }}>{option.label}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                {memWizCategory === "military" && memWizPath === "us" && (
                  <div style={{ display: "grid", gap: 6, maxWidth: 360 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Service (optional)</label>
                    <select
                      value={memWizService}
                      onChange={(e) => setMemWizService(e.target.value)}
                      style={{
                        border: `1px solid ${t.inputBorder}`,
                        borderRadius: 8,
                        padding: "8px 10px",
                        fontSize: 14,
                        background: t.input,
                        color: t.text,
                        fontWeight: 600,
                      }}
                    >
                      <option value="">Not specified</option>
                      {MEMORIAL_MILITARY_SERVICE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                )}
                {memWizCategory === "military" && memWizPath === "international" && (
                  <div style={{ display: "grid", gap: 6, maxWidth: 360 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Service / branch *</label>
                    <input
                      value={memWizService}
                      onChange={(e) => setMemWizService(e.target.value)}
                      placeholder="e.g. Royal Engineers"
                      style={{
                        border: `1px solid ${t.inputBorder}`,
                        borderRadius: 8,
                        padding: "8px 12px",
                        fontSize: 14,
                        background: t.input,
                        color: t.text,
                      }}
                    />
                  </div>
                )}
                {memWizPath === "international" && (
                  <div style={{ display: "grid", gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Unit / organization (optional)</label>
                    <input
                      value={memWizOrganization}
                      onChange={(e) => setMemWizOrganization(e.target.value)}
                      placeholder="Unit, agency, or NGO"
                      style={{
                        border: `1px solid ${t.inputBorder}`,
                        borderRadius: 8,
                        padding: "8px 12px",
                        fontSize: 14,
                        background: t.input,
                        color: t.text,
                      }}
                    />
                  </div>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input
                    value={memWizUrl}
                    onChange={(e) => setMemWizUrl(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void fetchMemorialMeta()}
                    placeholder={memWizPath === "us" ? "https://eod-wf.org/virtual-memorial/... (optional)" : "Source URL (optional)"}
                    style={{
                      flex: 1,
                      minWidth: 200,
                      border: `1px solid ${t.inputBorder}`,
                      borderRadius: 8,
                      padding: "8px 12px",
                      fontSize: 14,
                      background: t.input,
                      color: t.text,
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void fetchMemorialMeta()}
                    disabled={memWizFetching || !memWizUrl.trim()}
                    style={{
                      background: t.text,
                      color: t.surface,
                      border: "none",
                      borderRadius: 8,
                      padding: "8px 16px",
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: memWizFetching || !memWizUrl.trim() ? "not-allowed" : "pointer",
                      opacity: memWizFetching || !memWizUrl.trim() ? 0.5 : 1,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {memWizFetching ? "Getting info..." : "Get info"}
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 180px", gap: 8 }}>
                  <input
                    value={memWizName}
                    onChange={(e) => setMemWizName(e.target.value)}
                    placeholder="Full name *"
                    style={{
                      border: `1px solid ${t.inputBorder}`,
                      borderRadius: 8,
                      padding: "8px 12px",
                      fontSize: 14,
                      background: t.input,
                      color: t.text,
                    }}
                  />
                  <input
                    type="date"
                    value={memWizDate}
                    onChange={(e) => setMemWizDate(e.target.value)}
                    style={{
                      border: `1px solid ${t.inputBorder}`,
                      borderRadius: 8,
                      padding: "8px 12px",
                      fontSize: 14,
                      background: t.input,
                      color: t.text,
                    }}
                  />
                </div>
                <textarea
                  value={memWizBio}
                  onChange={(e) => setMemWizBio(e.target.value)}
                  placeholder={memWizPath === "international" ? "Bio / about * (required)" : "Bio / about (optional)"}
                  rows={4}
                  style={{
                    border: `1px solid ${t.inputBorder}`,
                    borderRadius: 8,
                    padding: "8px 12px",
                    fontSize: 14,
                    background: t.input,
                    color: t.text,
                    resize: "vertical",
                    minHeight: 80,
                  }}
                />
                {(memWizImage || memWizBio) && (
                  <div
                    style={{
                      display: "flex",
                      gap: 14,
                      padding: 14,
                      borderRadius: 10,
                      border: `2px solid ${memorialAddWizTheme.outlineColor}`,
                      background: isDark ? memorialAddWizTheme.darkBg : memorialAddWizTheme.lightBg,
                    }}
                  >
                    {memWizImage && (
                      <button
                        type="button"
                        onClick={() => memorialAddPhotoInputRef.current?.click()}
                        disabled={memWizPhotoUploading}
                        title="Change memorial photo"
                        style={{
                          width: 72,
                          height: 90,
                          border: `2px solid ${memorialAddWizTheme.outlineColor}`,
                          borderRadius: 8,
                          padding: 0,
                          overflow: "hidden",
                          flexShrink: 0,
                          background: "transparent",
                          cursor: memWizPhotoUploading ? "not-allowed" : "pointer",
                          opacity: memWizPhotoUploading ? 0.65 : 1,
                        }}
                      >
                        <img src={memWizImage} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                      </button>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: memorialAddWizTheme.color, fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                        {memorialAddWizTheme.label}
                      </div>
                      {memWizName && <div style={{ fontWeight: 800, fontSize: 15 }}>{memWizName}</div>}
                      {memWizBio && (
                        <div style={{ fontSize: 13, color: t.textMuted, marginTop: 6, lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical" as const, overflow: "hidden" }}>
                          {memWizBio}
                        </div>
                      )}
                    </div>
                  </div>
                )}
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <input
                    ref={memorialAddPhotoInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      void handleMemorialAddWizPhotoPick(e.target.files?.[0] ?? null);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => memorialAddPhotoInputRef.current?.click()}
                    disabled={memWizPhotoUploading}
                    style={{
                      border: `1px solid ${memorialAddWizTheme.outlineColor}`,
                      borderRadius: 8,
                      padding: "9px 16px",
                      fontWeight: 800,
                      fontSize: 14,
                      background: "transparent",
                      color: memorialAddWizTheme.color,
                      cursor: memWizPhotoUploading ? "not-allowed" : "pointer",
                      opacity: memWizPhotoUploading ? 0.6 : 1,
                    }}
                  >
                    {memWizPhotoUploading ? "Uploading..." : memWizImage ? "Change Photo" : "Add Photo"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveMemorial()}
                    disabled={
                      memWizSaving ||
                      memWizPhotoUploading ||
                      !memWizName.trim() ||
                      !memWizDate ||
                      (memWizPath === "international" &&
                        (!memWizCountry || !memWizBio.trim() || (memWizCategory === "military" && !memWizService.trim())))
                    }
                    style={{
                      background: memorialAddWizTheme.color,
                      color: "white",
                      border: "none",
                      borderRadius: 8,
                      padding: "9px 20px",
                      fontWeight: 800,
                      fontSize: 14,
                      cursor:
                        memWizSaving ||
                        memWizPhotoUploading ||
                        !memWizName.trim() ||
                        !memWizDate ||
                        (memWizPath === "international" &&
                          (!memWizCountry || !memWizBio.trim() || (memWizCategory === "military" && !memWizService.trim())))
                          ? "not-allowed"
                          : "pointer",
                      opacity:
                        memWizSaving ||
                        memWizPhotoUploading ||
                        !memWizName.trim() ||
                        !memWizDate ||
                        (memWizPath === "international" &&
                          (!memWizCountry || !memWizBio.trim() || (memWizCategory === "military" && !memWizService.trim())))
                          ? 0.5
                          : 1,
                    }}
                  >
                    {memWizSaving ? "Publishing..." : "Publish Memorial"}
                  </button>
                  <button
                    type="button"
                    onClick={() => resetMemorialWizard()}
                    style={{
                      border: `1px solid ${t.border}`,
                      borderRadius: 8,
                      padding: "9px 16px",
                      fontWeight: 700,
                      background: "transparent",
                      color: t.text,
                      cursor: "pointer",
                    }}
                  >
                    Clear form
                  </button>
                  {memWizMsg && (
                    <div style={{ fontSize: 14, fontWeight: 700, color: memWizMsg.type === "ok" ? "#16a34a" : "#ef4444" }}>
                      {memWizMsg.type === "ok" ? "✓ " : "✗ "}{memWizMsg.text}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Pending international memorials */}
            <div style={{ border: `1px solid ${t.border}`, borderRadius: 14, padding: 24, background: t.surface }}>
              <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 6 }}>
                Pending international memorials
                {pendingCounts.memorialsIntl > 0 ? (
                  <span style={{ marginLeft: 8, verticalAlign: "middle" }}>{tabNotifyBadge(pendingCounts.memorialsIntl)}</span>
                ) : null}
              </div>
              <div style={{ fontSize: 14, color: t.textMuted, marginBottom: 16 }}>
                Community submissions await approval before they appear on the anniversary calendar.
              </div>
              {pendingIntlMemorials.length === 0 ? (
                <div style={{ color: t.textFaint, fontSize: 14 }}>No pending international memorials.</div>
              ) : (
                <div style={{ display: "grid", gap: 12 }}>
                  {pendingIntlMemorials.map((mem) => {
                    const pal = memorialTheme(mem.category, mem.service, memorialThemeOpts(mem));
                    const busy = pendingMemorialActionId === mem.id;
                    return (
                      <div
                        key={mem.id}
                        style={{
                          border: `2px solid ${pal.outlineColor}`,
                          borderRadius: 12,
                          padding: 14,
                          background: isDark ? pal.darkBg : pal.lightBg,
                          display: "grid",
                          gap: 10,
                        }}
                      >
                        <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                          {mem.photo_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={mem.photo_url}
                              alt=""
                              style={{
                                width: 56,
                                height: 70,
                                objectFit: "cover",
                                borderRadius: 8,
                                border: `2px solid ${pal.outlineColor}`,
                                flexShrink: 0,
                              }}
                            />
                          ) : null}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ color: pal.color, fontSize: 11, fontWeight: 900, textTransform: "uppercase" }}>
                              {memorialAffiliationText(mem)}
                            </div>
                            <div style={{ fontWeight: 800, fontSize: 16 }}>{mem.name}</div>
                            <div style={{ fontSize: 13, color: t.textMuted, marginTop: 2 }}>
                              {mem.death_date
                                ? new Date(`${mem.death_date}T00:00:00`).toLocaleDateString("en-US", {
                                    year: "numeric",
                                    month: "long",
                                    day: "numeric",
                                  })
                                : "No date"}
                            </div>
                            {mem.bio ? (
                              <div style={{ fontSize: 13, color: t.textMuted, marginTop: 8, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                                {mem.bio}
                              </div>
                            ) : null}
                            {mem.source_url ? (
                              <div style={{ fontSize: 12, marginTop: 6 }}>
                                <a href={mem.source_url} target="_blank" rel="noopener noreferrer" style={{ color: pal.color }}>
                                  Source
                                </a>
                              </div>
                            ) : null}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void approveIntlMemorial(mem.id)}
                            style={{ ...actionBtn("#166534"), opacity: busy ? 0.7 : 1 }}
                          >
                            {busy ? "…" : "Approve"}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void rejectIntlMemorial(mem.id, mem.name)}
                            style={{ ...actionBtn("#ef4444"), opacity: busy ? 0.7 : 1 }}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Manage Memorials */}
            <div style={{ border: `1px solid ${t.border}`, borderRadius: 14, padding: 24, background: t.surface }}>
              <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 6 }}>Manage Memorials</div>
              <div style={{ fontSize: 14, color: t.textMuted, marginBottom: 16 }}>
                Edit or delete memorial entries (same data as the Events page). International rows show country + text affiliation.
              </div>

              {memorials.length > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                  <input
                    type="search"
                    value={memorialSearch}
                    onChange={(e) => setMemorialSearch(e.target.value)}
                    placeholder="Search by name or bio..."
                    style={{
                      flex: 1,
                      border: `1px solid ${t.inputBorder}`,
                      borderRadius: 10,
                      padding: "8px 12px",
                      fontSize: 14,
                      background: t.input,
                      color: t.text,
                      outline: "none",
                    }}
                  />
                  {memorialSearch.trim() && (
                    <span style={{ fontSize: 12, color: t.textMuted, whiteSpace: "nowrap" }}>
                      {filteredMemorials.length} / {memorials.length}
                    </span>
                  )}
                </div>
              )}

              {memorials.length === 0 && (
                <div style={{ color: t.textFaint, fontSize: 14 }}>No memorials yet.</div>
              )}
              {memorials.length > 0 && filteredMemorials.length === 0 && (
                <div style={{ color: t.textFaint, fontSize: 14 }}>No memorials match “{memorialSearch}”.</div>
              )}

              <div style={{ display: "grid", gap: 12, minWidth: 0, width: "100%" }}>
                {filteredMemorials.map((mem) => {
                  const listPal = memorialTheme(mem.category, mem.service, memorialThemeOpts(mem));
                  const accent = listPal.color;
                  const outlineAccent = listPal.outlineColor;
                  const cardBg = isDark ? listPal.darkBg : listPal.lightBg;
                  const kindLabel = mem.is_international
                    ? memorialAffiliationText(mem)
                    : memorialCategoryLabel(mem.category);
                  const editPal =
                    editingMemorial?.id === mem.id && editingMemorial
                      ? memorialTheme(
                          editingMemorial.category,
                          editingMemorial.service,
                          {
                            isInternational: editingMemorial.is_international,
                            country: editingMemorial.country || null,
                          },
                        )
                      : null;
                  return (
                  <div key={mem.id}>
                    {editingMemorial?.id === mem.id && editPal ? (
                      /* ── Inline edit form ── */
                      <div style={{ border: `2px solid ${editPal.outlineColor}`, borderRadius: 12, padding: 16, display: "grid", gap: 10, background: isDark ? editPal.darkBg : editPal.lightBg }}>
                        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 180px", gap: 8 }}>
                          <input
                            value={editingMemorial.name}
                            onChange={(e) => setEditingMemorial((p) => p && ({ ...p, name: e.target.value }))}
                            placeholder="Full name"
                            style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                          />
                          <input
                            type="date"
                            value={editingMemorial.death_date}
                            onChange={(e) => setEditingMemorial((p) => p && ({ ...p, death_date: e.target.value }))}
                            style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                          />
                        </div>
                        <div style={{ display: "grid", gap: 6, maxWidth: 360 }}>
                          <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Category</label>
                          <select
                            value={editingMemorial.category}
                            onChange={(e) =>
                              setEditingMemorial((p) =>
                                p
                                  ? {
                                      ...p,
                                      category: e.target.value as MemorialCategory,
                                      service: e.target.value === "military" ? p.service : "",
                                    }
                                  : p
                              )
                            }
                            style={{
                              border: `1px solid ${t.inputBorder}`,
                              borderRadius: 8,
                              padding: "8px 10px",
                              fontSize: 14,
                              background: t.input,
                              color: t.text,
                              fontWeight: 600,
                            }}
                          >
                            {(editingMemorial.is_international
                              ? INTERNATIONAL_MEMORIAL_CATEGORIES
                              : US_MEMORIAL_CATEGORIES
                            ).map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>
                        {editingMemorial.is_international && (
                          <>
                            <div style={{ display: "grid", gap: 6, maxWidth: 360 }}>
                              <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Country</label>
                              <select
                                value={editingMemorial.country}
                                onChange={(e) => setEditingMemorial((p) => (p ? { ...p, country: e.target.value } : p))}
                                style={{
                                  border: `1px solid ${t.inputBorder}`,
                                  borderRadius: 8,
                                  padding: "8px 10px",
                                  fontSize: 14,
                                  background: t.input,
                                  color: t.text,
                                  fontWeight: 600,
                                }}
                              >
                                <option value="">Select country</option>
                                {INTERNATIONAL_MEMORIAL_COUNTRIES.map((c) => (
                                  <option key={c.code} value={c.code}>{c.name}</option>
                                ))}
                              </select>
                            </div>
                            <div style={{ display: "grid", gap: 6 }}>
                              <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Unit / organization</label>
                              <input
                                value={editingMemorial.organization}
                                onChange={(e) => setEditingMemorial((p) => (p ? { ...p, organization: e.target.value } : p))}
                                placeholder="Unit, agency, or NGO"
                                style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                              />
                            </div>
                          </>
                        )}
                        {editingMemorial.category === "military" && !editingMemorial.is_international && (
                          <div style={{ display: "grid", gap: 6, maxWidth: 360 }}>
                            <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Service</label>
                            <select
                              value={editingMemorial.service}
                              onChange={(e) => setEditingMemorial((p) => (p ? { ...p, service: e.target.value } : p))}
                              style={{
                                border: `1px solid ${t.inputBorder}`,
                                borderRadius: 8,
                                padding: "8px 10px",
                                fontSize: 14,
                                background: t.input,
                                color: t.text,
                                fontWeight: 600,
                              }}
                            >
                              <option value="">Not specified</option>
                              {MEMORIAL_MILITARY_SERVICE_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        {editingMemorial.category === "military" && editingMemorial.is_international && (
                          <div style={{ display: "grid", gap: 6, maxWidth: 360 }}>
                            <label style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Service / branch</label>
                            <input
                              value={editingMemorial.service}
                              onChange={(e) => setEditingMemorial((p) => (p ? { ...p, service: e.target.value } : p))}
                              placeholder="Service or branch"
                              style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                            />
                          </div>
                        )}
                        <input
                          value={editingMemorial.photo_url}
                          onChange={(e) => setEditingMemorial((p) => p && ({ ...p, photo_url: e.target.value }))}
                          placeholder="Photo URL"
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        <input
                          ref={memorialPhotoInputRef}
                          type="file"
                          accept="image/*"
                          style={{ display: "none" }}
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            void handleMemorialPhotoPick(file);
                            e.currentTarget.value = "";
                          }}
                        />
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() => memorialPhotoInputRef.current?.click()}
                            disabled={memPhotoUploading}
                            style={{
                              background: editPal.color,
                              color: "white",
                              border: "none",
                              borderRadius: 8,
                              padding: "7px 12px",
                              fontWeight: 700,
                              fontSize: 13,
                              cursor: memPhotoUploading ? "not-allowed" : "pointer",
                              opacity: memPhotoUploading ? 0.6 : 1,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {memPhotoUploading ? "Uploading..." : editingMemorial.photo_url?.trim() ? "Change Photo" : "Add Photo"}
                          </button>
                          {editingMemorial.photo_url?.trim() && (
                            <button
                              type="button"
                              onClick={() => setEditingMemorial((p) => (p ? { ...p, photo_url: "" } : p))}
                              disabled={memPhotoUploading}
                              style={{
                                background: t.badgeBg,
                                color: t.text,
                                border: `1px solid ${t.border}`,
                                borderRadius: 8,
                                padding: "7px 12px",
                                fontWeight: 700,
                                fontSize: 13,
                                cursor: memPhotoUploading ? "not-allowed" : "pointer",
                                opacity: memPhotoUploading ? 0.6 : 1,
                                whiteSpace: "nowrap",
                              }}
                            >
                              Clear Photo
                            </button>
                          )}
                        </div>
                        <textarea
                          value={editingMemorial.bio}
                          onChange={(e) => setEditingMemorial((p) => p && ({ ...p, bio: e.target.value }))}
                          placeholder="Bio"
                          rows={4}
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text, resize: "vertical" }}
                        />
                        <input
                          value={editingMemorial.source_url}
                          onChange={(e) => setEditingMemorial((p) => p && ({ ...p, source_url: e.target.value }))}
                          placeholder="Source URL (optional)"
                          style={{ border: `1px solid ${t.inputBorder}`, borderRadius: 8, padding: "8px 12px", fontSize: 14, background: t.input, color: t.text }}
                        />
                        {editingMemorial.photo_url && (
                          <div style={{ position: "relative", width: 72, height: 90 }}>
                            <img src={editingMemorial.photo_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 8, border: `2px solid ${editPal.outlineColor}` }} />
                            <button
                              type="button"
                              onClick={() => memorialPhotoInputRef.current?.click()}
                              disabled={memPhotoUploading}
                              style={{
                                position: "absolute",
                                inset: 0,
                                border: "none",
                                borderRadius: 8,
                                background: "rgba(0,0,0,0.38)",
                                color: "white",
                                fontSize: 11,
                                fontWeight: 800,
                                cursor: memPhotoUploading ? "not-allowed" : "pointer",
                              }}
                              title="Change memorial photo"
                            >
                              {memPhotoUploading ? "Uploading..." : "Change Photo"}
                            </button>
                          </div>
                        )}
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            onClick={updateMemorial}
                            disabled={memEditSaving || !editingMemorial.name.trim() || !editingMemorial.death_date}
                            style={{ background: editPal.color, color: "white", border: "none", borderRadius: 8, padding: "8px 18px", fontWeight: 800, fontSize: 14, cursor: "pointer", opacity: memEditSaving ? 0.6 : 1 }}
                          >
                            {memEditSaving ? "Saving..." : "Save Changes"}
                          </button>
                          <button
                            onClick={() => setEditingMemorial(null)}
                            style={{ background: t.badgeBg, color: t.text, border: "none", borderRadius: 8, padding: "8px 18px", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
                          >
                            Cancel
                          </button>
                        </div>
                        <MemorialScrapbookPreview
                          memorialId={mem.id}
                          t={t}
                          accentColor={editPal.color}
                          variant="full"
                          isMobile={isMobile}
                          panelBackground={isDark ? editPal.darkCommentBg : editPal.lightCommentBg}
                          scrapbookActorUserId={adminActorUserId}
                          scrapbookActorIsAdmin
                        />
                      </div>
                    ) : isMobile ? (
                      /* ── Mobile: same card pattern as events page day-detail memorials ── */
                      <div
                        style={{
                          border: `2px solid ${outlineAccent}`,
                          borderRadius: 14,
                          padding: 20,
                          background: cardBg,
                          display: "flex",
                          flexDirection: "column",
                          gap: 14,
                          boxSizing: "border-box",
                          width: "100%",
                          maxWidth: "100%",
                        }}
                      >
                        <div style={{ display: "flex", gap: 16, alignItems: "flex-start", minWidth: 0 }}>
                          {mem.photo_url ? (
                            <div
                              style={{
                                width: 72,
                                height: 72,
                                borderRadius: "50%",
                                overflow: "hidden",
                                flexShrink: 0,
                                border: `3px solid ${outlineAccent}`,
                              }}
                            >
                              <img src={mem.photo_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                            </div>
                          ) : (
                            <div
                              style={{
                                width: 72,
                                height: 72,
                                borderRadius: "50%",
                                background: t.badgeBg,
                                flexShrink: 0,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: 28,
                                border: `3px solid ${outlineAccent}`,
                              }}
                            >
                              {mem.category === "leo_fed" ? "🛡️" : "🪖"}
                            </div>
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ color: accent, fontSize: 10, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                              {kindLabel}
                              {mem.verification_status && mem.verification_status !== "approved"
                                ? ` · ${mem.verification_status}`
                                : ""}
                            </div>
                            <div style={{ fontWeight: 800, fontSize: 16, lineHeight: 1.25 }}>{mem.name}</div>
                            <div style={{ fontSize: 13, color: t.textMuted, marginTop: 4 }}>
                              {mem.death_date
                                ? new Date(mem.death_date + "T00:00:00").toLocaleDateString("en-US", {
                                    year: "numeric",
                                    month: "long",
                                    day: "numeric",
                                  })
                                : "No date"}
                            </div>
                            {memorialBioPreview(mem, "mobile")}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingMemorial({
                                id: mem.id,
                                name: mem.name,
                                death_date: mem.death_date,
                                photo_url: mem.photo_url ?? "",
                                bio: mem.bio ?? "",
                                source_url: mem.source_url ?? "",
                                category: normalizeMemorialCategory(mem.category),
                                service: mem.service ?? "",
                                is_international: !!mem.is_international,
                                country: mem.country ?? "",
                                organization: mem.organization ?? "",
                              })
                            }
                            style={{ background: "#1e3a5f", color: "white", border: "none", borderRadius: 8, padding: "8px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMemorial(mem.id, mem.name)}
                            style={{ background: "#ef4444", color: "white", border: "none", borderRadius: 8, padding: "8px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                          >
                            Delete
                          </button>
                        </div>
                        <MemorialScrapbookPreview
                          memorialId={mem.id}
                          t={t}
                          accentColor={accent}
                          variant="full"
                          isMobile={isMobile}
                          panelBackground={isDark ? listPal.darkCommentBg : listPal.lightCommentBg}
                          scrapbookActorUserId={adminActorUserId}
                          scrapbookActorIsAdmin
                        />
                      </div>
                    ) : (
                      /* ── Desktop: row view + scrapbook (same actions as memorial modal on Events page) ── */
                      <div
                        style={{
                          borderRadius: 10,
                          border: `2px solid ${outlineAccent}`,
                          background: cardBg,
                          overflow: "hidden",
                          width: "100%",
                          boxSizing: "border-box",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            gap: 12,
                            alignItems: "flex-start",
                            flexWrap: "wrap",
                            minWidth: 0,
                            width: "100%",
                            boxSizing: "border-box",
                            padding: "10px 12px",
                          }}
                        >
                          {mem.photo_url
                            ? <img src={mem.photo_url} alt="" style={{ width: 44, height: 56, objectFit: "cover", borderRadius: 6, flexShrink: 0, border: `2px solid ${outlineAccent}` }} />
                            : <div style={{ width: 44, height: 56, borderRadius: 6, background: t.badgeBg, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>{mem.category === "leo_fed" ? "🛡️" : "🪖"}</div>
                          }
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ color: accent, fontSize: 10, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 2 }}>
                              {kindLabel}
                              {mem.verification_status && mem.verification_status !== "approved"
                                ? ` · ${mem.verification_status}`
                                : ""}
                            </div>
                            <div style={{ fontWeight: 800, fontSize: 14, wordBreak: "break-word" }}>{mem.name}</div>
                            <div style={{ fontSize: 12, color: t.textMuted, marginTop: 2 }}>
                              {mem.death_date ? new Date(mem.death_date + "T00:00:00").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "No date"}
                            </div>
                            {memorialBioPreview(mem, "desktop")}
                          </div>
                          <div style={{ display: "flex", gap: 6, flexShrink: 0, alignSelf: "center", marginLeft: "auto", flexWrap: "wrap", justifyContent: "flex-end", maxWidth: "100%" }}>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingMemorial({
                                  id: mem.id,
                                  name: mem.name,
                                  death_date: mem.death_date,
                                  photo_url: mem.photo_url ?? "",
                                  bio: mem.bio ?? "",
                                  source_url: mem.source_url ?? "",
                                  category: normalizeMemorialCategory(mem.category),
                                  service: mem.service ?? "",
                                  is_international: !!mem.is_international,
                                  country: mem.country ?? "",
                                  organization: mem.organization ?? "",
                                })
                              }
                              style={{ background: "#1e3a5f", color: "white", border: "none", borderRadius: 8, padding: "6px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteMemorial(mem.id, mem.name)}
                              style={{ background: "#ef4444", color: "white", border: "none", borderRadius: 8, padding: "6px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                        <div style={{ padding: "0 12px 12px", boxSizing: "border-box" }}>
                          <MemorialScrapbookPreview
                            memorialId={mem.id}
                            t={t}
                            accentColor={accent}
                            variant="full"
                            isMobile={isMobile}
                            panelBackground={isDark ? listPal.darkCommentBg : listPal.lightCommentBg}
                            scrapbookActorUserId={adminActorUserId}
                            scrapbookActorIsAdmin
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>
            </>
            )}
            {eventsAdminScrapbookReviewOpen && (
              <AdminScrapbookReview t={t} showToast={showToast} onQueueChanged={() => void loadPendingCounts()} />
            )}

          </div>
        )}

        {/* ── FAILED AUTH TAB ── */}
        {activeTab === "failed_auth" && (
          <div style={{ marginTop: 20 }}>
            <Suspense
              fallback={
                <div style={{ padding: 24, color: t.textMuted, fontSize: 14, textAlign: "center" }}>
                  Loading Failed Auth reports…
                </div>
              }
            >
              <FailedAuthPanel />
            </Suspense>
          </div>
        )}

      </div>
    </div>

    <EmployerPostJobModal
      open={adminPostJobOpen}
      onClose={() => setAdminPostJobOpen(false)}
      onSuccess={() => {
        showToast("Job is live on the board and in the feed.");
        void loadJobs();
        void loadPendingCounts();
      }}
    />
    </NativeDesktopOnlyGate>
  );
}
