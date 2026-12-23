-- Run once in Supabase > SQL Editor. Adds agent names to properties (visible to every role).

alter table properties add column if not exists agent_name text;

create function set_agent_name() returns trigger language plpgsql security definer set search_path=public as $$
begin
  new.agent_name := (select name from profiles where id = new.agent_id);
  return new;
end $$;
create trigger trg_agent_name before insert or update of agent_id on properties
  for each row execute function set_agent_name();

-- keep the name in step if an agent's profile name changes
create function sync_agent_name() returns trigger language plpgsql security definer set search_path=public as $$
begin
  update properties set agent_name = new.name where agent_id = new.id;
  return new;
end $$;
create trigger trg_sync_agent_name after update of name on profiles
  for each row execute function sync_agent_name();

-- fill in names for existing listings
update properties p set agent_name = (select name from profiles where id = p.agent_id) where agent_id is not null;
