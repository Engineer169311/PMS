// Supabase Edge Function: lets an admin create an agent/owner account from the app.
// Deploy as "admin-create-user" and LEAVE "Verify JWT" switched ON (the function also checks the caller is an admin).
// No extra secrets needed: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data: u } = await sb.auth.getUser(token)
  if (!u?.user) return json({ error: 'Please sign in again.' }, 401)
  const { data: me } = await sb.from('profiles').select('role,active').eq('id', u.user.id).single()
  if (me?.role !== 'admin' || !me.active) return json({ error: 'Only admins can add users.' }, 403)

  const { name, email, password, role } = await req.json()
  if (!name || !email || !password || String(password).length < 8) return json({ error: 'Name, email and an 8+ character password are required.' }, 400)
  if (!['agent', 'owner', 'manager', 'buyer'].includes(role)) return json({ error: 'Invalid role.' }, 400)

  const { data, error } = await sb.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name },
  })
  if (error) return json({ error: error.message }, 400)

  // the sign-up trigger created a buyer profile; set the requested role
  await sb.from('profiles').update({ role }).eq('id', data.user.id)
  const { data: profile } = await sb.from('profiles').select('*').eq('id', data.user.id).single()
  return json({ profile })
})
