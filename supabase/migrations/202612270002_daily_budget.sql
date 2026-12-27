-- Standalone upgrade for fresh and existing pilots. Keep all prior attempts.
-- The old RPC only understands a single row, so it must stop accepting requests.
begin;
drop function if exists public.tofu_pilot_v1(jsonb);
create schema if not exists tofu_private;
revoke all on schema tofu_private from public, anon, authenticated;
grant usage on schema tofu_private to service_role;

create table if not exists tofu_private.pilot (
  slot boolean primary key default true check (slot),
  enabled boolean not null default true,
  login_reset bigint not null default 0, logins integer not null default 0,
  session_hash text, session_end bigint, grant_id uuid, grant_start bigint, grant_end bigint,
  owner_hash text, review jsonb,
  lookup_reset bigint not null default 0, lookups integer not null default 0
);
insert into tofu_private.pilot(slot) values(true) on conflict do nothing;
create table if not exists tofu_private.attempt (
  dispatch_key uuid unique not null,
  task uuid not null, revision integer not null,
  owner_hash text not null, session_hash text not null, grant_id uuid not null,
  approval_hash text not null, deadline bigint not null,
  created_at timestamptz not null default clock_timestamp(),
  state text not null check(state in ('reconcile','sending','submitted','rejected')),
  execution_id uuid unique, outcome text, duration numeric, answered boolean
);
-- The old slot was a boolean primary key. Existing rows count on their original IST date.
alter table tofu_private.attempt drop column if exists slot;
alter table tofu_private.attempt
  add column if not exists budget_day date generated always as
    ((created_at at time zone 'Asia/Kolkata')::date) stored,
  add column if not exists ordinal smallint not null default 1 check (ordinal between 1 and 10);
create unique index if not exists tofu_daily_slot on tofu_private.attempt (budget_day, ordinal);
create unique index if not exists tofu_task_once on tofu_private.attempt (task);
alter table tofu_private.pilot enable row level security;
alter table tofu_private.attempt enable row level security;
revoke all on tofu_private.pilot, tofu_private.attempt from public, anon, authenticated, service_role;
grant select, update on tofu_private.pilot to service_role;
grant select, insert, update on tofu_private.attempt to service_role;

create or replace function public.tofu_pilot_v2(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  s tofu_private.pilot%rowtype;
  a tofu_private.attempt%rowtype;
  op text := p->>'op';
  sid text := p->>'session';
  own text := p->>'owner';
  ms bigint;
  stamp timestamptz;
  today date;
  used integer;
begin
  -- The singleton lock serializes revocation, edits and claims across all functions.
  select * into strict s from tofu_private.pilot where slot for update;
  stamp := clock_timestamp();
  ms := floor(extract(epoch from stamp) * 1000)::bigint;
  today := (stamp at time zone 'Asia/Kolkata')::date;
  select count(*) into used from tofu_private.attempt where budget_day=today;
  if op = 'login' then
    if s.login_reset <= ms then s.logins := 0; s.login_reset := ms + 60000; end if;
    update tofu_private.pilot set logins=s.logins+1, login_reset=s.login_reset where slot;
    if s.logins >= 5 or sid is null or sid !~ '^[0-9a-f]{64}$' then return null; end if;
    update tofu_private.pilot set session_hash=sid, session_end=ms+3600000,
      grant_id=null, grant_start=null, grant_end=null, review=null, owner_hash=null where slot returning * into s;
  end if;
  if sid is null or sid is distinct from s.session_hash or coalesce(s.session_end,0)<=ms then return null; end if;
  if op = 'logout' then
    update tofu_private.pilot set session_hash=null, session_end=null, grant_id=null,
      grant_start=null, grant_end=null, review=null, owner_hash=null where slot;
    return 'true'::jsonb;
  end if;
  if op = 'withdraw' or coalesce(s.grant_end,ms+1)<=ms then
    update tofu_private.pilot set grant_id=null, grant_start=null, grant_end=null,
      review=null, owner_hash=null where slot returning * into s;
  end if;
  if op = 'consent' then
    if used>=10 or not s.enabled then return null; end if;
    update tofu_private.pilot set grant_id=gen_random_uuid(), grant_start=ms,
      grant_end=least(ms+900000,s.session_end,
        (extract(epoch from ((today+1)::timestamp at time zone 'Asia/Kolkata'))*1000)::bigint),
      review=null, owner_hash=null where slot returning * into s;
  end if;
  if s.review is not null and (s.review->>'expires')::bigint <= ms then
    update tofu_private.pilot set review=null,owner_hash=null where slot returning * into s;
  end if;
  if op in ('status','login','withdraw','consent','read') then
    return jsonb_build_object('expires',s.session_end,'enabled',s.enabled,'remaining',10-used,
      'grantId',s.grant_id,'start',s.grant_start,'end',s.grant_end,
      'review',case when op='read' and s.owner_hash=own then s.review end);
  end if;
  if own is null or own !~ '^[0-9a-f]{64}$' then return null; end if;
  if op in ('lookup','result') then
    select * into a from tofu_private.attempt where execution_id=(p->>'execution')::uuid;
    if not found or a.owner_hash<>own or a.session_hash<>sid or a.state<>'submitted'
       or a.execution_id is null or a.execution_id is distinct from (p->>'execution')::uuid then return null; end if;
    if op='lookup' then
      if s.lookup_reset<=ms then s.lookups:=0; s.lookup_reset:=ms+60000; end if;
      if s.lookups>=30 then return null; end if;
      update tofu_private.pilot set lookups=s.lookups+1,lookup_reset=s.lookup_reset where slot;
    elsif a.outcome is null and p->>'outcome' is not null then
      update tofu_private.attempt set outcome=p->>'outcome', duration=(p->>'duration')::numeric,
        answered=(p->>'answered')::boolean where dispatch_key=a.dispatch_key;
    end if;
    return 'true'::jsonb;
  end if;
  if op in ('verify','finish') then
    select * into a from tofu_private.attempt where dispatch_key=(p->>'key')::uuid;
    if not found then return null; end if;
  end if;
  if op='finish' then
    if a.state<>'sending' or a.session_hash<>sid or a.owner_hash<>own
       or a.dispatch_key is distinct from (p->>'key')::uuid then return null; end if;
    update tofu_private.attempt set state=case when p->>'execution' is null then 'rejected' else 'submitted' end,
      execution_id=(p->>'execution')::uuid where dispatch_key=a.dispatch_key;
    return 'true'::jsonb;
  end if;
  if (p->>'grantId')::uuid is distinct from s.grant_id then return null; end if;
  if op in ('open','save') then
    if op='save' and (s.owner_hash is distinct from own or s.review is null or
       s.review->>'ticket' is distinct from p->>'previous') then return null; end if;
    if pg_column_size(p)>256000 then return null; end if;
    update tofu_private.pilot set owner_hash=own, review=p->'review' where slot;
    return 'true'::jsonb;
  end if;
  if not s.enabled or s.grant_id is null or s.grant_start>ms or s.grant_end<=ms then return null; end if;
  if op='claim' then
    if used>=10 or s.owner_hash is distinct from own or s.review is null
       or s.review is distinct from p->'review' or (p->>'deadline')::bigint<=ms then return null; end if;
    insert into tofu_private.attempt(dispatch_key,task,revision,owner_hash,session_hash,grant_id,approval_hash,deadline,state,created_at,ordinal)
      values((p->>'key')::uuid,(s.review->>'task')::uuid,(s.review->>'revision')::integer,own,sid,s.grant_id,
        p->>'approval',least(ms+30000,(p->>'deadline')::bigint,(s.review->>'expires')::bigint,s.grant_end),'reconcile',stamp,used+1);
    update tofu_private.pilot set review=null,owner_hash=null where slot;
    return 'true'::jsonb;
  end if;
  if op='verify' and a.budget_day=today and s.review is null and a.state='reconcile' and a.deadline>ms and a.grant_id=s.grant_id
     and a.session_hash=sid and a.owner_hash=own and a.dispatch_key=(p->>'key')::uuid then
    update tofu_private.attempt set state='sending' where dispatch_key=a.dispatch_key;
    return 'true'::jsonb;
  end if;
  return null;
end $$;
revoke all on function public.tofu_pilot_v2(jsonb) from public, anon, authenticated;
grant execute on function public.tofu_pilot_v2(jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
