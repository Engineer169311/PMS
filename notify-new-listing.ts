// Supabase Edge Function: when a new Active listing is added, alert buyers whose saved search matches.
// Creates an in-app notification and (if Resend is configured) sends an email.
// Deploy as "notify-new-listing"; turn off "Verify JWT". Secrets: RESEND_API_KEY, FROM_EMAIL, WEBHOOK_SECRET
// (same values as notify-viewing). Database > Webhooks: table "properties", event Insert, header x-webhook-secret.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c])
const rad = (x: number) => x * Math.PI / 180
const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}
// mirrors the filters in the app (the "favorites only" filter cannot apply to a brand-new listing)
function matches(f: any, p: any) {
  if (f.filter && f.filter !== 'All' && f.filter !== p.status) return false
  if (f.type && f.type !== p.type) return false
  if (f.beds && p.beds < +f.beds) return false
  if (f.min && p.price < +f.min) return false
  if (f.max && p.price > +f.max) return false
  if (f.q && !`${p.name} ${p.location ?? ''}`.toLowerCase().includes(String(f.q).toLowerCase())) return false
  if (f.near) {
    if (p.lat == null || p.lng == null) return false
    if (km(f.near, { lat: p.lat, lng: p.lng }) > +(f.radius || 25)) return false
  }
  return true
}

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('Unauthorized', { status: 401 })
  }
  const { type, record: p } = await req.json()
  if (type !== 'INSERT' || !p || p.status !== 'Active') return new Response('ignored')

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: searches } = await sb.from('saved_searches').select('user_id,name,filters').eq('alerts', true)
  const byUser = new Map<string, string[]>()
  for (const s of searches ?? []) {
    if (matches(s.filters ?? {}, p)) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s.name])
  }
  if (!byUser.size) return new Response('no matches')

  const { data: people } = await sb.from('profiles').select('id,email').in('id', [...byUser.keys()]).eq('active', true)
  const price = '$' + Number(p.price).toLocaleString('en-US')
  const rows = (people ?? []).map((u) => ({
    user_id: u.id, title: 'New listing matches your search',
    body: `${p.name} · ${price} (${byUser.get(u.id)!.join(', ')})`, link: 'properties',
  }))
  if (rows.length) await sb.from('notifications').insert(rows)

  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('FROM_EMAIL')
  let sent = 0
  if (key && from) {
    const results = await Promise.allSettled((people ?? []).filter((u) => u.email).map((u) =>
      fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from, to: [u.email], subject: `New listing: ${p.name}`,
          html: `<p>A new listing matches your saved search <b>${esc(byUser.get(u.id)!.join(', '))}</b>:</p>
                 <p><b>${esc(p.name)}</b><br>${esc(p.location)}<br>${esc(price)} · ${esc(p.beds)} bd · ${esc(p.baths)} ba</p>
                 <p>Open EasyProperty &rarr; Properties to take a look.</p>`,
        }),
      })))
    sent = results.filter((r) => r.status === 'fulfilled' && (r.value as Response).ok).length
  }
  return new Response(JSON.stringify({ notified: rows.length, emailed: sent }))
})
