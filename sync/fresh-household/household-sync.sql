begin;

create schema tidyish_sync;
revoke all on schema tidyish_sync from public, anon, authenticated, service_role;
grant usage on schema tidyish_sync to authenticated;

create table tidyish_sync.households (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  initial_payload_hash bytea not null,
  payload jsonb not null
);

create table tidyish_sync.members (
  household_id uuid references tidyish_sync.households(id) on delete cascade,
  account_id uuid references auth.users(id) on delete cascade,
  primary key (household_id, account_id)
);
create index on tidyish_sync.members (account_id);

create table tidyish_sync.invitations (
  household_id uuid primary key references tidyish_sync.households(id) on delete cascade,
  code_hash bytea not null unique,
  expires_at timestamptz not null
);

-- Postgres Changes carries only the revision. The board is read through the RPC.
create table public.tidyish_household_revisions (
  household_id uuid primary key references tidyish_sync.households(id) on delete cascade,
  revision bigint not null check (revision > 0)
);

alter table tidyish_sync.households enable row level security;
alter table tidyish_sync.members enable row level security;
alter table tidyish_sync.invitations enable row level security;
alter table public.tidyish_household_revisions enable row level security;
revoke all on all tables in schema tidyish_sync from public, anon, authenticated, service_role;
revoke all on public.tidyish_household_revisions from public, anon, authenticated, service_role;
grant select on public.tidyish_household_revisions to authenticated;

create function tidyish_sync.is_member(house uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from tidyish_sync.members m where m.household_id = house and m.account_id = auth.uid()
  );
$$;

create policy household_member_read on public.tidyish_household_revisions
  for select to authenticated using (tidyish_sync.is_member(household_id));
alter publication supabase_realtime add table public.tidyish_household_revisions;

create function tidyish_sync.household_name(board jsonb)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(row ->> 'text'), '')
  from jsonb_array_elements(coalesce(board -> 'settings', '[]'::jsonb)) as entry(row)
  where row ->> 'id' = 'tidy-html-household-name';
$$;

create function tidyish_sync.validate_board(board jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  collection text;
begin
  if jsonb_typeof(board) is distinct from 'object'
    or jsonb_typeof(board -> 'tasks') is distinct from 'array' then
    raise exception 'Invalid household board' using errcode = '22023';
  end if;
  foreach collection in array array['tasks','side','rooms','wins','settings','homeless','sideTabs'] loop
    if not board ? collection then continue; end if;
    if jsonb_typeof(board -> collection) is distinct from 'array' then
      raise exception 'Invalid household collection: %', collection using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements(board -> collection) as entry(row)
      group by row ->> 'id'
      having count(*) > 1 or bool_or(
        jsonb_typeof(row -> 'id') is distinct from 'string' or btrim(row ->> 'id') = ''
      )
    ) then
      raise exception 'Invalid or duplicate household record in %', collection using errcode = '22023';
    end if;
  end loop;
  if exists (
    select 1 from jsonb_array_elements(coalesce(board -> 'settings', '[]'::jsonb)) as entry(row)
    where row ->> 'id' like 'tidy-timing:%' or row ->> 'id' like 'tidy-taskdata-archive:%'
       or row ->> 'id' = 'tidy-html-household-name'
          and (jsonb_typeof(row -> 'text') is distinct from 'string' or char_length(btrim(row ->> 'text')) > 60)
  ) then
    raise exception 'Invalid or private household settings' using errcode = '22023';
  end if;
end;
$$;

create function tidyish_sync.dispatch(
  action text, p_house_id uuid, expected_revision bigint, new_payload jsonb,
  invite_code text, target_member uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  house uuid := p_house_id;
  old_board tidyish_sync.households%rowtype;
  payload_hash bytea;
  source_hash bytea;
  next_revision bigint;
  code text;
  board_result jsonb;
begin
  if account is null then raise exception 'Sign in first' using errcode = '42501'; end if;

  if action = 'list' then
    return jsonb_build_object(
      'houses', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', h.id, 'ownerId', h.owner_id, 'label', coalesce(tidyish_sync.household_name(h.payload), 'Household')
        ) order by tidyish_sync.household_name(h.payload), h.id)
        from tidyish_sync.households h join tidyish_sync.members m on m.household_id = h.id
        where m.account_id = account
      ), '[]'::jsonb),
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', person.account_id, 'houseId', person.household_id, 'email', u.email
        ) order by person.household_id, u.email)
        from tidyish_sync.members person
        join tidyish_sync.members mine on mine.household_id = person.household_id and mine.account_id = account
        join auth.users u on u.id = person.account_id
        where person.account_id <> account
      ), '[]'::jsonb)
    );
  end if;

  if action = 'create' then
    if house is null then raise exception 'Household ID required' using errcode = '22023'; end if;
    perform tidyish_sync.validate_board(new_payload);
    payload_hash := sha256(convert_to(new_payload::text, 'UTF8'));
    insert into tidyish_sync.households (id, owner_id, initial_payload_hash, payload)
    values (house, account, payload_hash, new_payload) on conflict (id) do nothing;
    if found then
      insert into tidyish_sync.members values (house, account);
      insert into public.tidyish_household_revisions values (house, 1);
    elsif not exists (
      select 1 from tidyish_sync.households h
      where h.id = house and h.owner_id = account and h.initial_payload_hash = payload_hash
    ) then
      raise exception 'Household ID unavailable' using errcode = '42501';
    end if;
    return jsonb_build_object('houseId', house, 'revision', 1);
  end if;

  if action = 'join' then
    if invite_code is null or char_length(invite_code) > 64 then
      raise exception 'Invite expired or invalid' using errcode = '22023';
    end if;
    source_hash := sha256(convert_to(btrim(invite_code), 'UTF8'));
    select i.household_id into house from tidyish_sync.invitations i where i.code_hash = source_hash;
    perform 1 from tidyish_sync.households h where h.id = house for update;
    delete from tidyish_sync.invitations i
    where i.household_id = house and i.code_hash = source_hash and i.expires_at > clock_timestamp();
    if not found then raise exception 'Invite expired or invalid' using errcode = '22023'; end if;
    insert into tidyish_sync.members values (house, account) on conflict do nothing;
    return jsonb_build_object('houseId', house);
  end if;

  if action = 'read' then
      select jsonb_build_object('payload', h.payload, 'revision', r.revision) into board_result
      from tidyish_sync.households h join public.tidyish_household_revisions r on r.household_id = h.id
      join tidyish_sync.members m on m.household_id = h.id and m.account_id = account
      where h.id = house;
    if not found then raise exception 'Household access required' using errcode = '42501'; end if;
    return board_result;
  end if;

  -- Serialize every board or membership change for this household.
  select h.* into old_board from tidyish_sync.households h where h.id = house for update;
  if not found or not tidyish_sync.is_member(house) then
    raise exception 'Household access required' using errcode = '42501';
  end if;

  if action = 'save' then
    select r.revision into next_revision from public.tidyish_household_revisions r where r.household_id = house;
    if expected_revision is distinct from next_revision then return jsonb_build_object('saved', false); end if;
    perform tidyish_sync.validate_board(new_payload);
    if old_board.owner_id <> account and
       tidyish_sync.household_name(old_board.payload) is distinct from tidyish_sync.household_name(new_payload) then
      raise exception 'Only the household owner can rename it' using errcode = '42501';
    end if;
    update tidyish_sync.households h set payload = new_payload where h.id = house;
    update public.tidyish_household_revisions r set revision = next_revision + 1 where r.household_id = house;
    return jsonb_build_object('saved', true, 'revision', next_revision + 1);
  end if;

  if old_board.owner_id <> account then
    raise exception 'Household owner access required' using errcode = '42501';
  end if;
  case action
    when 'invite' then
      code := gen_random_uuid()::text;
      insert into tidyish_sync.invitations (household_id, code_hash, expires_at)
      values (house, sha256(convert_to(code, 'UTF8')), clock_timestamp() + interval '24 hours')
      on conflict (household_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at;
      return jsonb_build_object('code', code);
    when 'cancel-invite' then
      delete from tidyish_sync.invitations i where i.household_id = house;
    when 'remove-member' then
      if target_member = account then raise exception 'The owner cannot be removed' using errcode = '22023'; end if;
      delete from tidyish_sync.members m where m.household_id = house and m.account_id = target_member;
    else
      raise exception 'Unknown household action' using errcode = '22023';
  end case;
  return '{}'::jsonb;
end;
$$;

create function public.tidyish_household_v2(
  action text, p_house_id uuid default null, expected_revision bigint default null,
  new_payload jsonb default null, invite_code text default null, target_member uuid default null
)
returns jsonb language sql security invoker set search_path = '' as $$
  select tidyish_sync.dispatch(action, p_house_id, expected_revision, new_payload, invite_code, target_member);
$$;

revoke execute on all functions in schema tidyish_sync from public, anon, authenticated, service_role;
grant execute on function tidyish_sync.is_member(uuid),
  tidyish_sync.dispatch(text, uuid, bigint, jsonb, text, uuid) to authenticated;
revoke execute on function public.tidyish_household_v2(text, uuid, bigint, jsonb, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.tidyish_household_v2(text, uuid, bigint, jsonb, text, uuid) to authenticated;

commit;
