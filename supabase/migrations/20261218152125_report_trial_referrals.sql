-- Public sharing identifiers belong only to Job Report subscribers.
-- A noncycling sequence and coprime stride cover 31^6 distinct codes without collisions.
create sequence job_report_private.referral_number minvalue 0 maxvalue 887503680 start 0 no cycle;
grant usage on sequence job_report_private.referral_number to service_role;
create function job_report_private.next_referral_code() returns text
language plpgsql volatile security invoker set search_path='' as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  n bigint := (nextval('job_report_private.referral_number') * 48271 + 294831377) % 887503681;
  result text := '';
begin
  for i in 1..6 loop
    result := substr(alphabet, (n % 31)::int + 1, 1) || result;
    n := n / 31;
  end loop;
  return result;
end $$;
revoke all on function job_report_private.next_referral_code() from public,anon,authenticated;
grant execute on function job_report_private.next_referral_code() to service_role;

alter table public.job_report_subscribers add column referral_code text unique
  check (referral_code ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$');
update public.job_report_subscribers set referral_code=job_report_private.next_referral_code()
where subscribed_at is not null;

create function job_report_private.assign_referral_code() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_op = 'UPDATE' then
    new.referral_code := old.referral_code;
  else
    new.referral_code := null;
  end if;
  if new.referral_code is null and new.subscribed_at is not null and new.status in ('trialing','active','past_due') then
    new.referral_code := job_report_private.next_referral_code();
  end if;
  return new;
end $$;
revoke all on function job_report_private.assign_referral_code() from public,anon,authenticated;
grant execute on function job_report_private.assign_referral_code() to service_role;
create trigger assign_report_referral before insert or update of subscribed_at,status,referral_code
on public.job_report_subscribers for each row execute function job_report_private.assign_referral_code();

create table public.job_report_referrals (
  referred uuid primary key references public.job_report_subscribers(id),
  referrer uuid not null references public.job_report_subscribers(id),
  livemode boolean not null,
  subscription text unique not null,
  invoice text unique not null,
  due_at timestamptz not null,
  next_check timestamptz not null,
  state text not null default 'waiting' check(state in ('waiting','issuing','credited','ineligible')),
  credit_id text unique,
  credited_at timestamptz,
  check (referrer <> referred)
);
alter table public.job_report_referrals enable row level security;
revoke all on public.job_report_referrals from public,anon,authenticated;
grant select,insert,update on public.job_report_referrals to service_role;
create index report_referrals_due on public.job_report_referrals(livemode,next_check) where state in ('waiting','issuing');

-- Lease rows before calling Stripe. Recheck abandoned attempts after a timeout.
create function public.job_report_claim_rewards(p_live boolean) returns setof public.job_report_referrals
language sql security invoker set search_path='' as $$
  with batch as (
    select referred from public.job_report_referrals
    where livemode=p_live and state in ('waiting','issuing') and due_at<=now() and next_check<=now()
    order by next_check limit 5 for update skip locked
  )
  update public.job_report_referrals r set next_check=now()+interval '15 minutes'
  from batch where r.referred=batch.referred returning r.*
$$;
revoke all on function public.job_report_claim_rewards(boolean) from public,anon,authenticated;
grant execute on function public.job_report_claim_rewards(boolean) to service_role;

-- Retain the existing delivery filters, including manual sends and duplicate prevention.
-- paid_until is the access cutoff, including the Stripe trial end.
create function job_report_private.stop_canceled_reports() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  update public.job_report_deliveries set status='suppressed',claimed_until=null,last_error='Subscription canceled'
  where subscriber_id=new.id and status='pending' and kind in ('welcome','initial','report');
  return new;
end $$;
revoke all on function job_report_private.stop_canceled_reports() from public,anon,authenticated;
grant execute on function job_report_private.stop_canceled_reports() to service_role;
create trigger stop_canceled_reports after update of status,cancel_at_period_end,unsubscribed_at
on public.job_report_subscribers for each row
when (new.status='canceled' or new.cancel_at_period_end or new.unsubscribed_at is not null)
execute function job_report_private.stop_canceled_reports();

create or replace function public.job_report_prepare(p_cutoff timestamptz,p_live boolean)
returns uuid language plpgsql security invoker set search_path='' as $$
declare rid uuid; content jsonb; ids uuid[]; day date;
begin
 perform pg_advisory_xact_lock(hashtext('job-report-prepare'));
 day:=(p_cutoff at time zone 'America/New_York')::date;
 select id into rid from public.job_report_reports where report_date=day;
 if found then return rid; end if;
 select jsonb_agg(snapshot||jsonb_build_object('approvedAt',approved_at) order by approved_at,job_id),array_agg(job_id)
 into content,ids from (select * from public.job_report_approvals where report_id is null and not withdrawn and approved_at<=p_cutoff order by approved_at,job_id for update) q;
 if content is null then return null; end if;
 insert into public.job_report_reports(report_date,cutoff,jobs) values(day,p_cutoff,content) returning id into rid;
 update public.job_report_approvals set report_id=rid where job_id=any(ids);
 insert into public.job_report_deliveries(subscriber_id,report_id,message_key,kind,recipient,payload,livemode)
 select s.id,rid,'report:'||rid||':'||s.id,'report',s.email,jsonb_build_object('date',day,'jobs',filtered.jobs),p_live
 from public.job_report_subscribers s cross join lateral (
   select jsonb_agg(item) as jobs from jsonb_array_elements(content) item where not ((item->>'id')::uuid=any(s.initial_job_ids))
 ) filtered where s.livemode=p_live and s.subscribed_at<=p_cutoff and s.status in ('active','past_due','trialing') and s.paid_until>now()
 and not s.cancel_at_period_end and s.unsubscribed_at is null and s.suppressed_at is null and not s.risk_hold and filtered.jobs is not null
 on conflict(message_key) do nothing;
 return rid;
end $$;

create or replace function public.job_report_prepare_manual(p_cutoff timestamptz, p_live boolean)
returns uuid language plpgsql security invoker set search_path='' as $$
declare rid uuid; content jsonb; ids uuid[]; day date; batch uuid;
begin
 perform pg_advisory_xact_lock(hashtext('job-report-prepare'));
 day := (p_cutoff at time zone 'America/New_York')::date;
 select jsonb_agg(snapshot||jsonb_build_object('approvedAt',approved_at) order by approved_at,job_id),array_agg(job_id)
 into content,ids from (select * from public.job_report_approvals where report_id is null and not withdrawn and approved_at<=p_cutoff order by approved_at,job_id for update) q;
 if content is null then return null; end if;
 select id into rid from public.job_report_reports where report_date=day;
 if not found then
   return public.job_report_prepare(p_cutoff,p_live);
 end if;
 -- A late batch belongs to today's report, without changing its morning snapshot.
 batch := gen_random_uuid();
 update public.job_report_approvals set report_id=rid where job_id=any(ids);
 insert into public.job_report_deliveries(subscriber_id,report_id,message_key,kind,recipient,payload,livemode)
 select s.id,rid,'report-late:'||batch||':'||s.id,'report',s.email,jsonb_build_object('date',day,'jobs',filtered.jobs),p_live
 from public.job_report_subscribers s cross join lateral (
   select jsonb_agg(item) as jobs from jsonb_array_elements(content) item where not ((item->>'id')::uuid=any(s.initial_job_ids))
 ) filtered where s.livemode=p_live and s.subscribed_at<=p_cutoff and s.status in ('active','past_due','trialing') and s.paid_until>now()
 and not s.cancel_at_period_end and s.unsubscribed_at is null and s.suppressed_at is null and not s.risk_hold and filtered.jobs is not null
 on conflict(message_key) do nothing;
 return rid;
end $$;

create or replace function public.job_report_initial(p_id uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare s public.job_report_subscribers; content jsonb; day_start timestamptz;
begin
 select * into s from public.job_report_subscribers where id=p_id for update;
 if not found or s.initial_prepared or s.status not in ('active','past_due','trialing') or s.paid_until is null or s.paid_until<=now()
   or s.cancel_at_period_end or s.unsubscribed_at is not null or s.suppressed_at is not null or s.risk_hold then return false; end if;
 day_start:=date_trunc('day',now() at time zone 'America/New_York') at time zone 'America/New_York';
 select jsonb_agg(job order by job->>'approvedAt',job->>'id') into content from (
   select distinct on (j.id) job_report_private.snapshot_job(j)||jsonb_build_object('approvedAt',coalesce(a.approved_at,f.created_at)) as job
   from public.jobs j left join public.job_report_approvals a on a.job_id=j.id
   left join public.job_review_feedback f on f.job_id=j.id and f.decision='approved'
   where j.is_approved is true and j.is_rejected is not true and coalesce(a.approved_at,f.created_at)>=day_start
   order by j.id
 ) q;
 update public.job_report_subscribers set initial_prepared=true,initial_job_ids=coalesce((select array_agg((x->>'id')::uuid) from jsonb_array_elements(content) x),'{}') where id=s.id;
 insert into public.job_report_deliveries(subscriber_id,message_key,kind,recipient,payload,livemode)
 values(s.id,'welcome:'||s.stripe_subscription_id,'welcome',s.email,'{}',s.livemode) on conflict(message_key) do nothing;
 if content is null then return false; end if;
 insert into public.job_report_deliveries(subscriber_id,message_key,kind,recipient,payload,livemode)
 values(s.id,'initial:'||s.stripe_subscription_id,'initial',s.email,jsonb_build_object('date',(now() at time zone 'America/New_York')::date,'jobs',content),s.livemode)
 on conflict(message_key) do nothing;
 return true;
end $$;
