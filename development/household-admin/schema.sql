-- Additive membership role; existing members are not promoted.
alter table tidyish_sync.members add column is_admin boolean not null default false;
CREATE OR REPLACE FUNCTION tidyish_sync.dispatch(action text, p_house_id uuid, expected_revision bigint, new_payload jsonb, invite_code text, target_member uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  account uuid := auth.uid();
  house uuid := p_house_id;
  old_board tidyish_sync.households%rowtype;
  payload_hash bytea;
  source_hash bytea;
  next_revision bigint;
  code text;
  board_result jsonb;
  operation uuid;
  recovery tidyish_sync.restore_recovery%rowtype;
  is_admin boolean := false;
begin
  if account is null then raise exception 'Sign in first' using errcode = '42501'; end if;

  if action = 'list' then
    return jsonb_build_object(
      'houses', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', h.id, 'ownerId', h.owner_id, 'isAdmin', m.is_admin, 'label', coalesce(tidyish_sync.household_name(h.payload), 'Household')
        ) order by tidyish_sync.household_name(h.payload), h.id)
        from tidyish_sync.households h join tidyish_sync.members m on m.household_id = h.id
        where m.account_id = account
      ), '[]'::jsonb),
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', person.account_id, 'houseId', person.household_id, 'email', u.email, 'isAdmin', person.is_admin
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
      insert into tidyish_sync.members(household_id,account_id) values (house, account);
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
    insert into tidyish_sync.members(household_id,account_id) values (house, account) on conflict do nothing;
    return jsonb_build_object('houseId', house);
  end if;

  if action = 'read' then
      select jsonb_build_object('payload', h.payload, 'revision', r.revision, 'restoreEpoch', h.restore_epoch, 'restoreOperation', h.restore_operation) into board_result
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

  select m.is_admin into is_admin from tidyish_sync.members m where m.household_id=house and m.account_id=account;

  if action in ('grant-admin','revoke-admin') then
    if old_board.owner_id <> account then raise exception 'Only the household owner can change admin privileges' using errcode='42501'; end if;
    if target_member is null or target_member=old_board.owner_id then raise exception 'Choose a non-owner household member' using errcode='22023'; end if;
    update tidyish_sync.members m set is_admin=(action='grant-admin') where m.household_id=house and m.account_id=target_member;
    if not found then raise exception 'Household member not found' using errcode='22023'; end if;
    if action='revoke-admin' then delete from tidyish_sync.invitations i where i.household_id=house; end if;
    return jsonb_build_object('memberId',target_member,'isAdmin',action='grant-admin');
  end if;

  -- Name-only compare-and-set avoids a rejected local rename poisoning later board sync.
  if action = 'rename-household' then
    if old_board.owner_id<>account and not is_admin then raise exception 'Household admin access required' using errcode='42501'; end if;
    if jsonb_typeof(new_payload->'name') is distinct from 'string' or char_length(btrim(new_payload->>'name')) not between 1 and 60 then raise exception 'Invalid household name' using errcode='22023'; end if;
    if coalesce(tidyish_sync.household_name(old_board.payload),'Household') is distinct from new_payload->>'previousName' then return jsonb_build_object('renamed',false); end if;
    code:=btrim(new_payload->>'name');
    if tidyish_sync.household_name(old_board.payload) is distinct from code then
      update tidyish_sync.households h set payload=jsonb_set(old_board.payload,'{settings}',coalesce((select jsonb_agg(row) from jsonb_array_elements(coalesce(old_board.payload->'settings','[]'::jsonb)) as entry(row) where row->>'id' is distinct from 'tidy-html-household-name'),'[]'::jsonb)||jsonb_build_array(jsonb_build_object('id','tidy-html-household-name','text',code)),true) where h.id=house;
      update public.tidyish_household_revisions r set revision=r.revision+1 where r.household_id=house;
    end if;
    return jsonb_build_object('renamed',true,'label',code);
  end if;

  if action = 'save' then
    -- Before the first restore, older clients keep working as before.
    -- Afterwards even a stale client which has just fetched a new revision
    -- cannot upload a pre-restore merge. The new client supplies its own epoch.
    if (old_board.restore_epoch <> 0 or invite_code is not null)
       and invite_code is distinct from old_board.restore_epoch::text then
      raise exception 'Household restored. Refresh the app and reopen the household before syncing.' using errcode = '22023';
    end if;
    select r.revision into next_revision from public.tidyish_household_revisions r where r.household_id = house;
    if expected_revision is distinct from next_revision then return jsonb_build_object('saved', false); end if;
    perform tidyish_sync.validate_board(new_payload);
    if old_board.owner_id <> account and not is_admin and
       tidyish_sync.household_name(old_board.payload) is distinct from tidyish_sync.household_name(new_payload) then
      raise exception 'Only the household owner or an admin can rename it' using errcode = '42501';
    end if;
    update tidyish_sync.households h set payload = new_payload where h.id = house;
    update public.tidyish_household_revisions r set revision = next_revision + 1 where r.household_id = house;
    return jsonb_build_object('saved', true, 'revision', next_revision + 1);
  end if;

  if old_board.owner_id <> account and not (is_admin and action in ('invite','cancel-invite','remove-member')) then
    raise exception 'Household owner access required' using errcode = '42501';
  end if;
  if action = 'restore-copy' then
    select * into recovery from tidyish_sync.restore_recovery r where r.household_id = house;
    if not found then return jsonb_build_object('available', false); end if;
    return jsonb_build_object('available', true, 'payload', recovery.previous_payload,
      'revision', recovery.previous_revision, 'operation', recovery.operation_id);
  end if;

  if action in ('restore', 'restore-previous') then
    if invite_code is null then raise exception 'Restore operation ID required' using errcode = '22023'; end if;
    operation := invite_code::uuid;
    select r.revision into next_revision from public.tidyish_household_revisions r where r.household_id = house;
    select * into recovery from tidyish_sync.restore_recovery r where r.household_id = house;
    -- A lost reply can be checked without repeating the destructive action.
    -- Restore-previous reuses the prior payload held by the database, not a
    -- client projection. The operation receipt is checked before retrieving it.
    if found and recovery.operation_id = operation then
      if recovery.operation_action is distinct from action or
         (action = 'restore' and recovery.applied_hash is distinct from sha256(convert_to(new_payload::text,'UTF8'))) then
        raise exception 'Restore operation ID already used' using errcode = '22023';
      end if;
      return jsonb_build_object('restored', true, 'revision', recovery.applied_revision, 'restoreEpoch', old_board.restore_epoch);
    end if;
    if expected_revision is distinct from next_revision then
      return jsonb_build_object('restored', false);
    end if;
    if action = 'restore-previous' then
      if recovery.previous_payload is null then raise exception 'No previous household snapshot' using errcode = '22023'; end if;
      new_payload := jsonb_set(recovery.previous_payload, '{settings}',
        coalesce((select jsonb_agg(row) from jsonb_array_elements(coalesce(recovery.previous_payload->'settings','[]'::jsonb)) as entry(row)
          where row->>'id' is distinct from 'tidy-html-household-name'),'[]'::jsonb)
        || coalesce((select jsonb_agg(row) from jsonb_array_elements(coalesce(old_board.payload->'settings','[]'::jsonb)) as entry(row)
          where row->>'id' = 'tidy-html-household-name'),'[]'::jsonb), true);
    end if;
    perform tidyish_sync.validate_board(new_payload);
    -- Preserve the selected household name as well as its membership and invites.
    if tidyish_sync.household_name(old_board.payload) is distinct from tidyish_sync.household_name(new_payload) then
      raise exception 'Household name must not change during restore' using errcode = '22023';
    end if;
    payload_hash := sha256(convert_to(new_payload::text,'UTF8'));
    insert into tidyish_sync.restore_recovery (household_id, operation_id, operation_action, previous_payload, previous_revision, applied_revision, applied_hash)
      values (house, operation, action, old_board.payload, next_revision, next_revision + 1, payload_hash)
      on conflict (household_id) do update set operation_id=excluded.operation_id, operation_action=excluded.operation_action,
        previous_payload=excluded.previous_payload, previous_revision=excluded.previous_revision,
        applied_revision=excluded.applied_revision, applied_hash=excluded.applied_hash;
    update tidyish_sync.households h set payload=new_payload, restore_epoch=h.restore_epoch+1, restore_operation=operation where h.id=house;
    update public.tidyish_household_revisions r set revision=next_revision+1 where r.household_id=house;
    return jsonb_build_object('restored', true, 'revision', next_revision+1, 'restoreEpoch', old_board.restore_epoch+1);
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
      if target_member is null or target_member=old_board.owner_id or target_member=account then raise exception 'Owner or current account cannot be removed here' using errcode='22023'; end if;
      if old_board.owner_id<>account and exists(select 1 from tidyish_sync.members m where m.household_id=house and m.account_id=target_member and m.is_admin) then raise exception 'Only the owner can remove another admin' using errcode='42501'; end if;
      if exists(select 1 from tidyish_sync.members m where m.household_id=house and m.account_id=target_member and m.is_admin) then delete from tidyish_sync.invitations i where i.household_id=house; end if;
      delete from tidyish_sync.members m where m.household_id = house and m.account_id = target_member;
    else
      raise exception 'Unknown household action' using errcode = '22023';
  end case;
  return '{}'::jsonb;
end;
$function$;
