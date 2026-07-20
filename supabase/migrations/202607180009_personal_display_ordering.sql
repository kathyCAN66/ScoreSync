-- Personal display order is deliberately separate from shared set-list order.
create table if not exists public.user_display_orders (
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_type text not null check (item_type in ('ensemble', 'concert', 'piece')),
  parent_id uuid,
  item_id uuid not null,
  position integer not null check (position >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);
create index if not exists user_display_orders_scope_idx on public.user_display_orders (user_id, item_type, parent_id, position);
alter table public.user_display_orders enable row level security;
grant select, insert, update, delete on public.user_display_orders to authenticated;

create or replace function public.can_store_display_order(target_type text, target_parent uuid, target_item uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case target_type
    when 'ensemble' then exists (select 1 from public.ensembles e where e.id = target_item and e.archived_at is null and public.is_ensemble_member(e.id))
    when 'concert' then exists (select 1 from public.concerts c join public.ensembles e on e.id = c.ensemble_id where c.id = target_item and c.ensemble_id = target_parent and c.archived_at is null and e.archived_at is null and public.can_access_concert(c.id))
    when 'piece' then exists (select 1 from public.pieces p join public.concerts c on c.id = p.concert_id join public.ensembles e on e.id = c.ensemble_id where p.id = target_item and p.concert_id = target_parent and c.archived_at is null and e.archived_at is null and public.can_access_concert(c.id))
    else false end;
$$;
drop policy if exists "users store only accessible active display order" on public.user_display_orders;
create policy "users store only accessible active display order" on public.user_display_orders
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.can_store_display_order(item_type, parent_id, item_id));
