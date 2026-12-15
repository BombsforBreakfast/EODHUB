create table public.career_insights (
 job_id uuid primary key references public.jobs(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','processing','completed','failed','requires_review')),
 revision uuid not null default gen_random_uuid(),
 content jsonb, model text, prompt_version text, content_hash text,
 requested_at timestamptz not null default now(), started_at timestamptz,
 generated_at timestamptz, edited_at timestamptz, error text,
 attempts integer not null default 0,
 check(status <> 'completed' or content is not null)
);
create index career_pending on public.career_insights(requested_at) where status='pending';
alter table public.career_insights enable row level security;
revoke all on public.career_insights from public,anon,authenticated;
grant select,insert,update,delete on public.career_insights to service_role;

create table public.job_intake_reviews (
 job_id uuid primary key references public.jobs(id) on delete cascade,
 token uuid not null, verdict text not null check(verdict in ('processing','keep','uncertain','unrelated')),
 reason text, created_at timestamptz not null default now()
);
alter table public.job_intake_reviews enable row level security;
revoke all on public.job_intake_reviews from public,anon,authenticated;
grant select,insert,update,delete on public.job_intake_reviews to service_role;

-- Invalidate stale work, including in-flight completions. Preserve edited drafts.
create function job_report_private.invalidate_insight() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from public.job_intake_reviews where job_id=new.id;
 update public.career_insights set status='requires_review',revision=gen_random_uuid(),
 error='Listing changed. Review against the current announcement or regenerate.'
 where job_id=new.id;
 return new;
end $$;
revoke all on function job_report_private.invalidate_insight() from public,anon,authenticated;
create trigger invalidate_insight after update on public.jobs for each row
when (old.title is distinct from new.title or old.company_name is distinct from new.company_name
 or old.description is distinct from new.description or old.clearance is distinct from new.clearance
 or old.category is distinct from new.category
 or old.import_metadata::jsonb->'grade' is distinct from new.import_metadata::jsonb->'grade'
 or old.import_metadata::jsonb->'series' is distinct from new.import_metadata::jsonb->'series'
 or old.location is distinct from new.location or old.is_approved is distinct from new.is_approved
 or old.is_rejected is distinct from new.is_rejected)
execute function job_report_private.invalidate_insight();

-- Freeze the available guidance with each private delivery, including initial and late sends.
create function job_report_private.include_insights() returns trigger
language plpgsql security invoker set search_path='' as $$
declare enriched jsonb;
begin
 select jsonb_agg(case when i.content is null then j else j || jsonb_build_object('insight',i.content) end order by ord)
 into enriched from jsonb_array_elements(new.payload->'jobs') with ordinality as items(j,ord)
 left join public.career_insights i on i.job_id=(j->>'id')::uuid and i.status='completed';
 if enriched is not null then new.payload=jsonb_set(new.payload,'{jobs}',enriched); end if;
 return new;
exception when others then
 raise warning 'Career insights omitted (%)', SQLSTATE;
 return new;
end $$;
revoke all on function job_report_private.include_insights() from public,anon,authenticated;
grant execute on function job_report_private.include_insights() to service_role;
create trigger include_insights before insert on public.job_report_deliveries for each row
when (new.kind in ('report','initial')) execute function job_report_private.include_insights();

-- Hold all subscriber mail enrichment until the isolated QA preview is approved.
alter table public.job_report_deliveries disable trigger include_insights;
