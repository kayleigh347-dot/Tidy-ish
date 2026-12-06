-- Apply after household-sync.sql, before the web client shares timing records.
-- The existing member-checked RPC stores these rows with the rest of the board.
begin;

create or replace function tidyish_sync.validate_board(board jsonb)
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
    where case
      when row ->> 'id' like 'tidy-timing:%' then
        jsonb_typeof(row #> '{timing,id}') is distinct from 'string'
          or btrim(row #>> '{timing,id}') = ''
          or (row ->> 'id') is distinct from ('tidy-timing:' || (row #>> '{timing,id}'))
      when row ->> 'id' like 'tidy-taskdata-archive:%' then
        jsonb_typeof(row #> '{archive,id}') is distinct from 'string'
          or btrim(row #>> '{archive,id}') = ''
          or (row ->> 'id') is distinct from ('tidy-taskdata-archive:' || (row #>> '{archive,id}'))
      when row ->> 'id' = 'tidy-html-household-name' then
        jsonb_typeof(row -> 'text') is distinct from 'string' or char_length(btrim(row ->> 'text')) > 60
      else false
    end
  ) then
    raise exception 'Invalid household settings' using errcode = '22023';
  end if;
end;
$$;

commit;
