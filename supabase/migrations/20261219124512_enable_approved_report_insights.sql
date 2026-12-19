-- Only admin-approved insights are completed. Existing deliveries keep their snapshots.
alter table public.job_report_deliveries enable trigger include_insights;
