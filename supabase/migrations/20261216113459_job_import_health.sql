create table public.job_import_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('adzuna','usajobs','reliefweb','linkedin')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','ok','partial','failed','empty')),
  stage text,
  imported integer not null default 0,
  refreshed integer not null default 0,
  skipped integer not null default 0,
  errors integer not null default 0
);
create index job_import_runs_latest on public.job_import_runs(source,started_at desc);
alter table public.job_import_runs enable row level security;
revoke all on public.job_import_runs from public, anon, authenticated;
grant select, insert, update on public.job_import_runs to service_role;
