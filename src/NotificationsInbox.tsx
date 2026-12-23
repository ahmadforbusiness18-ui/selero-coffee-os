import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Bell, Check, ExternalLink, LoaderCircle, Smartphone } from 'lucide-react'

type Notice = { id: string; category: string; title: string; body: string; payload: Record<string, unknown>; read_at: string | null; created_at: string }
const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
function decodeKey(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='))
  return Uint8Array.from(raw, character => character.charCodeAt(0))
}

export function NotificationsInbox({ supabase, businessId, userId, notify, onUnread }: { supabase: SupabaseClient; businessId: string; userId: string; notify: (message: string, duration?: number) => void; onUnread: (count: number) => void }) {
  const [rows, setRows] = useState<Notice[]>([])
  const [loading, setLoading] = useState(true)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushEnabled, setPushEnabled] = useState(false)
  const refresh = useCallback(async () => {
    const { data, error } = await supabase.from('notifications').select('id,category,title,body,payload,read_at,created_at').eq('business_id', businessId).eq('recipient_id', userId).order('created_at', { ascending: false }).limit(100)
    if (error) { notify(`Could not load notifications. Apply the database migrations. ${error.message}`, 9000); setLoading(false); return }
    const values = (data || []) as Notice[]
    setRows(values); onUnread(values.filter(item => !item.read_at).length); setLoading(false)
  }, [businessId, notify, onUnread, supabase, userId])
  useEffect(() => {
    void refresh()
    const channel = supabase.channel(`admin-notifications-${businessId}-${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` }, event => {
      void refresh()
      if (event.eventType === 'INSERT') { const notice = event.new as Notice; notify(`${notice.title}: ${notice.body}`, 6000) }
    }).subscribe()
    void supabase.from('push_subscriptions').select('id').eq('user_id', userId).limit(1).then(({ data }) => setPushEnabled(Boolean(data?.length)))
    return () => { void supabase.removeChannel(channel) }
  }, [refresh, supabase, businessId, userId, notify])

  async function markRead(item: Notice) {
    const { error } = await supabase.rpc('mark_notification_read', { p_notification_id: item.id })
    if (error) notify(`Could not mark notification as read. ${error.message}`, 7000); else await refresh()
  }
  async function enablePush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { notify('This browser does not support push notifications.'); return }
    if (!vapidKey) { notify('The public VAPID key is not configured. Follow the notification setup in the README.', 9000); return }
    setPushBusy(true)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') { notify('Notification permission was not granted.'); return }
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(vapidKey) })
      const value = subscription.toJSON()
      const { error } = await supabase.from('push_subscriptions').upsert({ business_id: businessId, user_id: userId, endpoint: value.endpoint, p256dh: value.keys?.p256dh, auth_secret: value.keys?.auth }, { onConflict: 'user_id,endpoint' })
      if (error) throw error
      setPushEnabled(true); notify('Push notifications are enabled on this device.')
    } catch (error) { notify(error instanceof Error ? `Could not enable notifications: ${error.message}` : 'Could not enable notifications.', 9000) }
    finally { setPushBusy(false) }
  }

  return <section className="notifications-page">
    <div className="page-heading"><div><span className="eyebrow">ACTIVITY · UPDATES</span><h1>Notifications<span>.</span></h1><p>Orders, expenses, inventory, and shift changes.</p></div><button className="secondary-btn" onClick={enablePush} disabled={pushBusy || pushEnabled}><Smartphone size={15} />{pushBusy ? 'Enabling…' : pushEnabled ? 'Notifications enabled' : 'Enable on this device'}</button></div>
    <div className="sample-notice"><Bell size={16} /><span>Order and expense notifications appear here when records are saved. Push notifications while the app is closed require VAPID configuration in Supabase.</span></div>
    <div className="panel notification-list"><div className="panel-header"><div><span className="eyebrow">INBOX</span><h2>Latest updates<span>.</span></h2></div><span className="activity-count">{rows.filter(item => !item.read_at).length} UNREAD</span></div>
      {loading ? <div className="history-empty"><LoaderCircle size={18} className="login-spinner" />Loading notifications…</div> : rows.map(item => <article className={`notification-row ${item.read_at ? 'notification-read' : ''}`} key={item.id}><span className={`notification-icon notice-${item.category}`}>{item.category === 'sale' ? 'Rp' : item.category === 'inventory' ? '📦' : item.category === 'expense' ? '↘' : '•'}</span><div className="notification-copy"><b>{item.title}</b><p>{item.body}</p><small>{new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jayapura', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.created_at))} WIT</small></div><div className="notification-controls">{Boolean(item.payload.sale_id) && <button className="small-action" title="Open sales history" onClick={() => window.dispatchEvent(new CustomEvent('selero:open-history'))}><ExternalLink size={14} /></button>}{!item.read_at && <button className="small-action" title="Mark as read" onClick={() => void markRead(item)}><Check size={15} /></button>}</div></article>)}
      {!loading && !rows.length && <p className="empty-logs">No notifications yet. Updates appear here after activity is recorded.</p>}
    </div>
  </section>
}
