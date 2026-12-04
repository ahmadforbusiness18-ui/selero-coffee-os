import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors })
  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT')
  const appUrl = Deno.env.get('APP_URL')
  if (!url || !serviceKey || !publicKey || !privateKey || !subject || !appUrl) return Response.json({ error: 'Push server keys are not configured' }, { status: 503, headers: cors })
  const bearer = request.headers.get('Authorization') || ''
  const authClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') || '', { global: { headers: { Authorization: bearer } }, auth: { persistSession: false } })
  const { data: authData, error: authError } = await authClient.auth.getUser()
  if (authError || !authData.user) return Response.json({ error: 'Authentication required' }, { status: 401, headers: cors })
  const body = await request.json().catch(() => null) as { event?: string; id?: string } | null
  if (!body?.id || !['sale', 'expense', 'shift', 'inventory', 'correction'].includes(body.event || '')) return Response.json({ error: 'Unsupported event' }, { status: 400, headers: cors })
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
  const { data: profile } = await admin.from('profiles').select('business_id,role,active').eq('id', authData.user.id).maybeSingle()
  if (!profile?.active || !profile.business_id) return Response.json({ error: 'Active staff profile required' }, { status: 403, headers: cors })
  const event = body.event as string
  let notificationQuery = admin.from('notifications').select('id,title,body,category,payload,recipient_id').eq('business_id', profile.business_id).eq('category', event === 'sale' ? 'sale' : event === 'correction' ? 'correction' : event === 'expense' ? 'expense' : event === 'shift' ? 'shift' : event).order('created_at', { ascending: false }).limit(100)
  if (event === 'sale' || event === 'correction') {
    const { data } = await admin.from('sales').select('id,cashier_id,business_id').eq('id', body.id).maybeSingle()
    if (!data || data.business_id !== profile.business_id || (profile.role !== 'admin' && data.cashier_id !== authData.user.id)) return Response.json({ error: 'Sale access denied' }, { status: 403, headers: cors })
    notificationQuery = notificationQuery.eq('payload->>sale_id', body.id) as typeof notificationQuery
  } else if (event === 'expense') {
    const { data } = await admin.from('expenses').select('id,created_by,business_id').eq('id', body.id).maybeSingle()
    if (!data || data.business_id !== profile.business_id || (profile.role !== 'admin' && data.created_by !== authData.user.id)) return Response.json({ error: 'Expense access denied' }, { status: 403, headers: cors })
    notificationQuery = notificationQuery.eq('payload->>expense_id', body.id) as typeof notificationQuery
  } else if (event === 'shift') {
    const { data } = await admin.from('shifts').select('id,user_id,business_id,closed_at').eq('id', body.id).maybeSingle()
    if (!data || !data.closed_at || data.business_id !== profile.business_id || (profile.role !== 'admin' && data.user_id !== authData.user.id)) return Response.json({ error: 'Shift access denied' }, { status: 403, headers: cors })
    notificationQuery = notificationQuery.eq('payload->>shift_id', body.id) as typeof notificationQuery
  } else {
    return Response.json({ error: 'Only sale, expense and shift pushes are enabled; event is still in the in-app inbox.' }, { status: 200, headers: cors })
  }
  const { data: notices, error: noticeError } = await notificationQuery
  if (noticeError) return Response.json({ error: 'Could not read event notifications' }, { status: 500, headers: cors })
  if (!notices?.length) return Response.json({ sent: 0, message: 'Notification event is not available yet' }, { status: 200, headers: cors })
  const notice = notices[0]
  const { data: subscriptions } = await admin.from('push_subscriptions').select('id,user_id,endpoint,p256dh,auth_secret').eq('business_id', profile.business_id).in('user_id', notices.map(item => item.recipient_id))
  webpush.setVapidDetails(subject, publicKey, privateKey)
  let sent = 0
  for (const subscription of subscriptions || []) {
    try {
      await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret } }, JSON.stringify({ title: notice.title, body: notice.body, tag: notice.id, url: `${appUrl}?view=notifications` }))
      sent++
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode
      if (statusCode === 404 || statusCode === 410) await admin.from('push_subscriptions').delete().eq('id', subscription.id)
    }
  }
  return Response.json({ sent }, { headers: cors })
})

