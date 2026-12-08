-- Pair category drill-down: itemized partner transactions for one category.
-- Same filters as stats_partner_category_total (partner profile timezone for
-- recurring visibility). Returns txn fields so Pair can list both partners'
-- rows; does not write partner data into SQLite.
-- Founder: paste in Dashboard → SQL, or `npx supabase db push --linked`

create or replace function public.stats_partner_category_transactions(
  p_type text,
  p_category text,
  p_start timestamptz,
  p_end timestamptz
)
returns table (
  id uuid,
  user_id uuid,
  amount numeric,
  type text,
  category text,
  note text,
  currency text,
  occurred_at timestamptz,
  recurring_series_id uuid,
  occurrence_key text,
  vehicle_id uuid,
  transfer_to_vehicle_id uuid,
  deleted_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_a uuid;
  v_b uuid;
  v_partner uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if p_type is null or p_type not in ('expense', 'income') then
    raise exception 'p_type must be expense or income';
  end if;
  if p_category is null or length(trim(p_category)) = 0 then
    raise exception 'p_category is required';
  end if;
  if p_start is null or p_end is null or p_end <= p_start then
    raise exception 'Invalid period bounds';
  end if;

  select member_a, member_b into v_a, v_b
  from public._partner_active_member_ids();

  if v_a is null or v_b is null then
    raise exception 'Not paired';
  end if;

  v_partner := case
    when auth.uid() = v_a then v_b
    else v_a
  end;

  return query
  select
    t.id,
    t.user_id,
    t.amount,
    t.type,
    t.category,
    t.note,
    t.currency,
    t.occurred_at,
    t.recurring_series_id,
    t.occurrence_key,
    t.vehicle_id,
    t.transfer_to_vehicle_id,
    t.deleted_at,
    t.created_at,
    t.updated_at
  from public.transactions t
  join public.profiles p on p.id = t.user_id
  where t.user_id = v_partner
    and t.deleted_at is null
    and t.type = p_type
    and t.category = p_category
    and t.occurred_at >= p_start
    and t.occurred_at < p_end
    and (
      t.recurring_series_id is null
      or (t.occurred_at at time zone coalesce(nullif(trim(p.timezone), ''), 'UTC'))::date
         <= (now() at time zone coalesce(nullif(trim(p.timezone), ''), 'UTC'))::date
    )
  order by t.occurred_at desc, t.created_at desc;
end;
$$;

comment on function public.stats_partner_category_transactions(text, text, timestamptz, timestamptz) is
  'Itemized partner transactions for one category in Pair Stats; online only, not mirrored to SQLite';

grant execute on function public.stats_partner_category_transactions(text, text, timestamptz, timestamptz)
  to authenticated;

revoke all on function public.stats_partner_category_transactions(text, text, timestamptz, timestamptz)
  from public;
