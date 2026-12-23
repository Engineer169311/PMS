-- Run once in Supabase > SQL Editor.
-- Adds: saved backgrounds, owner reassignment history, and owner access to viewing requests on their own properties.

-- 1. each user's chosen background (users can already update their own row; role/active/email stay locked)
alter table profiles add column if not exists theme text;

-- 2. owner reassignment history (names are stored on the row so the log stays readable if accounts change)
create table property_owner_history (
  id bigint generated always as identity primary key,
  property_id bigint references properties(id) on delete cascade,
  old_owner_name text, new_owner_name text, changed_by_name text,
  changed_at timestamptz default now()
);
alter table property_owner_history enable row level security;
create policy oh_read on property_owner_history for select using (my_role() in ('admin','manager','agent'));

create function log_owner_change() returns trigger language plpgsql security definer set search_path=public as $$
declare oldn text; newn text; byn text;
begin
  if tg_op = 'INSERT' then
    if new.owner_id is null then return new; end if;
  else
    if new.owner_id is not distinct from old.owner_id then return new; end if;
    select name into oldn from profiles where id = old.owner_id;
  end if;
  select name into newn from profiles where id = new.owner_id;
  select name into byn  from profiles where id = auth.uid();
  insert into property_owner_history (property_id, old_owner_name, new_owner_name, changed_by_name)
  values (new.id, oldn, newn, byn);
  return new;
end $$;
create trigger trg_owner_history after insert or update on properties for each row execute function log_owner_change();

-- 3. owners can read viewing requests for their own properties (for the Weekly report page)
create policy b_owner_read on bookings for select using (
  my_role() = 'owner' and property_id in (select id from properties where owner_id = auth.uid()));
