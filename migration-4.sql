-- Run once in Supabase > SQL Editor. Adds: owner editing, viewing-request notifications support, saved searches.

-- 1. Owners can edit details of their own listings (but not status, owner or agent)
create policy pr_owner_upd on properties for update
  using (my_role()='owner' and owner_id=auth.uid())
  with check (my_role()='owner' and owner_id=auth.uid());

create function lock_owner_fields() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if my_role()='owner' then
    new.owner_id := old.owner_id; new.agent_id := old.agent_id; new.status := old.status;
  end if;
  return new;
end $$;
create trigger trg_lock_owner_fields before update on properties for each row execute function lock_owner_fields();

-- owners may upload/remove photos only inside their own storage folder
create policy img_owner_ins on storage.objects for insert
  with check (bucket_id='property-images' and my_role()='owner' and (storage.foldername(name))[1]=auth.uid()::text);
create policy img_owner_del on storage.objects for delete
  using (bucket_id='property-images' and my_role()='owner' and (storage.foldername(name))[1]=auth.uid()::text);

-- 2. Link viewing requests to the property (used by the email function)
alter table bookings add column if not exists property_id bigint references properties(id) on delete set null;

-- 3. Saved searches
create table saved_searches (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  name text not null,
  filters jsonb not null default '{}',
  created_at timestamptz default now()
);
alter table saved_searches enable row level security;
create policy ss_own on saved_searches for all using (user_id=auth.uid()) with check (user_id=auth.uid());
