-- Run once in Supabase > SQL Editor. Lets agents see owner profiles so they can reassign a listing's owner.
drop policy if exists p_read on profiles;
create policy p_read on profiles for select using (
  id = auth.uid()
  or my_role() in ('admin','manager')
  or (role in ('buyer','owner') and my_role() = 'agent'));
