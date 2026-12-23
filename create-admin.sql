-- HOW TO GET AN ADMIN LOGIN (the Supabase version has no built-in demo accounts)
--
-- Step 1. Create the account. Either:
--   a) Supabase dashboard > Authentication > Users > "Add user" > "Create new user",
--      enter an email and password and tick "Auto Confirm User"; or
--   b) open the app, click "Create account" and sign up
--      (if you get "Email not confirmed", also run step 2b below).
--
-- Step 2. Run this file in SQL Editor (replace YOU@EXAMPLE.COM in the two places that use it).

-- 2a. Repair: give every existing sign-up a profile (needed if you signed up before schema.sql ran)
insert into profiles (id, name, email)
select id, coalesce(raw_user_meta_data->>'name', split_part(email,'@',1)), email
from auth.users
where id not in (select id from profiles);

-- 2b. Confirm the email, in case confirmation was required
update auth.users set email_confirmed_at = now()
where email = 'YOU@EXAMPLE.COM' and email_confirmed_at is null;

-- 2c. Make the account an admin
update profiles set role = 'admin', active = true where email = 'YOU@EXAMPLE.COM';

-- 2d. Check: your row should show role = admin and active = true
select email, role, active from profiles order by created_at;

-- Step 3. Sign in to the app with that email and password.
