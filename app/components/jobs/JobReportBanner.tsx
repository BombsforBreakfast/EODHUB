"use client";

import { useState } from "react";
import { ArrowRight, Mail, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../../lib/lib/supabaseClient";
import { JOB_REPORT_PATH, JOB_REPORT_PRICE_CENTS } from "../../lib/jobReport";
import styles from "./JobReportBanner.module.css";
import { useTheme } from "../../lib/ThemeContext";

export default function JobReportBanner({ userId, compact = false }: { userId: string; compact?: boolean }) {
  const { t, isDark } = useTheme();
  const { data: action } = useQuery({
    queryKey: ["job-report-offer", userId],
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session || session.user.id !== userId) return null;
      const response = await fetch("/api/job-report/offer", {
        headers: { Authorization: "Bearer " + session.access_token },
        cache: "no-store",
        signal,
      });
      if (!response.ok) return null;
      const { action } = await response.json();
      return action === "manage" || action === "subscribe" ? action : null;
    },
  });
  const key = "jobs-report-hidden-until:" + userId;
  const [hidden, setHidden] = useState(() => {

    try {
      return Number(localStorage.getItem(key)) > Date.now();
    } catch {
      return false;
    }
  });
  function dismiss() {
    setHidden(true);
    try {
      localStorage.setItem(key, String(Date.now() + 60 * 86400000));
    } catch {
      /* Keep the banner dismissed for this view. */
    }
  }
  const accent = isDark ? "#a8d2ff" : "#20558a";
  const managing = action === "manage";
  const href = managing ? JOB_REPORT_PATH + "/manage" : JOB_REPORT_PATH;
  if (!action) return null;
  if (compact) {
    if (hidden || managing) return null;
    return (
      <a
        className={styles.feed}
        href={href}
        style={{
          color: accent,
          background: isDark ? "#17212c" : "#f0f7ff",
          borderColor: isDark ? "#304356" : "#c4d8ed",
        }}
      >
        <Mail size={16} aria-hidden />
        <span>Get EOD jobs by email daily</span>
        <strong>${(JOB_REPORT_PRICE_CENTS / 100).toFixed(2)}/mo</strong>
        <ArrowRight size={15} aria-hidden />
      </a>
    );
  }
  if (hidden || managing)
    return (
      <a
        href={href}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          color: accent,
          fontSize: 13,
          marginBottom: 14,
        }}
      >
        <Mail size={15} aria-hidden /> {managing ? "Manage Job Report" : "Get jobs by email"}
      </a>
    );
  return (
    <aside aria-label="The Job Report" style={{ containerType: "inline-size", marginBottom: 14 }}>
      <div
        className={styles.row}
        style={{
          background: isDark ? "#17212c" : "#f0f7ff",
          borderColor: isDark ? "#304356" : "#c4d8ed",
          color: t.text,
        }}
      >
        <div>
          <div className={styles.title}>
            <Mail size={18} color={accent} aria-hidden />
            Let the jobs come to you.
          </div>
          <div
            style={{ fontSize: 14, lineHeight: 1.45, marginTop: 5, color: isDark ? "#c1cedd" : t.textMuted }}
          >
            Get newly approved EOD jobs delivered straight to your inbox daily.
          </div>
        </div>
        <div className={styles.offer}>
          <span>
            <strong>${(JOB_REPORT_PRICE_CENTS / 100).toFixed(2)}</strong>/month
          </span>
          <a
            href={href}
            className={styles.link}
            style={{
              color: accent,
              background: isDark ? "#20354b" : "#fff",
              borderColor: isDark ? "#405e7d" : "#bbd2ec",
            }}
          >
            Get the Job Report <ArrowRight size={15} aria-hidden />
          </a>
        </div>
        <button
          type="button"
          className={styles.close}
          aria-label="Dismiss Job Report for 60 days"
          style={{ color: t.textMuted }}
          onClick={dismiss}
        >
          <X size={17} />
        </button>
      </div>
    </aside>
  );
}
