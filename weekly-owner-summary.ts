// Supabase Edge Function: emails each active owner a weekly summary of their portfolio.
// Deploy as "weekly-owner-summary" (turn off "Verify JWT"). Same secrets as daily-digest
// (RESEND_API_KEY, FROM_EMAIL, WEBHOOK_SECRET, optional DIGEST_TZ). Schedule it with schedule-weekly.sql.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c])
const usd = (n: unknown) => '$' + Number(n ?? 0).toLocaleString('en-US')

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('Unauthorized', { status: 401 })
  }
  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('FROM_EMAIL')
  if (!key || !from) return new Response('Email is not configured', { status: 500 })
  const tz = Deno.env.get('DIGEST_TZ') || 'UTC'
  const when = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: owners } = await sb.from('profiles').select('id,name,email').eq('role', 'owner').eq('active', true).eq('digest', true)
  if (!owners?.length) return new Response('no owners')
  const ids = owners.map((o) => o.id)

  const now = Date.now(), weekAgo = new Date(now - 7 * 864e5).toISOString()
  const [{ data: props }, { data: requests }, { data: upcoming }, { data: tx }] = await Promise.all([
    sb.from('properties').select('id,name,status,price,owner_id').in('owner_id', ids),
    sb.from('bookings').select('property_id,property,client_name').gte('created_at', weekAgo),
    sb.from('bookings').select('property_id,property,client_name,starts_at').eq('status', 'Active')
      .gte('starts_at', new Date(now).toISOString()).lte('starts_at', new Date(now + 7 * 864e5).toISOString()),
    sb.from('transactions').select('owner_id,property,amount,status').gte('created_at', weekAgo).in('owner_id', ids),
  ])

  let sent = 0
  for (const o of owners) {
    if (!o.email) continue
    const mine = (props ?? []).filter((p) => p.owner_id === o.id)
    if (!mine.length) continue
    const pid = new Set(mine.map((p) => p.id))
    const count = (s: string) => mine.filter((p) => p.status === s).length
    const reqs = (requests ?? []).filter((b) => pid.has(b.property_id))
    const up = (upcoming ?? []).filter((b) => pid.has(b.property_id)).sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at))
    const txs = (tx ?? []).filter((t) => t.owner_id === o.id)

    const html = `<p>Hello ${esc(o.name)}, here is your weekly property summary.</p>
      <p><b>Your portfolio</b><br>${mine.length} properties (${count('Active')} active, ${count('Pending')} pending, ${count('Sold')} sold) &middot; total value ${usd(mine.reduce((s, p) => s + Number(p.price), 0))}</p>
      <p><b>Viewing requests this week: ${reqs.length}</b></p>
      ${reqs.length ? '<ul>' + reqs.map((b) => `<li>${esc(b.property)} &ndash; ${esc(b.client_name)}</li>`).join('') + '</ul>' : ''}
      <p><b>Approved viewings in the next 7 days: ${up.length}</b></p>
      ${up.length ? '<ul>' + up.map((b) => `<li>${esc(when(b.starts_at))} &ndash; ${esc(b.property)} (${esc(b.client_name)})</li>`).join('') + '</ul>' : ''}
      <p><b>Transactions this week: ${txs.length}</b></p>
      ${txs.length ? '<ul>' + txs.map((t) => `<li>${esc(t.property)} &ndash; ${usd(t.amount)} (${esc(t.status)})</li>`).join('') + '</ul>' : ''}
      <p style="color:#6B7280;font-size:12px">To stop these emails, untick &ldquo;Email summaries&rdquo; at the bottom of the sidebar in the app.</p>`
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [o.email], subject: `Your weekly property summary: ${reqs.length} request(s), ${up.length} upcoming viewing(s)`, html }),
    })
    if (res.ok) sent++
  }
  return new Response(JSON.stringify({ owners: owners.length, emailed: sent }))
})
