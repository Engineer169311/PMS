// Supabase Edge Function: emails the listing's owner and agent when a viewing is requested.
// Deploy as a function named "notify-viewing" (paste this as its index.ts).
// Secrets needed: RESEND_API_KEY, FROM_EMAIL, WEBHOOK_SECRET  (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c])

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('Unauthorized', { status: 401 })
  }
  const { type, record } = await req.json()
  if (type !== 'INSERT' || !record) return new Response('ignored')

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  let ids: string[] = []
  if (record.property_id) {
    const { data: prop } = await sb.from('properties').select('owner_id,agent_id').eq('id', record.property_id).maybeSingle()
    ids = [prop?.owner_id, prop?.agent_id].filter(Boolean)
  }
  let emails: string[] = []
  if (ids.length) {
    const { data } = await sb.from('profiles').select('email').in('id', ids).eq('active', true)
    emails = (data ?? []).map((p) => p.email).filter(Boolean)
  }
  if (!emails.length) { // no owner or agent on the listing: fall back to managers and admins
    const { data } = await sb.from('profiles').select('email').in('role', ['admin', 'manager']).eq('active', true)
    emails = (data ?? []).map((p) => p.email).filter(Boolean)
  }
  if (!emails.length) return new Response('no recipients')

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('FROM_EMAIL'),
      to: [...new Set(emails)],
      subject: `New viewing request: ${record.property ?? 'a property'}`,
      html: `<p><b>${esc(record.client_name)}</b> requested a viewing of <b>${esc(record.property)}</b>.</p>
             <p>Preferred time: ${esc(record.slot)}</p><p>Open EasyProperty &rarr; Bookings to approve or propose a new time.</p>`,
    }),
  })
  return new Response(await res.text(), { status: res.ok ? 200 : 502 })
})
