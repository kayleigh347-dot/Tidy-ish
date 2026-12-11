-- Supabase migration tidyish_recipient_hidden_gifts, applied 2026-12-11.
-- New secrets never enter the shared JSON board.
create table public.tidyish_private_gifts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references tidyish_sync.households(id) on delete cascade,
  recipient_account_id uuid not null,
  created_by uuid not null default auth.uid(),
  recipient_label text not null check (char_length(btrim(recipient_label)) between 1 and 100),
  occasion text not null check (occasion in ('christmas','birthday')),
  event_date date,
  check (occasion<>'christmas' or event_date is not null),
  occasion_id text check (occasion_id is null or char_length(occasion_id) between 1 and 200),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  price_pence bigint not null default 0 check (price_pence between 0 and 9007199254740991),
  status text not null default 'received' check (status in ('idea','ordered','received','wrapped')),
  no_wrapping boolean not null default false,
  link text not null default '' check (char_length(link)<=2000 and (link='' or link ~ '^https?://[^[:space:]]+$')),
  notes text not null default '' check (char_length(notes)<=4000),
  stage text not null default '' check (char_length(stage)<=100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision bigint not null default 1 check (revision>0),
  check (created_by<>recipient_account_id)
);
-- The recipient's account is immutable, even if its display name changes.
-- A removed member's former gifts are retained, but access is revoked.
create index tidyish_private_gifts_house_idx on public.tidyish_private_gifts(household_id);
alter table public.tidyish_private_gifts enable row level security;
revoke all on public.tidyish_private_gifts from public, anon, authenticated;
grant select, delete on public.tidyish_private_gifts to authenticated;
grant insert (id, household_id, recipient_account_id, recipient_label, occasion, event_date, occasion_id, title, price_pence, status, no_wrapping, link, notes, stage)
 on public.tidyish_private_gifts to authenticated;
grant update (recipient_label, occasion, event_date, occasion_id, title, price_pence, status, no_wrapping, link, notes, stage)
 on public.tidyish_private_gifts to authenticated;

create function tidyish_sync.can_create_private_gift(house uuid, recipient uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select auth.uid() is not null
 and recipient<>auth.uid()
 and exists (select 1 from tidyish_sync.members m where m.household_id=house and m.account_id=auth.uid())
 and exists (select 1 from tidyish_sync.members m where m.household_id=house and m.account_id=recipient);
$$;
revoke all on function tidyish_sync.can_create_private_gift(uuid,uuid) from public, anon, authenticated;
grant execute on function tidyish_sync.can_create_private_gift(uuid,uuid) to authenticated;

create policy gift_read on public.tidyish_private_gifts for select to authenticated
 using ((select auth.uid()) is not null and recipient_account_id<>(select auth.uid()) and tidyish_sync.is_member(household_id));
create policy gift_create on public.tidyish_private_gifts for insert to authenticated
 with check (created_by=(select auth.uid()) and tidyish_sync.can_create_private_gift(household_id,recipient_account_id));
create policy gift_edit on public.tidyish_private_gifts for update to authenticated
 using ((select auth.uid()) is not null and recipient_account_id<>(select auth.uid()) and tidyish_sync.is_member(household_id))
 with check ((select auth.uid()) is not null and recipient_account_id<>(select auth.uid()) and tidyish_sync.is_member(household_id));
create policy gift_remove on public.tidyish_private_gifts for delete to authenticated
 using ((select auth.uid()) is not null and recipient_account_id<>(select auth.uid()) and tidyish_sync.is_member(household_id));

create function tidyish_sync.advance_private_gift_revision()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
 new.revision:=old.revision+1;
 new.updated_at:=clock_timestamp();
 return new;
end;
$$;
revoke all on function tidyish_sync.advance_private_gift_revision() from public, anon, authenticated;
create trigger advance_private_gift_revision before update on public.tidyish_private_gifts
 for each row execute function tidyish_sync.advance_private_gift_revision();
