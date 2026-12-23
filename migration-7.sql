-- Run once in Supabase > SQL Editor.
-- Adds: email-summary opt-out (agents and owners) and viewing length (for the day view).

alter table profiles add column if not exists digest boolean not null default true;
alter table bookings add column if not exists duration_min int not null default 30 check (duration_min between 15 and 240);

-- users may update their own profile row, but the trigger below stops anyone except an admin
-- from changing their role, active flag or email
create policy p_self_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());

create function lock_profile_fields() returns trigger language plpgsql security definer set search_path=public as $$
begin
  -- auth.uid() is null in the SQL Editor and for service-role code, so those stay unrestricted
  if auth.uid() is not null and my_role() is distinct from 'admin' then
    new.role := old.role; new.active := old.active; new.email := old.email;
  end if;
  return new;
end $$;
create trigger trg_lock_profile_fields before update on profiles for each row execute function lock_profile_fields();
