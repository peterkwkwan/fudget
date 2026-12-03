-- Allow sentinel category "Transfer" for type=transfer.
-- Transfer landed in 20261103140000 without updating is_system_category, so
-- sync inserts hit enforce_category_allowed and the app showed CATEGORY_FIX_COPY.

create or replace function public.is_system_category(p_type text, p_category text)
returns boolean
language sql
immutable
as $$
  select case
    when p_type = 'expense' then p_category in (
      'Groceries', 'Social Life', 'Pets', 'Transport', 'Household', 'Apparel',
      'Beauty', 'Health', 'Education', 'Gift', 'Other', 'Kids', 'Gaming',
      'Rent and Bills', 'Eating out', 'Vacation', 'Donation'
    )
    when p_type = 'income' then p_category in (
      'Salary', 'Freelance', 'Other income'
    )
    when p_type = 'transfer' then p_category = 'Transfer'
    else false
  end;
$$;

revoke all on function public.is_system_category(text, text) from public;
grant execute on function public.is_system_category(text, text) to authenticated;
