"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "../../lib/lib/supabaseClient";
import { sections, guidance, type Guidance } from "../../lib/careerInsight";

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
export function InsightPanel({
  id,
  row,
  refresh,
  enabled,
}: {
  id: string;
  row?: Row;
  refresh: () => void;
  enabled?: boolean;
}) {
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
          ? "Remove this insight?"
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
      await refresh();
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
        <details>
          <summary style={{ cursor: "pointer" }}>
            Preview {row?.status !== "completed" ? "draft" : ""}
          </summary>
          {sections(content).map(([title, items]) => (
            <div key={title}>
              <b>{title}</b>
              {items.map((item, i) => (
                <p key={i} style={{ whiteSpace: "pre-line" }}>
                  {item}
                </p>
              ))}
            </div>
          ))}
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
            Remove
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
