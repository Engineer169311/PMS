-- Run once in Supabase > SQL Editor. Adds: notification bell, saved-search alerts, real dates for viewings (calendar).

alter table bookings add column if not exists starts_at timestamptz;
alter table saved_searches add column if not exists alerts boolean not null default true;

create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  title text not null, body text, link text,
  read boolean not null default false,
  created_at timestamptz default now()
);
create index on notifications (user_id, created_at desc);
alter table notifications enable row level security;
create policy n_read on notifications for select using (user_id = auth.uid());
create policy n_upd  on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy n_del  on notifications for delete using (user_id = auth.uid());
-- (no insert policy on purpose: only the triggers below and the edge function create notifications)

-- new viewing request -> notify the listing's owner and agent (or admins/managers if it has neither)
create function notify_booking_insert() returns trigger language plpgsql security definer set search_path=public as $$
declare uids uuid[];
begin
  select array_remove(array[owner_id, agent_id], null) into uids from properties where id = new.property_id;
  if uids is null or cardinality(uids) = 0 then
    select array_agg(id) into uids from profiles where role in ('admin','manager') and active;
  end if;
  insert into notifications (user_id, title, body, link)
  select unnest(uids), 'New viewing request',
         new.client_name || ' requested ' || new.property || ' (' || coalesce(new.slot,'') || ')', 'bookings';
  return new;
end $$;
create trigger trg_booking_insert after insert on bookings for each row execute function notify_booking_insert();

-- viewing approved or rescheduled -> notify the buyer
create function notify_booking_update() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.buyer_id is not null and (new.status is distinct from old.status or new.slot is distinct from old.slot) then
    insert into notifications (user_id, title, body, link)
    values (new.buyer_id,
            case when new.status = 'Active' then 'Viewing approved' else 'New time proposed' end,
            new.property || ' · ' || coalesce(new.slot,''), 'bookings');
  end if;
  return new;
end $$;
create trigger trg_booking_update after update on bookings for each row execute function notify_booking_update();
