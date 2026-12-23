// Supabase Edge Function: emails each active agent a morning summary.
// Deploy as "daily-digest" (turn off "Verify JWT"). Secrets: RESEND_API_KEY, FROM_EMAIL, WEBHOOK_SECRET,
// and optionally DIGEST_TZ (e.g. Africa/Harare; defaults to UTC) so "today" is the agent's local day.
// Then run schedule-digest.sql to call it every morning.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c])

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('Unauthorized', { status: 401 })
  }
  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('FROM_EMAIL')
  if (!key || !from) return new Response('Email is not configured', { status: 500 })
  const tz = Deno.env.get('DIGEST_TZ') || 'UTC'
  const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: tz })
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })
  const today = day(new Date())

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: agents } = await sb.from('profiles').select('id,name,email').eq('role', 'agent').eq('active', true).eq('digest', true)
  if (!agents?.length) return new Response('no agents')
  const ids = agents.map((a) => a.id)

  const from1 = new Date(Date.now() - 864e5).toISOString(), to1 = new Date(Date.now() + 2 * 864e5).toISOString()
  const [{ data: props }, { data: active }, { data: pending }, { data: leads }] = await Promise.all([
    sb.from('properties').select('id,agent_id').in('agent_id', ids),
    sb.from('bookings').select('property,client_name,property_id,starts_at').eq('status', 'Active').gte('starts_at', from1).lte('starts_at', to1),
    sb.from('bookings').select('property_id').eq('status', 'Pending'),
    sb.from('leads').select('agent_id').eq('stage', 'New').in('agent_id', ids),
  ])

  let sent = 0
  for (const a of agents) {
    if (!a.email) continue
    const mine = new Set((props ?? []).filter((p) => p.agent_id === a.id).map((p) => p.id))
    const todays = (active ?? []).filter((b) => mine.has(b.property_id) && day(new Date(b.starts_at)) === today)
      .sort((x, y) => +new Date(x.starts_at) - +new Date(y.starts_at))
    const pend = (pending ?? []).filter((b) => mine.has(b.property_id)).length
    const newLeads = (leads ?? []).filter((l) => l.agent_id === a.id).length
    if (!todays.length && !pend && !newLeads) continue

    const html = `<p>Good morning ${esc(a.name)},</p>
      <p><b>Today's viewings (${todays.length})</b></p>
      ${todays.length ? '<ul>' + todays.map((b) => `<li>${esc(time(b.starts_at))} &ndash; ${esc(b.property)} (${esc(b.client_name)})</li>`).join('') + '</ul>' : '<p>None scheduled.</p>'}
      <p>Viewing requests waiting for approval: <b>${pend}</b><br>New leads to contact: <b>${newLeads}</b></p>
      <p>Open EasyProperty to take action.</p><p style="color:#6B7280;font-size:12px">To stop these emails, untick &ldquo;Email summaries&rdquo; at the bottom of the sidebar in the app.</p>`
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [a.email], subject: `Your day: ${todays.length} viewing(s), ${pend} pending`, html }),
    })
    if (res.ok) sent++
  }
  return new Response(JSON.stringify({ agents: agents.length, emailed: sent }))
})
