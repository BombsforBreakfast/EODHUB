"use client";

import { useState } from "react";
import JobGoldLabels from "./JobGoldLabels";
import JobHighlightEditor from "./JobHighlightEditor";
import {goldCardStyle} from "@/app/lib/jobHighlights";
import {useGoldJob} from "@/app/lib/jobHighlights.client";
import { useTheme } from "../../lib/ThemeContext";
import { jobLocationNote, type JobListItem } from "../../lib/jobFilters";
import JobCardActions from "./JobCardActions";
import JobImage, { JobCardClickableText } from "./JobImage";
import JobAdminDeleteButton from "./JobAdminDeleteButton";
import JobAdminApplicationsUnderReviewButton from "./JobAdminApplicationsUnderReviewButton";
import JobStaleReportControl from "./JobStaleReportControl";
import JobApplicationsUnderReviewBadge from "./JobApplicationsUnderReviewBadge";
import type { JobModalData } from "./JobDetailsModal";
import { deriveJobFacets, FACET_OPTIONS, formatJobPay, plainJobText } from "../../lib/jobFacets";
import { jobEmployerIdentity } from "../../lib/jobEmployers";

type Props = {
  hasInsight?: boolean;
  job: JobListItem;
  onOpenDetails: (job: JobModalData) => void;
  saved: boolean;
  canSave: boolean;
  isTogglingSave: boolean;
  onToggleSave: (job: JobModalData) => void | Promise<void>;
  canShare?: boolean;
  isSharing?: boolean;
  onShare?: (job: JobModalData) => void;
  canAdminDelete?: boolean;
  onJobDeleted?: (jobId: string) => void;
  onApplicationsUnderReviewChanged?: (jobId: string, underReview: boolean) => void;
  formatPay: (min: number | null, max: number | null) => string;
  formatSource: (sourceType: string | null) => string;
};

export default function JobGridCard({
  job:sourceJob,
  hasInsight,
  onOpenDetails,
  saved,
  canSave,
  isTogglingSave,
  onToggleSave,
  canShare = false,
  isSharing = false,
  onShare,
  canAdminDelete = false,
  onJobDeleted,
  onApplicationsUnderReviewChanged,
  formatSource,
}: Props) {
  const job=useGoldJob(sourceJob);
  const { t } = useTheme();
  const modalJob = job as JobModalData;
  const [imageAvailable, setImageAvailable] = useState(() => Boolean(job.og_image?.trim()));
  const hasSalary = job.pay_min !== null || job.pay_max !== null;
  const facets = job.facets ?? deriveJobFacets(job);
  const employer = jobEmployerIdentity(job);
  const locationNote = jobLocationNote(job);
  const postedLabel = job.created_at
    ? `Posted ${new Date(job.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
    : null;

  return (
    <div style={{ border: `1px solid ${t.border}`, borderRadius: t.radius, overflow: "hidden", background: t.surface, boxShadow: t.shadow, display: "flex", flexDirection: "column", ...goldCardStyle(job) }}>
      {job.applications_under_review && <JobApplicationsUnderReviewBadge />}
      <JobImage
        src={job.og_image}
        alt={job.title || "Job preview"}
        height={150}
        onAvailabilityChange={setImageAvailable}
      />
      <div style={{ padding: 16, display: "flex", flexDirection: "column", flex: 1 }}>
        <JobGoldLabels job={job}/>
        <JobCardClickableText
          imageAvailable={imageAvailable}
          onOpenDetails={() => onOpenDetails(modalJob)}
        >
          <div style={{ fontWeight: 800, fontSize: 16, lineHeight: 1.3 }}>{job.title || job.og_title || "Untitled Job"}</div>
          <div style={{ marginTop: 5, color: t.textMuted, fontSize: 14 }}>{job.company_name || job.og_site_name || "Unknown Company"}</div>
          <div style={{ marginTop: 6, color: t.textMuted, fontSize: 13 }}>
            {(job.location || "Location not listed") + " · " + (job.category || "General")}
          </div>
          {locationNote && <div style={{ marginTop: 4, color: t.textMuted, fontSize: 12 }}>{locationNote}</div>}
          {postedLabel && (
            <div style={{ marginTop: 4, color: t.textFaint, fontSize: 12, fontWeight: 600 }}>
              {postedLabel}
            </div>
          )}

          {hasSalary ? (
            <div style={{ marginTop: 6, color: t.textMuted, fontSize: 13 }}>
              {formatJobPay(job)}
            </div>
          ) : (
            <div style={{ marginTop: 6, color: t.textFaint, fontSize: 12, fontStyle: "italic" }}>
              * Salary information not listed
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {[...(employer.common ? [employer.label] : []), FACET_OPTIONS.relevance[facets.relevance], ...(facets.education !== "unknown" ? [FACET_OPTIONS.education[facets.education]] : []), ...(facets.workplace !== "unknown" ? [FACET_OPTIONS.workplace[facets.workplace]] : [])].map(label => <span key={label} style={{ fontSize: 11, border: `1px solid ${t.border}`, borderRadius: 12, padding: "3px 7px", color: t.textMuted }}>{label}</span>)}
          </div>
          {job.description && (
            <div style={{ marginTop: 8, color: t.textMuted, fontSize: 13, lineHeight: 1.45, display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
              {plainJobText(job.description)}
            </div>
          )}
        </JobCardClickableText>
        {hasInsight && <div style={{marginTop:12, fontSize:13, lineHeight:1.5, color:t.textMuted}}>
          <strong>💡 EOD-HUB Career Insight Available</strong><br/>
          See how your EOD experience translates and how to tailor your resume.{" "}
          <a style={{color:"inherit"}} href="https://eod-hub.com/promote/job-report">Subscribe to the Job Report</a>
        </div>}

        <div style={{ flex: 1 }} />

        <div style={{ marginTop: 12 }}>
          <JobCardActions
            job={modalJob}
            onOpenDetails={onOpenDetails}
            saved={saved}
            canSave={canSave}
            isTogglingSave={isTogglingSave}
            onToggleSave={onToggleSave}
            canShare={canShare}
            isSharing={isSharing}
            onShare={onShare}
          />
        </div>

        <div
          style={{
            marginTop: 10,
            paddingTop: 8,
            borderTop: `1px solid ${t.border}`,
            fontSize: 11,
            color: t.textFaint,
            fontWeight: 600,
            letterSpacing: 0.3,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <span>Via {formatSource(job.source_type)}</span>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {canAdminDelete && (
              <>
                <JobHighlightEditor job={job}/>
                <JobAdminApplicationsUnderReviewButton
                  jobId={job.id}
                  underReview={job.applications_under_review === true}
                  size="compact"
                  onChanged={(underReview) => onApplicationsUnderReviewChanged?.(job.id, underReview)}
                />
                <JobAdminDeleteButton
                  jobId={job.id}
                  size="compact"
                  onDeleted={() => onJobDeleted?.(job.id)}
                />
              </>
            )}
            <JobStaleReportControl jobId={job.id} variant="compact" triggerLabel="Report" />
          </div>
        </div>
      </div>
    </div>
  );
}
