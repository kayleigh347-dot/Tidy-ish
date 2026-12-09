-- Additive, bounded household transfer. Old board remains authoritative until commit.
create table if not exists tidyish_sync.transfer_uploads (
  account_id uuid not null references auth.users(id) on delete cascade,
  household_id uuid not null references tidyish_sync.households(id) on delete cascade,
  operation_id uuid not null,
  operation_kind text not null check (operation_kind in ('save','restore')),
  expected_revision bigint not null,
  restore_epoch bigint not null,
  part_count integer not null check (part_count between 1 and 1024),
  parts jsonb not null default '{}'::jsonb,
  receipt jsonb,
  expires_at timestamptz not null default (now()+interval '2 hours'),
  primary key(account_id,household_id)
);
alter table tidyish_sync.transfer_uploads enable row level security;
revoke all on tidyish_sync.transfer_uploads from public,anon,authenticated;
create or replace function tidyish_sync.transfer(
 action text,p_house_id uuid,operation_id uuid default null,
 part_no integer default null,part_count integer default null,payload_part text default null,
 expected_revision bigint default null,restore_epoch bigint default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 h record;
 rev bigint;
 upload tidyish_sync.transfer_uploads%rowtype;
 content text;
 result jsonb;
 kind text;
 old_part text;
begin
 if actor is null then raise exception 'Sign in first' using errcode='42501'; end if;
 -- Membership is checked on every request, including receipt and read chunks.
 select house.*,r.revision as current_revision into h
 from tidyish_sync.households house
 join public.tidyish_household_revisions r on r.household_id=house.id
 join tidyish_sync.members m on m.household_id=house.id and m.account_id=actor
 where house.id=p_house_id;
 if not found then raise exception 'Household access required' using errcode='42501'; end if;
 rev:=h.current_revision;
 if action='read-info' then
  content:=h.payload::text;
  return jsonb_build_object('revision',rev,'restoreEpoch',h.restore_epoch,'restoreOperation',h.restore_operation,
   'characters',char_length(content),'parts',(char_length(content)+47999)/48000)
   || case when octet_length(content)<=192000 then jsonb_build_object('payload',h.payload) else '{}'::jsonb end;
 elsif action='read-part' then
  if expected_revision is distinct from rev or restore_epoch is distinct from h.restore_epoch then
   return jsonb_build_object('changed',true);
  end if;
  if part_no is null or part_no<0 or part_no>=1024 then raise exception 'Invalid read part' using errcode='22023'; end if;
  return jsonb_build_object('part',substring(h.payload::text from part_no*48000+1 for 48000));
 end if;
 if operation_id is null then raise exception 'Transfer ID required' using errcode='22023'; end if;
 if action in ('begin-save','begin-restore') then
  kind:=substring(action from 7);
  if kind='restore' and h.owner_id<>actor then raise exception 'Owner access required' using errcode='42501'; end if;
  if expected_revision is distinct from rev or restore_epoch is distinct from h.restore_epoch then return jsonb_build_object('changed',true); end if;
  if part_count is null or part_count not between 1 and 1024 then raise exception 'Invalid transfer size' using errcode='22023'; end if;
  insert into tidyish_sync.transfer_uploads(account_id,household_id,operation_id,operation_kind,expected_revision,restore_epoch,part_count)
  values(actor,p_house_id,transfer.operation_id,kind,transfer.expected_revision,transfer.restore_epoch,transfer.part_count)
  on conflict(account_id,household_id) do nothing;
  select * into upload from tidyish_sync.transfer_uploads u where u.account_id=actor and u.household_id=p_house_id for update;
  if upload.operation_id=operation_id then
   if upload.operation_kind<>kind or upload.expected_revision<>expected_revision or upload.restore_epoch<>restore_epoch or upload.part_count<>part_count then raise exception 'Transfer ID already used' using errcode='22023'; end if;
  else
   -- Starting another upload never modifies the authoritative board.
   update tidyish_sync.transfer_uploads u set operation_id=transfer.operation_id,operation_kind=kind,expected_revision=transfer.expected_revision,restore_epoch=transfer.restore_epoch,part_count=transfer.part_count,parts='{}'::jsonb,receipt=null,expires_at=now()+interval '2 hours' where u.account_id=actor and u.household_id=p_house_id;
  end if;
  return jsonb_build_object('ready',true);
 end if;
 select * into upload from tidyish_sync.transfer_uploads u where u.account_id=actor and u.household_id=p_house_id for update;
 if not found or upload.operation_id<>operation_id or upload.expires_at<now() then raise exception 'Transfer expired. Start again; saved data unchanged.' using errcode='22023'; end if;
 if upload.operation_kind='restore' and h.owner_id<>actor then raise exception 'Owner access required' using errcode='42501'; end if;
 if action='commit' and upload.receipt is not null then return upload.receipt; end if;
 if upload.expected_revision<>rev or upload.restore_epoch<>h.restore_epoch then return jsonb_build_object('changed',true); end if;
 if action='part' then
  if upload.receipt is not null then return jsonb_build_object('received',true); end if;
  if part_no is null or part_no<0 or part_no>=upload.part_count or payload_part is null or char_length(payload_part)>48000 or octet_length(payload_part)>192000 then raise exception 'Invalid transfer part' using errcode='22023'; end if;
  old_part:=upload.parts->>part_no::text;
  if old_part is not null and old_part<>payload_part then raise exception 'Transfer part differs from previous attempt' using errcode='22023'; end if;
  if old_part is null then
   if octet_length(upload.parts::text)+octet_length(payload_part)>67108864 then raise exception 'Transfer exceeds 64 MB' using errcode='22023'; end if;
   update tidyish_sync.transfer_uploads u set parts=jsonb_set(u.parts,array[part_no::text],to_jsonb(payload_part),true),expires_at=now()+interval '2 hours' where u.account_id=actor and u.household_id=p_house_id;
  end if;
  return jsonb_build_object('received',true);
 elsif action='commit' then
  select string_agg(upload.parts->>i::text,'' order by i) into content from generate_series(0,upload.part_count-1) i;
  if exists(select 1 from generate_series(0,upload.part_count-1) i where not upload.parts ? i::text) then raise exception 'Upload is incomplete; no data changed' using errcode='22023'; end if;
  -- Existing checked, transactional save/restore remains the sole board writer.
  result:=tidyish_sync.dispatch(upload.operation_kind,p_house_id,upload.expected_revision,content::jsonb,
   case when upload.operation_kind='restore' then operation_id::text else upload.restore_epoch::text end,null);
  update tidyish_sync.transfer_uploads u set receipt=result,parts='{}'::jsonb,expires_at=now()+interval '2 hours' where u.account_id=actor and u.household_id=p_house_id;
  return result;
 else raise exception 'Unknown transfer action' using errcode='22023';
 end if;
end;
$$;
revoke execute on function tidyish_sync.transfer(text,uuid,uuid,integer,integer,text,bigint,bigint) from public,anon,service_role;
grant execute on function tidyish_sync.transfer(text,uuid,uuid,integer,integer,text,bigint,bigint) to authenticated;
create or replace function public.tidyish_transfer_v1(
 action text,p_house_id uuid,operation_id uuid default null,part_no integer default null,
 part_count integer default null,payload_part text default null,expected_revision bigint default null,restore_epoch bigint default null
) returns jsonb language sql security invoker set search_path='' as $$
 select tidyish_sync.transfer(action,p_house_id,operation_id,part_no,part_count,payload_part,expected_revision,restore_epoch);
$$;
revoke execute on function public.tidyish_transfer_v1(text,uuid,uuid,integer,integer,text,bigint,bigint) from public,anon,service_role;
grant execute on function public.tidyish_transfer_v1(text,uuid,uuid,integer,integer,text,bigint,bigint) to authenticated;
