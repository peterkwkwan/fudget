-- Keep planner_goal_vehicles free of stale links to soft-deleted vehicles or
-- ended partner links. Without this, editing a goal tries to re-link a vehicle
-- that no longer satisfies planner_goal_vehicles INSERT RLS.
-- Founder: paste in Dashboard → SQL or run `npx supabase db push --linked`.

-- ---------------------------------------------------------------------------
-- 1. Remove any existing stale links (deleted goal/vehicle or ended pair)
-- ---------------------------------------------------------------------------
delete from public.planner_goal_vehicles gv
where not exists (
  select 1
  from public.planner_goals g
  where g.id = gv.goal_id
    and g.user_id = gv.user_id
    and g.deleted_at is null
)
or not exists (
  select 1
  from public.planner_vehicles v
  where v.id = gv.vehicle_id
    and v.deleted_at is null
    and (
      v.user_id = gv.user_id
      or exists (
        select 1
        from public.partner_links pl
        where pl.status = 'active'
          and (
            (pl.user_a = gv.user_id and pl.user_b = v.user_id)
            or (pl.user_b = gv.user_id and pl.user_a = v.user_id)
          )
      )
    )
);

-- ---------------------------------------------------------------------------
-- 2. Clean up own + partner goal links when a vehicle is soft-deleted
-- ---------------------------------------------------------------------------
create or replace function public.planner_cleanup_links_on_vehicle_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    delete from public.planner_goal_vehicles
    where vehicle_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists planner_vehicles_cleanup_goal_links
  on public.planner_vehicles;
create trigger planner_vehicles_cleanup_goal_links
  after update of deleted_at on public.planner_vehicles
  for each row
  execute function public.planner_cleanup_links_on_vehicle_delete();

-- ---------------------------------------------------------------------------
-- 3. Clean up cross-user goal links when an active partner link ends
-- ---------------------------------------------------------------------------
create or replace function public.planner_cleanup_partner_goal_links_on_unlink()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'active'
     and new.status <> 'active'
     and old.user_a is not null
     and old.user_b is not null then
    delete from public.planner_goal_vehicles gv
    using public.planner_vehicles v
    where v.id = gv.vehicle_id
      and (
        (gv.user_id = old.user_a and v.user_id = old.user_b)
        or (gv.user_id = old.user_b and v.user_id = old.user_a)
      );
  end if;
  return new;
end;
$$;

drop trigger if exists partner_links_cleanup_goal_links
  on public.partner_links;
create trigger partner_links_cleanup_goal_links
  after update of status on public.partner_links
  for each row
  execute function public.planner_cleanup_partner_goal_links_on_unlink();
