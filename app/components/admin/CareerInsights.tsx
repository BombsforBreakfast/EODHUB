"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "../../lib/lib/supabaseClient";
import { reportInsight, reportApplicationUrl, type ReportJob } from "../../lib/jobReport";
import { guidance, type Guidance } from "../../lib/careerInsight";

type Row = {
  job_id: string;
  status: string;
  error: string | null;
  revision: string;
  content: Guidance | null;
  edited_at: string | null;
  attempts: number;
};
async function call(body: object) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const res = await fetch("/api/admin/career-insights", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + session?.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Career Insights unavailable");
  return result;
}
export function useInsights(
  jobs: { id: string; is_approved?: boolean | null }[],
) {
  const ids = jobs.filter((j) => j.is_approved).map((j) => j.id);
  return useQuery<{ rows: Row[]; enabled: boolean }>({
    queryKey: ["admin-career", ids],
    enabled: !!ids.length,
    queryFn: () => call({ ids }),
    refetchInterval: (q) =>
      q.state.data?.enabled &&
      q.state.data.rows.some((r) =>
        ["pending", "processing"].includes(r.status),
      )
        ? 15000
        : false,
  });
}
export function UpcomingInsights() {
  const [open, setOpen] = useState(false);
  const queue = useQuery<{ rows: (Row & { job: ReportJob })[]; enabled: boolean }>({
    queryKey: ["admin-career", "upcoming"],
    queryFn: () => call({ action: "upcoming" }),
    enabled: open,
    refetchInterval: open ? 15000 : false,
  });
  const rows = queue.data?.rows ?? [];
  const approved = rows.filter(r => r.status === "completed").length;
  return (
    <details onToggle={e => setOpen(e.currentTarget.open)}
      style={{ margin: "12px 0", padding: 12, border: "1px solid #86998e80", borderRadius: 10 }}>
      <summary style={{ cursor: "pointer", fontWeight: 600 }}>
        Review Career Insights for the next report
      </summary>
      {open && <>
        <p style={{ fontSize: 13 }}>
          Approve insights before the report is queued. Jobs still go out without unapproved
          insights. Changes cannot update emails already queued.
        </p>
        <button type="button" disabled={queue.isFetching} onClick={() => void queue.refetch()}>
          {queue.isFetching ? "Refreshing…" : "Refresh"}
        </button>
        {queue.isError ? <p role="alert">Could not load insights. Refresh to retry.</p>
          : queue.data && <>
            <span role="status" style={{ marginLeft: 10 }}>
              {rows.length ? approved + " of " + rows.length + " approved" : "No insights selected for unsent jobs."}
            </span>
            {rows.map(row => {
              const url = reportApplicationUrl(row.job.applyUrl);
              return (
                <details key={row.job_id} style={{ marginTop: 12, padding: 12, borderTop: "1px solid #86998e60" }}>
                  <summary style={{ cursor: "pointer" }}>
                    <strong>{row.job.title}</strong> · {row.status === "completed" ? "Approved" :
                      row.status === "requires_review" ? "Needs review" : row.status}
                  </summary>
                  <div style={{ fontSize: 14, marginTop: 8 }}>
                    {[row.job.company, row.job.location].filter(Boolean).join(" · ")}{" "}
                    {url && <a href={url} target="_blank" rel="noopener noreferrer">Check listing ↗</a>}
                  </div>
                  <InsightPanel key={row.revision} id={row.job_id} row={row}
                    enabled={queue.data?.enabled} expanded />
                </details>
              );
            })}
          </>}
      </>}
    </details>
  );
}

export function InsightPanel({
  id,
  row,
  expanded = false,
  enabled,
}: {
  id: string;
  row?: Row;
  expanded?: boolean;
  enabled?: boolean;
}) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(false);
  const waiting = row && ["pending", "processing"].includes(row.status);
  const content = guidance.safeParse(row?.content).data;
  async function run(action: string, draft?: string) {
    if (
      (action === "remove" || action === "regenerate") &&
      !confirm(
        action === "remove"
          ? "Remove this insight from the job and future reports? The job stays listed."
          : "Replace this insight, including manual edits, with a new generation?",
      )
    )
      return;
    setBusy(true);
    setMessage("");
    try {
      await call({
        id,
        action,
        revision: row?.revision,
        content: draft ? JSON.parse(draft) : undefined,
      });
      setEditing(false);
      await client.invalidateQueries({ queryKey: ["admin-career"] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ marginTop: 12, fontSize: 13, lineHeight: 1.6 }}>
      <strong>
        Career Insight · {row?.status.replaceAll("_", " ") || "not requested"}
      </strong>
      {row?.edited_at && " · Edited"} {row && " · Attempts: " + row.attempts}{" "}
      {enabled === false && " · Generation paused"}
      {row?.error && <div role="status">{row.error}</div>}
      {content && (
        <details open={expanded || undefined}>
          <summary style={{ cursor: "pointer" }}>Email preview · expanded insight</summary>
          {/* reportInsight validates the schema and escapes every dynamic field. */}
          <div style={{ background: "#f5f8f6", padding: "1px 14px 12px", maxWidth: 620, fontFamily: "Arial, sans-serif", fontSize: 16 }}
            dangerouslySetInnerHTML={{ __html: reportInsight(content, true) }} />
        </details>
      )}
      <fieldset
        disabled={busy}
        style={{
          border: 0,
          padding: 0,
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        {content && row?.status === "requires_review" && !editing && (
          <button type="button" style={{ background: "#153d29", color: "white", padding: "7px 12px", borderRadius: 6 }}
            onClick={() => void run("save", JSON.stringify(content))}>
            Approve insight
          </button>
        )}
        {!waiting && (
          <button
            type="button"
            onClick={() => run(row ? "regenerate" : "request")}
          >
            {row ? "Regenerate" : "Generate Career Insight"}
          </button>
        )}
        {row && (
          <button type="button" onClick={() => run("remove")}>
            Remove insight
          </button>
        )}
        {content && !waiting && (
          <button type="button" onClick={() => setEditing(!editing)}>
            {editing ? "Cancel" : "Edit / review"}
          </button>
        )}
        {editing && content && (
          <form
            style={{ width: "100%" }}
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                "save",
                String(new FormData(e.currentTarget).get("draft")),
              );
            }}
          >
            <label>
              Edit guidance (JSON). Verify all sections before publishing.
              <textarea
                required
                name="draft"
                rows={18}
                style={{ width: "100%" }}
                defaultValue={JSON.stringify(content, null, 2)}
              />
            </label>
            <button>Save and approve</button>
          </form>
        )}
      </fieldset>
      {message && <div role="alert">{message}</div>}
    </div>
  );
}
