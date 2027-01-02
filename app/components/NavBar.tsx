"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/lib/supabaseClient";
import { useAuth } from "../lib/auth/AuthProvider";
import OptimizedAvatarImg from "./OptimizedAvatarImg";
import { useTheme } from "../lib/ThemeContext";
import { fetchAdminPendingBreakdown, sumAdminPending } from "../lib/adminPendingCounts";
import { getNotificationsV2Enabled } from "../lib/notificationFlags";
import { searchRabbitholeThreads } from "../rabbithole/lib/dataClient";
import AtlwHotlineModal from "./AtlwHotlineModal";
import { HubSupportButton, WebSupportOnly } from "./support/HubSupportProvider";
import { canAccessAtlwHotline } from "../lib/membershipCountries";
import NotificationCenter from "./NotificationCenter";
import { useMemorialNavModal } from "./memorial/MemorialNavModalProvider";
import { fetchViewerProfileCached } from "../lib/queries/viewerProfile";
import { canClickArcadeNav } from "../lib/arcadeAccess";
import { PRODUCT_FEATURE_FLAGS } from "../lib/productFeatureFlags";
import { canAccessCollapsingCircuit } from "../lib/circuit";
import { requestCircuitCompose } from "../lib/circuitComposeBus";
import { jobListingCutoffIso } from "../lib/jobRetention";
import { clearAppAuthState } from "../lib/auth/sessionState";
import { isNativeApp } from "../lib/native/isNativeApp";
import { canShowAdminNavigation, isOwnerAdmin } from "../lib/ownerAdminAccess";
import { setNativeAppBadgeCount } from "../lib/native/appIconBadge";
import {
  setMobileNavSpacerPx,
} from "../lib/mobileNavOffset";
import {
  businessListingSearchBadge,
  loadBusinessListingProfileLinks,
  loadBusinessOrgPageTypesById,
  resolveBusinessListingLinkTarget,
} from "../lib/businessListingLinks";
import AccountSwitcherMenu from "./AccountSwitcherMenu";
import type { User } from "@supabase/supabase-js";
import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  ClipboardList,
  Gamepad2,
  Home,
  MessageSquare,
  Phone,
  Rabbit,
  Shield,
  ShoppingBag,
  Target,
  User as UserIcon,
  Users,
  UsersRound,
} from "lucide-react";

function HubNavIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <Icon
      size={18}
      strokeWidth={2}
      aria-hidden
      style={{ flexShrink: 0, opacity: 0.92 }}
    />
  );
}

type Notification = {
  id: string;
  message: string;
  is_read: boolean;
  read_at?: string | null;
  archived_at?: string | null;
  created_at: string;
  actor_name: string;
  post_owner_id: string | null;
  link?: string | null;
  group_key?: string | null;
  type?: string | null;
  actor_id?: string | null;
  post_id?: string | null;
  unit_id?: string | null;
  unit_post_id?: string | null;
  metadata?: Record<string, unknown> | null;
};

type SearchResult = {
  type: "user" | "business" | "job" | "memorial" | "unit" | "rabbithole" | "directory";
  id: string;
  title: string;
  subtitle: string;
  href: string;
  external: boolean;
  /** Overrides the default Biz badge for linked business/org profiles. */
  badgeLabel?: string;
};

export default function NavBar() {
  const queryClient = useQueryClient();
  const { openMemorialById } = useMemorialNavModal();
  const { user, accessToken, isLoading: authLoading } = useAuth();
  const currentUserId = user?.id ?? null;
  const authLoaded = !authLoading;
  const showCircuitNavPlus = Boolean(
    currentUserId && canAccessCollapsingCircuit(user?.email ?? null),
  );
  const [userInitial, setUserInitial] = useState<string>("?");
  const [avatarPhotoUrl, setAvatarPhotoUrl] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showHub, setShowHub] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showAtlwHotline, setShowAtlwHotline] = useState(false);
  const hubBtnRef = useRef<HTMLButtonElement>(null);
  const hubPanelRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isAdmin, setIsAdmin] = useState(false);
  const [isFounder, setIsFounder] = useState(false);
  const [isEmployer, setIsEmployer] = useState(false);
  const [membershipCountry, setMembershipCountry] = useState<string | null>(null);
  const [adminPendingTotal, setAdminPendingTotal] = useState(0);
  const [groupPendingTotal, setGroupPendingTotal] = useState(0);

  /** Mobile: reserve vertical space so fixed nav does not cover page content (height tracks hub/search). */
  const navRootRef = useRef<HTMLDivElement>(null);
  // Always start at 0 so SSR HTML matches the first client render; useLayoutEffect measures after mount.
  const [mobileNavSpacerPx, setMobileNavSpacerPxState] = useState(0);

  /** Mobile breakpoint — fixed nav + layout. */
  const [isNarrowViewport, setIsNarrowViewport] = useState(false);

  /** Employer tools remain on the web; native Admin has an owner-only exception. */
  const hideDesktopOnlyHubLinks = isNativeApp();

  const [showNotifPanel, setShowNotifPanel] = useState(false);

  /** In-app notifications (not DMs — those stay on Sidebars). */
  const notificationsV2Enabled = getNotificationsV2Enabled(isFounder);
  const unreadNotifCount = notificationsV2Enabled
    ? notifications.filter((n) => !n.read_at && !n.archived_at).length
    : notifications.length;

  useEffect(() => {
    void setNativeAppBadgeCount(unreadNotifCount);
  }, [unreadNotifCount]);

  const showAtlwHotlineNav = canAccessAtlwHotline(membershipCountry);

  const NOTIFICATION_SELECT =
    "id, message, is_read, read_at, archived_at, created_at, actor_name, post_owner_id, link, group_key, type, actor_id, post_id, unit_id, unit_post_id, metadata";

  async function loadNotifications(uid: string) {
    const baseQuery = supabase
      .from("notifications")
      .select(NOTIFICATION_SELECT)
      .order("created_at", { ascending: false });
    const { data, error } = notificationsV2Enabled
      ? await baseQuery.eq("recipient_user_id", uid).is("archived_at", null).limit(100)
      : await baseQuery.eq("user_id", uid).limit(50);
    if (error) {
      const { data: fallback } = await supabase
        .from("notifications")
        .select("id, message, is_read, read_at, archived_at, created_at, actor_name, post_owner_id, link, group_key")
        .eq("user_id", uid)
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .limit(100);
      setNotifications((fallback ?? []) as Notification[]);
      return;
    }
    setNotifications((data ?? []) as Notification[]);
  }

  async function dismissNotification(id: string, groupKey?: string | null) {
    const stackKey = groupKey?.trim() || null;

    if (!notificationsV2Enabled) {
      if (stackKey && currentUserId) {
        await supabase
          .from("notifications")
          .delete()
          .eq("user_id", currentUserId)
          .eq("group_key", stackKey);
        setNotifications((prev) => prev.filter((n) => n.group_key !== stackKey));
      } else {
        await supabase.from("notifications").delete().eq("id", id);
        setNotifications((prev) => prev.filter((n) => n.id !== id));
      }
      return;
    }

    if (!currentUserId) return;
    const now = new Date().toISOString();
    const patch = { archived_at: now, is_read: true, read_at: now };

    if (stackKey) {
      // Clear the whole stack so "+N more" siblings don't resurface as the next lead.
      const { error } = await supabase
        .from("notifications")
        .update(patch)
        .eq("recipient_user_id", currentUserId)
        .eq("group_key", stackKey)
        .is("archived_at", null);
      if (error) {
        console.error("Dismiss notification stack failed:", error);
        return;
      }
      setNotifications((prev) =>
        prev.map((n) =>
          n.group_key === stackKey ? { ...n, ...patch } : n,
        ),
      );
      return;
    }

    const { error } = await supabase
      .from("notifications")
      .update(patch)
      .eq("id", id)
      .eq("recipient_user_id", currentUserId);
    if (error) {
      console.error("Dismiss notification failed:", error);
      return;
    }
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    );
  }

  async function openNotification(id: string, href: string, groupKey?: string | null) {
    const stackKey =
      groupKey?.trim() ||
      notifications.find((n) => n.id === id)?.group_key?.trim() ||
      null;

    if (!notificationsV2Enabled) {
      if (stackKey && currentUserId) {
        await supabase
          .from("notifications")
          .delete()
          .eq("user_id", currentUserId)
          .eq("group_key", stackKey);
        setNotifications((prev) => prev.filter((n) => n.group_key !== stackKey));
      } else {
        await supabase.from("notifications").delete().eq("id", id);
        setNotifications((prev) => prev.filter((n) => n.id !== id));
      }
      setShowNotifPanel(false);
      window.location.href = href;
      return;
    }

    if (!currentUserId) {
      setShowNotifPanel(false);
      window.location.href = href;
      return;
    }

    // Interact → archive → gone (same as dismiss; clear whole stack when grouped).
    const now = new Date().toISOString();
    const patch = { archived_at: now, is_read: true, read_at: now };

    if (stackKey) {
      const { error } = await supabase
        .from("notifications")
        .update(patch)
        .eq("recipient_user_id", currentUserId)
        .eq("group_key", stackKey)
        .is("archived_at", null);
      if (error) {
        console.error("Open-clear notification stack failed:", error);
      } else {
        setNotifications((prev) =>
          prev.map((n) => (n.group_key === stackKey ? { ...n, ...patch } : n)),
        );
      }
    } else {
      const { error } = await supabase
        .from("notifications")
        .update(patch)
        .eq("id", id)
        .eq("recipient_user_id", currentUserId);
      if (error) {
        console.error("Open-clear notification failed:", error);
      } else {
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, ...patch } : n)),
        );
      }
    }

    setShowNotifPanel(false);
    window.location.href = href;
  }

  async function markAllNotificationsRead() {
    if (!notificationsV2Enabled) return;
    if (!currentUserId) return;
    const now = new Date().toISOString();
    await supabase
      .from("notifications")
      .update({ is_read: true, read_at: now })
      .eq("recipient_user_id", currentUserId)
      .is("read_at", null)
      .is("archived_at", null);
    setNotifications((prev) => prev.map((n) => (n.archived_at || n.read_at ? n : { ...n, is_read: true, read_at: now })));
  }

  async function clearAllNotifications() {
    if (!currentUserId) return;
    const now = new Date().toISOString();

    if (!notificationsV2Enabled) {
      const { error } = await supabase.from("notifications").delete().eq("user_id", currentUserId);
      if (error) {
        console.error("Clear all notifications failed:", error);
        return;
      }
      setNotifications([]);
      return;
    }

    const patch = { archived_at: now, is_read: true, read_at: now };
    const { error } = await supabase
      .from("notifications")
      .update(patch)
      .eq("recipient_user_id", currentUserId)
      .is("archived_at", null);
    if (error) {
      console.error("Clear all notifications failed:", error);
      return;
    }
    setNotifications((prev) => prev.map((n) => (n.archived_at ? n : { ...n, ...patch })));
  }

  useEffect(() => {
    let mounted = true;

    async function refreshAdminPendingBadge() {
      try {
        const b = await fetchAdminPendingBreakdown(supabase);
        if (mounted) setAdminPendingTotal(sumAdminPending(b));
      } catch {
        if (mounted) setAdminPendingTotal(0);
      }
    }

    function resetNavProfileState() {
      setUserInitial("?");
      setAvatarPhotoUrl(null);
      setIsAdmin(false);
      setIsFounder(false);
      setIsEmployer(false);
      setMembershipCountry(null);
      setAdminPendingTotal(0);
      setGroupPendingTotal(0);
    }

    async function loadFounderStatus(accessToken: string) {
      try {
        const res = await fetch("/api/me/is-founder", {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!mounted) return;
        if (!res.ok) {
          setIsFounder(false);
          return;
        }
        const data = (await res.json()) as { isFounder?: boolean };
        setIsFounder(data.isFounder === true);
      } catch {
        if (mounted) setIsFounder(false);
      }
    }

    async function loadNavProfile(user: User) {
      const row = await fetchViewerProfileCached(queryClient, supabase, user);
      if (!mounted) return;
      setUserInitial((row?.first_name?.[0] || row?.display_name?.[0] || "?").toUpperCase());
      setAvatarPhotoUrl(row?.photo_url?.trim() ? row.photo_url : null);
      setIsEmployer(row?.account_type === "employer");
      setMembershipCountry(typeof row?.country === "string" ? row.country : null);
      if (row?.is_admin) {
        setIsAdmin(true);
        await refreshAdminPendingBadge();
      } else {
        setIsAdmin(false);
        setAdminPendingTotal(0);
      }
    }

    async function loadUser() {
      if (!mounted) return;
      resetNavProfileState();

      const uid = user?.id ?? null;
      if (uid && user) {
        await loadNavProfile(user);
        await loadNotifications(uid);
        if (accessToken) {
          void loadFounderStatus(accessToken);
        }
        if (accessToken) {
          fetch("/api/units/pending-summary", {
            headers: { Authorization: `Bearer ${accessToken}` },
          })
            .then((r) => r.ok ? r.json() : { groups: [] })
            .then((j: { groups: { pending_count: number }[] }) => {
              if (!mounted) return;
              const total = (j.groups ?? []).reduce((sum: number, g: { pending_count: number }) => sum + g.pending_count, 0);
              setGroupPendingTotal(total);
            })
            .catch(() => { /* non-fatal */ });
        }
      } else {
        setUserInitial("?");
      }
    }

    if (!authLoading) {
      void loadUser();
    }

    return () => {
      mounted = false;
    };
  }, [accessToken, authLoading, queryClient, user]);

  useEffect(() => {
    if (!currentUserId || !isAdmin) return;
    async function tick() {
      try {
        const b = await fetchAdminPendingBreakdown(supabase);
        setAdminPendingTotal(sumAdminPending(b));
      } catch {
        setAdminPendingTotal(0);
      }
    }
    const id = window.setInterval(() => void tick(), 120_000);
    const onVis = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [currentUserId, isAdmin]);

  // Realtime: in-app notifications
  useEffect(() => {
    if (!currentUserId) return;
    const channel = supabase
      .channel(`nav-live-${currentUserId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "notifications",
        filter: notificationsV2Enabled
          ? `recipient_user_id=eq.${currentUserId}`
          : `user_id=eq.${currentUserId}`,
      }, () => loadNotifications(currentUserId))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [currentUserId, notificationsV2Enabled]);

  async function performSearch(query: string) {
    const q = query.trim();
    if (q.length < 2) { setSearchResults([]); setShowSearchDropdown(false); return; }
    setSearching(true);
    setShowSearchDropdown(true);
    try {
      const [profilesRes, businessesRes, jobsRes, memorialsRes, unitsRes, directoryRes] = await Promise.all([
        supabase.from("profiles").select("user_id, first_name, last_name, display_name, role")
          .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,display_name.ilike.%${q}%,role.ilike.%${q}%`).limit(5),
        supabase.from("business_listings").select("id, business_name, og_title, og_site_name, website_url, custom_blurb, claimed_business_org_page_id, listing_type")
          .eq("is_approved", true)
          .or(`business_name.ilike.%${q}%,og_title.ilike.%${q}%,og_site_name.ilike.%${q}%,custom_blurb.ilike.%${q}%`).limit(5),
        supabase.from("jobs").select("id, title, company_name, location, apply_url")
          .eq("is_approved", true)
          .neq("is_rejected", true)
          .gte("created_at", jobListingCutoffIso())
          .or(`title.ilike.%${q}%,company_name.ilike.%${q}%,location.ilike.%${q}%`).limit(5),
        supabase
          .from("memorials")
          .select("id, name, death_date, category")
          .eq("verification_status", "approved")
          .ilike("name", `%${q}%`)
          .limit(5),
        supabase.from("units").select("id, name, slug, type, description, visibility").eq("visibility", "public").ilike("name", `%${q}%`).limit(5),
        supabase.from("unit_directory").select("id, name, org_type, state, unit_slug, base_city")
          .or(`name.ilike.%${q}%,org_type.ilike.%${q}%,state.ilike.%${q}%,base_city.ilike.%${q}%`).limit(5),
      ]);
      const rabbitholeMatches = await searchRabbitholeThreads(supabase, q, 5);

      const businessRows = (businessesRes.data ?? []) as {
        id: string;
        business_name: string | null;
        og_title: string | null;
        og_site_name: string | null;
        website_url: string;
        custom_blurb: string | null;
        claimed_business_org_page_id: string | null;
        listing_type: "business" | "organization" | "resource" | null;
      }[];

      const linkedProfileByPageId = await loadBusinessListingProfileLinks(supabase, businessRows);
      const linkedPageIds = [
        ...new Set(
          businessRows
            .map((row) => row.claimed_business_org_page_id)
            .filter((id): id is string => typeof id === "string" && id.length > 0),
        ),
      ];
      const pageTypeByPageId = await loadBusinessOrgPageTypesById(supabase, linkedPageIds);
      const linkedProfileUserIds = new Set(Object.values(linkedProfileByPageId));

      const results: SearchResult[] = [];

      ((profilesRes.data ?? []) as { user_id: string; first_name: string | null; last_name: string | null; display_name: string | null; role: string | null }[]).forEach((p) => {
        if (linkedProfileUserIds.has(p.user_id)) return;
        const name = p.display_name || `${p.first_name || ""} ${p.last_name || ""}`.trim() || "User";
        results.push({ type: "user", id: p.user_id, title: name, subtitle: p.role || "EOD Professional", href: `/profile/${p.user_id}`, external: false });
      });

      businessRows.forEach((b) => {
        const name = b.business_name || b.og_title || b.og_site_name || "Business";
        const link = resolveBusinessListingLinkTarget(b, linkedProfileByPageId);
        const isLinkedProfile = !link.external;
        results.push({
          type: "business",
          id: b.id,
          title: name,
          subtitle: isLinkedProfile
            ? b.custom_blurb?.trim() || "Business profile on EOD Hub"
            : b.custom_blurb || b.website_url,
          href: link.href,
          external: link.external,
          badgeLabel: isLinkedProfile ? businessListingSearchBadge(b, pageTypeByPageId) : undefined,
        });
      });

      ((jobsRes.data ?? []) as { id: string; title: string | null; company_name: string | null; location: string | null; apply_url: string | null }[]).forEach((j) => {
        results.push({ type: "job", id: j.id, title: j.title || "Job Listing", subtitle: [j.company_name, j.location].filter(Boolean).join(" · "), href: j.apply_url || "/", external: !!j.apply_url });
      });

      ((memorialsRes.data ?? []) as { id: string; name: string; death_date: string; category?: "military" | "leo_fed" | null }[]).forEach((m) => {
        const dateLabel = m.death_date
          ? new Date(`${m.death_date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
          : "";
        const kind = m.category === "leo_fed" ? "End of Watch" : "We Remember";
        results.push({
          type: "memorial",
          id: m.id,
          title: m.name,
          subtitle: [kind, dateLabel ? `d. ${dateLabel}` : null].filter(Boolean).join(" · "),
          href: `/events?memorial=${encodeURIComponent(m.id)}`,
          external: false,
        });
      });

      ((unitsRes.data ?? []) as { id: string; name: string; slug: string; type: string; description: string | null }[]).forEach((u) => {
        results.push({ type: "unit", id: u.id, title: u.name, subtitle: u.description || u.type.replace(/_/g, " "), href: `/units/${u.slug}`, external: false });
      });

      rabbitholeMatches.forEach((thread) => {
        const path = [thread.topicName, thread.subtopic ?? "", thread.tags[0] ?? ""].filter(Boolean).join(" / ");
        results.push({
          type: "rabbithole",
          id: thread.id,
          title: thread.title,
          subtitle: path || "Rabbithole Thread",
          href: `/rabbithole/thread/${thread.id}`,
          external: false,
        });
      });

      ((directoryRes.data ?? []) as { id: string; name: string; org_type: string; state: string | null; unit_slug: string | null; base_city: string | null }[]).forEach((row) => {
        const subtitle = [row.org_type, row.state, row.base_city].filter(Boolean).join(" · ") || "Directory";
        results.push({
          type: "directory",
          id: row.id,
          title: row.name,
          subtitle,
          href: row.unit_slug ? `/units/${row.unit_slug}` : "/directory",
          external: false,
        });
      });

      setSearchResults(results);
    } finally { setSearching(false); }
  }

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (!value.trim()) { setSearchResults([]); setShowSearchDropdown(false); return; }
    searchDebounceRef.current = setTimeout(() => performSearch(value), 350);
  }

  function handleSearchResultClick(result: SearchResult) {
    setShowSearchDropdown(false);
    setSearchQuery("");
    setSearchResults([]);
    if (result.external) {
      window.open(result.href, "_blank", "noreferrer");
      return;
    }
    if (result.type === "memorial") {
      openMemorialById(result.id);
      return;
    }
    window.location.href = result.href;
  }

  // Close search dropdown on outside click
  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 900px)");
    function sync() {
      setIsNarrowViewport(mq.matches);
    }
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!showHub || typeof document === "undefined") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [showHub]);

  useEffect(() => {
    if (!showHub && !showAccountMenu) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setShowHub(false);
        setShowAccountMenu(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showHub, showAccountMenu]);

  useEffect(() => {
    if (!showAccountMenu) return;
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (accountMenuRef.current?.contains(target)) return;
      setShowAccountMenu(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [showAccountMenu]);

  async function handleLogout() {
    clearAppAuthState();
    const { error } = await supabase.auth.signOut();
    if (error) { console.error("Logout error:", error); return; }
    setIsAdmin(false);
    setAdminPendingTotal(0);
    window.location.href = "/login";
  }

  const { t } = useTheme();

  useLayoutEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 900px)");

    function measure() {
      const el = navRootRef.current;
      if (!mq.matches || !el) {
        setMobileNavSpacerPxState(0);
        setMobileNavSpacerPx(0);
        return;
      }
      const mb = parseFloat(getComputedStyle(el).marginBottom) || 0;
      const measured = Math.ceil(el.offsetHeight + mb);
      const buffered = measured + (isNativeApp() ? 8 : 4);
      setMobileNavSpacerPxState(buffered);
      setMobileNavSpacerPx(buffered);
    }

    function scheduleRemeasure() {
      measure();
      requestAnimationFrame(() => {
        measure();
        requestAnimationFrame(measure);
      });
    }

    const ro = new ResizeObserver(() => scheduleRemeasure());
    const el = navRootRef.current;
    if (el) ro.observe(el);
    scheduleRemeasure();
    mq.addEventListener("change", scheduleRemeasure);
    window.addEventListener("resize", scheduleRemeasure);
    window.visualViewport?.addEventListener("resize", scheduleRemeasure);
    const late1 = window.setTimeout(scheduleRemeasure, 150);
    const late2 = window.setTimeout(scheduleRemeasure, 500);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", scheduleRemeasure);
      window.removeEventListener("resize", scheduleRemeasure);
      window.visualViewport?.removeEventListener("resize", scheduleRemeasure);
      window.clearTimeout(late1);
      window.clearTimeout(late2);
    };
  }, [showSearchDropdown, authLoaded, currentUserId]);

  /** Matches `.nav-search-inner` height (38px border-box) on desktop */
  const navButton: React.CSSProperties = {
    padding: "0 12px",
    height: 38,
    minHeight: 38,
    boxSizing: "border-box",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: t.radiusSm,
    border: `1px solid ${t.navBorder}`,
    textDecoration: "none",
    fontWeight: 700,
    background: t.navBg,
    color: t.text,
    lineHeight: 1.2,
  };
  const rightToolbarButton: React.CSSProperties = {
    ...navButton,
    borderRadius: t.radiusSm,
    padding: "0 12px",
    fontWeight: 800,
  };

  const badge = (count: number) => (
    <span style={{ background: "#fbbf24", color: "black", borderRadius: 20, minWidth: 18, height: 18, fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 5px", lineHeight: 1 }}>
      {count > 9 ? "9+" : count}
    </span>
  );

  return (
    <>
      {/* Mobile: in-flow height matches fixed nav so page content is not covered */}
      <div
        className="nav-mobile-spacer"
        aria-hidden
        style={{
          height: mobileNavSpacerPx,
          flexShrink: 0,
          pointerEvents: "none",
          overflow: "hidden",
        }}
      />
      <div
        ref={navRootRef}
        className="nav-root"
      >
      {/* Desktop: centered cluster — avatar | [ row: bell+hub+account; row: search ]; mobile: flattened via display:contents */}
      <div className="nav-desktop-cluster">
        <div className="nav-primary-avatar" ref={accountMenuRef} style={{ position: "relative", flexShrink: 0 }}>
          {(() => {
            const navAvatarCircleStyle = {
              width: 81,
              height: 81,
              borderRadius: "50%",
              background: t.text,
              color: t.navBg,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 700,
              fontSize: 33,
              border: "none",
              padding: 0,
              overflow: "hidden",
              textDecoration: "none",
            } as const;
            const inner = avatarPhotoUrl ? (
              <OptimizedAvatarImg
                photoUrl={avatarPhotoUrl}
                displayName={userInitial}
                sizePx={81}
                loading="eager"
              />
            ) : (
              userInitial
            );
            if (!currentUserId) {
              return (
                <Link
                  href="/login"
                  className="nav-avatar"
                  aria-label="Sign in"
                  title="Sign in"
                  onClick={() => { setShowHub(false); setShowAccountMenu(false); }}
                  style={{ ...navAvatarCircleStyle, cursor: "pointer" }}
                >
                  {inner}
                </Link>
              );
            }
            return (
              <>
                <button
                  type="button"
                  className="nav-avatar"
                  aria-label="Account menu"
                  title="Switch account or view profile"
                  aria-expanded={showAccountMenu}
                  aria-haspopup="menu"
                  onClick={() => {
                    setShowHub(false);
                    setShowSearchDropdown(false);
                    setShowNotifPanel(false);
                    if (!authLoaded) return;
                    setShowAccountMenu((v) => !v);
                  }}
                  style={{ ...navAvatarCircleStyle, cursor: "pointer" }}
                >
                  {inner}
                </button>
                <AccountSwitcherMenu
                  variant="menu"
                  open={showAccountMenu}
                  onClose={() => setShowAccountMenu(false)}
                />
              </>
            );
          })()}
        </div>

        <div className="nav-stack-main">
          <div className="nav-toolbar-search-wrap">
            <div className="nav-desktop-toolbar-row">
            {currentUserId && (
              <button
                type="button"
                className="nav-btn nav-notifications-btn nav-primary-bell"
                aria-label="Notifications"
                title="Notifications"
                onClick={() => { setShowNotifPanel((v) => !v); setShowHub(false); setShowSearchDropdown(false); setShowAccountMenu(false); }}
                style={{ ...navButton, display: "flex", alignItems: "center", gap: 6, cursor: "pointer", background: "transparent", border: "none", boxShadow: "none" }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {unreadNotifCount > 0 && badge(unreadNotifCount)}
              </button>
            )}

            {showCircuitNavPlus ? (
              <button
                type="button"
                className="nav-circuit-plus"
                aria-label="Collapsing Circuit — post a 24h tile"
                title="Collapsing Circuit · 24h tile"
                onClick={() => {
                  setShowHub(false);
                  setShowSearchDropdown(false);
                  setShowNotifPanel(false);
                  setShowAccountMenu(false);
                  requestCircuitCompose({ mode: "media" });
                }}
              >
                <span aria-hidden="true">+</span>
              </button>
            ) : null}

            <button
              ref={hubBtnRef}
              type="button"
              onClick={() => {
                setShowHub((v) => !v);
                setShowSearchDropdown(false);
              }}
              className="nav-btn nav-hub-toggle"
              aria-expanded={showHub}
              aria-haspopup="dialog"
              style={{ ...navButton, cursor: "pointer", alignItems: "center", gap: 6, background: "transparent", border: "2px solid #ffffff", borderRadius: 8, boxShadow: "0 0 0 1px rgba(0,0,0,0.18)" }}
            >
              EOD Hub
            </button>
            <div
              className="nav-right"
              style={{
                display: "flex",
                gap: 6,
                flexWrap: "nowrap",
                flexShrink: 0,
                alignItems: "center",
                border: "none",
                borderRadius: 0,
                padding: 0,
                background: "transparent",
              }}
            >
              {!authLoaded ? null : currentUserId ? (
                <>
                  <Link
                    href="/profile"
                    className="nav-btn nav-account-settings"
                    aria-label="My account"
                    title="My account"
                    onClick={() => {
                      setShowHub(false);
                      setShowSearchDropdown(false);
                    }}
                    style={{ ...rightToolbarButton, padding: "0 11px", minWidth: 44, background: "transparent", border: "none", boxShadow: "none" }}
                  >
                    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c0 .55.22 1.05.59 1.41.37.37.86.59 1.41.59H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                    </svg>
                  </Link>
                  <button onClick={handleLogout} className="nav-logout" style={{ ...rightToolbarButton, cursor: "pointer", background: "transparent", border: "none", boxShadow: "none" }}>Log Out</button>
                </>
              ) : (
                <>
                  <Link href="/directory" className="nav-btn nav-directory" style={rightToolbarButton}>
                    Directory
                  </Link>
                  <Link href="/login" className="nav-logout" style={rightToolbarButton}>Log In</Link>
                </>
              )}
            </div>
            </div>

            <div className="nav-search-slot">
            <div className="nav-search-row">
              <div ref={searchRef} className="nav-search" style={{ position: "relative", flex: "1 1 0", minWidth: 0, width: "100%" }}>
                <div className="nav-search-inner" style={{ display: "flex", alignItems: "center", border: `1px solid ${t.inputBorder}`, borderRadius: t.radiusSm, background: t.input, padding: "0 10px", gap: 6, minWidth: 0, boxSizing: "border-box" }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#999" strokeWidth="2.2" strokeLinecap="round">
                    <circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="22" y2="22"/>
                  </svg>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    onFocus={() => searchQuery.trim().length >= 2 && setShowSearchDropdown(true)}
                    placeholder="Search people, jobs, memorials, groups, businesses, directory, Rabbithole…"
                    style={{ border: "none", outline: "none", fontSize: 13, flex: "1 1 0", minWidth: 0, width: "100%", background: "transparent", color: t.text, height: 36, lineHeight: "36px", padding: 0 }}
                  />
                  {searching && <span style={{ fontSize: 12, color: "#999", flexShrink: 0 }}>...</span>}
                </div>

                {showSearchDropdown && (
                  <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, background: t.surface, border: `1px solid ${t.border}`, borderRadius: t.radius, boxShadow: t.shadow, zIndex: 300, overflow: "hidden", maxHeight: 420, overflowY: "auto" }}>
                    {searchResults.length === 0 && !searching && (
                      <div style={{ padding: "12px 14px" }}>
                        <div style={{ fontSize: 14, color: t.textMuted, textAlign: "center", marginBottom: 10 }}>No results found.</div>
                        <div
                          onClick={() => { setShowSearchDropdown(false); window.location.href = `/units?q=${encodeURIComponent(searchQuery)}`; }}
                          style={{ padding: "10px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 10, border: `1px dashed ${t.border}`, borderRadius: 10, color: t.text }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = t.surfaceHover)}
                          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                        >
                          <span style={{ background: "#ede9fe", color: "#7c3aed", fontSize: 10, fontWeight: 800, padding: "2px 7px", borderRadius: 20, flexShrink: 0, textTransform: "uppercase" }}>Group</span>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>No group &ldquo;{searchQuery}&rdquo; found</div>
                            <div style={{ fontSize: 12, color: t.textMuted }}>Click to create this group →</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {(["user", "unit", "job", "memorial", "business", "directory", "rabbithole"] as const).map((type) => {
                      const group = searchResults.filter((r) => r.type === type);
                      if (group.length === 0) return null;
                      const label =
                        type === "user"
                          ? "People"
                          : type === "job"
                            ? "Jobs"
                          : type === "memorial"
                            ? "Memorials"
                          : type === "unit"
                            ? "Groups"
                          : type === "business"
                            ? "Businesses"
                          : type === "directory"
                            ? "Directory"
                            : "Rabbithole";
                      const badgeColors: Record<SearchResult["type"], string> = {
                        user: "#dbeafe",
                        job: "#dcfce7",
                        memorial: "#ffedd5",
                        business: "#fef9c3",
                        unit: "#ede9fe",
                        rabbithole: "#fee2e2",
                        directory: "#cffafe",
                      };
                      const badgeText: Record<SearchResult["type"], string> = {
                        user: "#1d4ed8",
                        job: "#15803d",
                        memorial: "#c2410c",
                        business: "#854d0e",
                        unit: "#7c3aed",
                        rabbithole: "#991b1b",
                        directory: "#0e7490",
                      };
                      const badgeLabel: Record<SearchResult["type"], string> = {
                        user: "Person",
                        job: "Job",
                        memorial: "Memorial",
                        business: "Biz",
                        unit: "Group",
                        rabbithole: "Library",
                        directory: "Org",
                      };
                      return (
                        <div key={type}>
                          <div style={{ padding: "8px 14px 4px", fontSize: 11, fontWeight: 800, color: t.textFaint, textTransform: "uppercase", letterSpacing: 0.8 }}>{label}</div>
                          {group.map((result) => {
                            const badgeType = result.badgeLabel === "Org" ? "directory" : type;
                            return (
                            <div
                              key={result.id}
                              onClick={() => handleSearchResultClick(result)}
                              style={{ padding: "10px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 10, borderTop: `1px solid ${t.borderLight}`, background: t.surface, color: t.text }}
                              onMouseEnter={(e) => (e.currentTarget.style.background = t.surfaceHover)}
                              onMouseLeave={(e) => (e.currentTarget.style.background = t.surface)}
                            >
                              <span style={{ background: badgeColors[badgeType], color: badgeText[badgeType], fontSize: 10, fontWeight: 800, padding: "2px 7px", borderRadius: 20, flexShrink: 0, textTransform: "uppercase" }}>
                                {result.badgeLabel ?? badgeLabel[type]}
                              </span>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{result.title}</div>
                                <div style={{ fontSize: 12, color: t.textMuted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{result.subtitle}</div>
                              </div>
                              {result.external && (
                                <svg style={{ flexShrink: 0, marginLeft: "auto" }} width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#aaa" strokeWidth="2.2" strokeLinecap="round">
                                  <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>
                                </svg>
                              )}
                            </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            </div>
          </div>
        </div>
      </div>
    </div>

      {typeof document !== "undefined" && showHub
        ? createPortal(
            <div
              className="nav-hub-modal-backdrop"
              role="presentation"
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 1100,
                background: "rgba(0,0,0,0.45)",
                display: "flex",
                justifyContent: "center",
              }}
              onClick={() => setShowHub(false)}
            >
              <div
                ref={hubPanelRef}
                role="dialog"
                aria-modal="true"
                aria-label="EOD Hub"
                className="nav-hub-modal-sheet"
                style={{
                  width: "100%",
                  maxWidth: 420,
                  maxHeight: "min(92vh, 640px)",
                  overflow: "auto",
                  background: t.surface,
                  borderRadius: 16,
                  border: `1px solid ${t.border}`,
                  boxShadow: "0 16px 48px rgba(0,0,0,0.25)",
                  padding: 16,
                  boxSizing: "border-box",
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, gap: 12 }}>
                  <span style={{ fontWeight: 800, fontSize: 16, color: t.text }}>EOD Hub</span>
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={() => setShowHub(false)}
                    style={{
                      flexShrink: 0,
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      border: `1px solid ${t.border}`,
                      background: t.bg,
                      color: t.text,
                      fontSize: 22,
                      lineHeight: 1,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 0,
                    }}
                  >
                    ×
                  </button>
                </div>
                <div className="nav-hub-modal-grid">
                  {[
                    { label: "Feed", href: "/", icon: Home, badge: 0, onNav: null },
                    { label: "My Profile", href: currentUserId ? `/profile/${currentUserId}` : "/profile", icon: UserIcon, badge: 0, onNav: null },
                    { label: "Jobs", href: "/jobs", icon: Briefcase, badge: 0, onNav: null },
                    { label: "Businesses/Orgs", href: "/businesses", icon: Building2, badge: 0, onNav: null },
                    { label: "Resources", href: "/resources", icon: BookOpen, badge: 0, onNav: null },
                    { label: "Events", href: "/events", icon: Calendar, badge: 0, onNav: null },
                    ...(PRODUCT_FEATURE_FLAGS.lemonLotEnabled
                      ? [{ label: "Lemon Lot", href: "/lemon-lot", icon: ShoppingBag, badge: 0, onNav: null as (() => Promise<void>) | null }]
                      : []),
                    ...(PRODUCT_FEATURE_FLAGS.arcadeEnabled
                      ? [{
                          label: "EOD Arcade",
                          href: "/games",
                          icon: Gamepad2,
                          badge: 0,
                          onNav: null as (() => Promise<void>) | null,
                          comingSoon: false,
                          disabled: !canClickArcadeNav(isFounder),
                        }]
                      : []),
                    { label: "Groups", href: "/units", icon: UsersRound, badge: groupPendingTotal, onNav: null },
                    { label: "Unit Directory", href: "/directory", icon: ClipboardList, badge: 0, onNav: null },
                    { label: "Users", href: "/user-directory", icon: Users, badge: 0, onNav: null },
                    { label: "Rabbithole", href: "/rabbithole", icon: Rabbit, badge: 0, onNav: null },
                    ...(!hideDesktopOnlyHubLinks && (isEmployer || isAdmin)
                      ? [{ label: "Employer Dashboard", href: "/employer", icon: Target, badge: 0, onNav: null as (() => Promise<void>) | null }]
                      : []),
                    ...(canShowAdminNavigation({ native: hideDesktopOnlyHubLinks, isAdmin, userId: currentUserId, email: user?.email })
                      ? [{ label: "Admin", href: "/admin", icon: Shield, badge: adminPendingTotal, onNav: null as (() => Promise<void>) | null }]
                      : []),
                    ...(isAdmin && user?.email?.toLowerCase() === "micheal.p.twigg@gmail.com"
                      ? [{ label: "Promotions review", href: "/admin/promotions", icon: Shield, badge: 0, onNav: null as (() => Promise<void>) | null }]
                      : []),
                    ...(isOwnerAdmin({ isAdmin, userId: currentUserId, email: user?.email })
                      ? [{ label: "Hub contributions", href: "/admin/hub-support", icon: Shield, badge: 0, onNav: null as (() => Promise<void>) | null }]
                      : []),
                    { label: "Sidebars", href: "/sidebar", icon: MessageSquare, badge: 0, onNav: null },
                    { label: "EOD-Merch", href: "https://www.brandedapparelcompany.com/collections/explosive-ordnance-disposal-eod-collection", icon: ShoppingBag, badge: 0, onNav: null, merch: true as const },
                    ...(hideDesktopOnlyHubLinks && showAtlwHotlineNav
                      ? [{ label: "ATLW Hotline", href: "", icon: Phone, badge: 0, onNav: null as (() => Promise<void>) | null, hotline: true as const }]
                      : []),
                  ].map((item) => {
                    const comingSoonBadge = "comingSoon" in item && item.comingSoon ? (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          letterSpacing: "0.04em",
                          textTransform: "uppercase",
                          padding: "2px 7px",
                          borderRadius: 999,
                          background: "rgba(128,128,128,0.18)",
                          color: t.textMuted,
                          flexShrink: 0,
                        }}
                      >
                        Coming Soon
                      </span>
                    ) : null;

                    const rowStyle: React.CSSProperties = {
                      overflowWrap: "anywhere",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "11px clamp(6px, 20vw - 58px, 14px)",
                      borderRadius: 10,
                      border: `1px solid ${t.border}`,
                      textDecoration: "none",
                      color: t.text,
                      fontWeight: 700,
                      fontSize: 14,
                      background: t.bg,
                    };

                    if ("disabled" in item && item.disabled) {
                      return (
                        <div
                          key={item.label}
                          aria-disabled="true"
                          style={{ ...rowStyle, opacity: 0.42, cursor: "not-allowed" }}
                        >
                          <HubNavIcon icon={item.icon} />
                          <span style={{ flex: 1 }}>{item.label}</span>
                          {comingSoonBadge}
                        </div>
                      );
                    }

                    if ("merch" in item && item.merch) {
                      return (
                        <a
                          key={item.label}
                          href={item.href}
                          target="_blank"
                          rel="noopener"
                          aria-label={`EOD-Merch — hats and patches (opens in ${isNativeApp() ? "browser" : "a new tab"})`}
                          onClick={(e) => {
                            setShowHub(false);
                            if (isNativeApp()) {
                              // NativeShellBridge opens external windows in the Capacitor browser.
                              e.preventDefault();
                              window.open(item.href, "_blank", "noopener");
                            }
                          }}
                          style={{ ...rowStyle, background: "#E5C396", borderColor: "#E5C396", color: "#121212" }}
                        >
                          <HubNavIcon icon={item.icon} />
                          <span>{item.label}</span>
                        </a>
                      );
                    }

                    if ("hotline" in item && item.hotline) {
                      return <button key={item.label} type="button" onClick={() => { setShowHub(false); setShowAtlwHotline(true); }}
                        style={{ ...rowStyle, border: "2px solid #991b1b", background: "#dc2626", color: "#fff", cursor: "pointer" }}>
                        <HubNavIcon icon={item.icon} /><span style={{ flex: 1, textAlign: "left" }}>{item.label}</span>
                      </button>;
                    }

                    return (
                      <a
                        key={item.label}
                        href={item.href}
                        onClick={async (e) => {
                          e.preventDefault();
                          setShowHub(false);
                          if (item.onNav) await item.onNav();
                          window.location.href = item.href;
                        }}
                        style={rowStyle}
                      >
                        <HubNavIcon icon={item.icon} />
                        <span style={{ flex: 1 }}>{item.label === "Businesses/Orgs" ? <>Businesses/<wbr />Orgs</> : item.label}</span>
                        {comingSoonBadge}
                        {item.badge > 0 && badge(item.badge)}
                      </a>
                    );
                  })}
                </div>
                <WebSupportOnly><div className="nav-hub-modal-grid" style={{ marginTop: 8 }}>
                  <HubSupportButton onOpen={() => { setShowHub(false); hubBtnRef.current?.focus(); }} />
                  {showAtlwHotlineNav ? <button type="button" onClick={() => { setShowHub(false); setShowAtlwHotline(true); }}
                    style={{ minHeight: 44, minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "11px 14px", borderRadius: 10, border: "2px solid #991b1b", background: "#dc2626", color: "#fff", cursor: "pointer", fontWeight: 700, fontSize: 14 }}>
                    <HubNavIcon icon={Phone} /><span>ATLW Hotline</span>
                  </button> : null}
                </div></WebSupportOnly>
              </div>
            </div>,
            document.body,
          )
        : null}

      <AtlwHotlineModal open={showAtlwHotline} onClose={() => setShowAtlwHotline(false)} />

      <NotificationCenter
        open={showNotifPanel}
        onClose={() => setShowNotifPanel(false)}
        notifications={notifications}
        unreadCount={unreadNotifCount}
        currentUserId={currentUserId}
        isAdmin={isAdmin}
        onDismiss={dismissNotification}
        onOpenItem={openNotification}
        onMarkAllRead={notificationsV2Enabled ? markAllNotificationsRead : undefined}
        onClearAll={clearAllNotifications}
      />
    </>
  );
}
