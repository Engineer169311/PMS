-- Run once in Supabase > SQL Editor. Realtime notifications + clearer wording when a viewing is rescheduled.

-- send new notifications to the browser instantly (Realtime respects the row-level rules: users only receive their own)
alter publication supabase_realtime add table notifications;

create or replace function notify_booking_update() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.buyer_id is not null and (new.status is distinct from old.status or new.slot is distinct from old.slot) then
    insert into notifications (user_id, title, body, link)
    values (new.buyer_id,
            case when new.status = 'Active' and old.status = 'Active' then 'Viewing rescheduled'
                 when new.status = 'Active' then 'Viewing approved'
                 else 'New time proposed' end,
            new.property || ' · ' || coalesce(new.slot,''), 'bookings');
  end if;
  return new;
end $$;
