import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { AlertCircle, ChevronLeft, ChevronRight, Download, Eye, LoaderCircle, Printer, Search, X } from 'lucide-react'

type SaleLine = { product_id: string; product_name: string; quantity: number; unit_price_idr: number; line_total_idr: number }
type Sale = { id: string; total_idr: number; payment_method: string; status: string; created_at: string; cashier_id: string; sale_items: SaleLine[] }
type Range = 'today' | 'yesterday' | '3d' | '7d' | '30d' | 'month' | 'all' | 'custom'
const tz = 'Asia/Jayapura'
const money = (value: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value)
const day = (value: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(value)
const offsetStart = (stamp: string) => `${stamp}T00:00:00+09:00`
const offsetEnd = (stamp: string) => `${stamp}T23:59:59.999+09:00`
const shiftDate = (stamp: string, by: number) => { const [y, m, d] = stamp.split('-').map(Number); const value = new Date(Date.UTC(y, m - 1, d + by)); return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}` }

export function SalesHistory({ supabase, businessId, isAdmin, notify, products, initialRange }: { supabase: SupabaseClient; businessId: string; isAdmin: boolean; notify: (message: string, duration?: number) => void; products: Array<{ id: string | number; name: string; price: number }>; initialRange?: { from: string; until: string } | null }) {
  const today = day(new Date())
  const [range, setRange] = useState<Range>('today')
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [search, setSearch] = useState('')
  const [payment, setPayment] = useState('all')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState<'desc' | 'asc'>('desc')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<Sale[]>([])
  const [totalRows, setTotalRows] = useState(0)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Sale | null>(null)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [editItems, setEditItems] = useState<SaleLine[]>([])
  const [editPayment, setEditPayment] = useState('Cash')
  const [editStatus, setEditStatus] = useState('completed')
  const [editDate, setEditDate] = useState('')
  const [addProductId, setAddProductId] = useState('')
  const pageSize = 20

  useEffect(() => { if (initialRange?.from && initialRange.until) { setFrom(initialRange.from); setTo(initialRange.until); setRange('custom') } }, [initialRange?.from, initialRange?.until])

  const bounds = useMemo(() => {
    if (range === 'all') return null
    if (range === 'custom') return [from, to] as const
    if (range === 'today') return [today, today] as const
    if (range === 'yesterday') { const y = shiftDate(today, -1); return [y, y] as const }
    if (range === 'month') return [`${today.slice(0, 7)}-01`, today] as const
    const count = range === '3d' ? 3 : range === '7d' ? 7 : 30
    return [shiftDate(today, -(count - 1)), today] as const
  }, [range, from, to, today])

  const fetchRows = useCallback(async () => {
    if (!businessId) return
    setLoading(true)
    let query = supabase.from('sales').select('id,total_idr,payment_method,status,created_at,cashier_id,sale_items(product_id,product_name,quantity,unit_price_idr,line_total_idr)', { count: 'exact' }).eq('business_id', businessId)
    if (bounds) query = query.gte('created_at', offsetStart(bounds[0])).lte('created_at', offsetEnd(bounds[1]))
    if (payment !== 'all') query = query.eq('payment_method', payment)
    if (status !== 'all') query = query.eq('status', status)
    if (!isAdmin) query = query.eq('cashier_id', (await supabase.auth.getUser()).data.user?.id || '')
    const exactId = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(search.trim())
    if (exactId) query = query.eq('id', search.trim())
    query = query.order('created_at', { ascending: sort === 'asc' }).range(search.trim() ? 0 : page * pageSize, search.trim() ? 999 : page * pageSize + pageSize - 1)
    const { data, count, error } = await query
    if (error) {
      notify(`${isAdmin ? 'Sales history could not be loaded. Apply the database migrations.' : 'Riwayat belum dapat dimuat. Jalankan migrasi database terlebih dahulu.'} ${error.message}`, 9000)
      setRows([]); setTotalRows(0)
    } else {
      let list = (data || []) as unknown as Sale[]
      if (search.trim() && !exactId) {
        const term = search.toLowerCase()
        list = list.filter(sale => sale.id.toLowerCase().startsWith(term.replace(/^sc-/, '')) || sale.sale_items.some(item => item.product_name.toLowerCase().includes(term)))
      }
      setTotalRows(search.trim() ? list.length : count || 0)
      setRows(search.trim() ? list.slice(page * pageSize, page * pageSize + pageSize) : list)
    }
    setLoading(false)
  }, [businessId, bounds, isAdmin, notify, page, pageSize, payment, search, sort, status, supabase])

  useEffect(() => { void fetchRows() }, [fetchRows])
  useEffect(() => { setPage(0) }, [range, from, to, payment, status, search, sort])
  const totalAmount = rows.filter(row => row.status === 'completed').reduce((sum, row) => sum + Number(row.total_idr), 0)

  function exportCsv() {
    const escape = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const content = ['Order,Date (Jayapura),Items,Payment,Status,Total IDR', ...rows.map(sale => [sale.id, new Intl.DateTimeFormat('id-ID', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(new Date(sale.created_at)), sale.sale_items.map(item => `${item.product_name} x${item.quantity}`).join('; '), sale.payment_method, sale.status, sale.total_idr].map(escape).join(','))].join('\r\n')
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob(['\ufeff', content], { type: 'text/csv;charset=utf-8' })); link.download = `selero-sales-${today}.csv`; link.click(); URL.revokeObjectURL(link.href)
  }

  function openSale(sale: Sale) {
    setSelected(sale); setReason(''); setEditItems(sale.sale_items.map(item => ({ ...item }))); setEditPayment(sale.payment_method); setEditStatus(sale.status)
    const dateLocal = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(sale.created_at)).replace(' ', 'T')
    setEditDate(dateLocal); setAddProductId('')
  }

  async function saveEdit() {
    if (!selected || !reason.trim() || !isAdmin || !editItems.length || !editDate) return
    setSaving(true)
    const next = editStatus
    const { error } = await supabase.rpc('admin_edit_sale', { p_sale_id: selected.id,
      p_items: editItems.map(item => ({ product_id: item.product_id, quantity: Number(item.quantity), unit_price_idr: Number(item.unit_price_idr) })),
      p_payment_method: editPayment, p_created_at: new Date(`${editDate}:00+09:00`).toISOString(), p_status: next, p_reason: reason.trim() })
    setSaving(false)
    if (error) { notify(`Status transaksi belum berubah. ${error.message}`, 8000); return }
    void supabase.functions.invoke('dispatch-push', { body: { event: 'correction', id: selected.id } })
    setSelected(null); setReason(''); await fetchRows(); notify('Transaksi, harga, tanggal, status, dan stok diperbarui. Perubahan tercatat di audit.')
  }

  async function requestCorrection() {
    if (!selected || !reason.trim() || isAdmin) return
    setSaving(true)
    const { error } = await supabase.rpc('create_sale_correction_request', { p_sale_id: selected.id, p_reason: reason.trim() })
    setSaving(false)
    if (error) { notify(`Permintaan koreksi gagal dikirim. ${error.message}`, 8000); return }
    void supabase.functions.invoke('dispatch-push', { body: { event: 'correction', id: selected.id } })
    setSelected(null); setReason(''); notify('Permintaan koreksi dikirim ke admin.')
  }

  const summary = bounds ? `${bounds[0]} — ${bounds[1]}` : 'Semua tanggal'
  return <section className="sales-history">
    <div className="page-heading"><div><span className="eyebrow">{isAdmin ? 'SALES · LIVE DATA' : 'PENJUALAN · DATA AKTUAL'}</span><h1>{isAdmin ? 'Sales history' : 'Riwayat penjualan'}<span>.</span></h1><p>{isAdmin ? 'All transactions in Ternate local time (WIT).' : 'Semua transaksi berdasarkan waktu Ternate (WIT).'}</p></div><div className="history-actions"><button className="secondary-btn" onClick={exportCsv} disabled={!rows.length}><Download size={15} />{isAdmin ? 'Export this page' : 'Ekspor CSV halaman ini'}</button><button className="secondary-btn" onClick={() => window.print()}><Printer size={15} />{isAdmin ? 'Print' : 'Cetak'}</button></div></div>
    <div className="inventory-summary"><div><span>TRANSAKSI TERLIHAT</span><b>{totalRows}</b><small>{summary}</small></div><div><span>PENJUALAN SELESAI · HALAMAN INI</span><b>{money(totalAmount)}</b><small>tidak termasuk transaksi dibatalkan</small></div><div><span>DATA</span><b>Supabase</b><small>tersimpan di database</small></div></div>
    <div className="history-filters panel"><div className="history-presets">{([['today',isAdmin ? 'Today' : 'Hari ini'],['yesterday',isAdmin ? 'Yesterday' : 'Kemarin'],['3d',isAdmin ? '3 days' : '3 hari'],['7d',isAdmin ? '7 days' : '7 hari'],['30d',isAdmin ? '30 days' : '30 hari'],['month',isAdmin ? 'This month' : 'Bulan ini'],['all',isAdmin ? 'All' : 'Semua'],['custom',isAdmin ? 'Choose dates' : 'Pilih tanggal']] as [Range,string][]).map(([key,label]) => <button key={key} className={range === key ? 'selected' : ''} onClick={() => setRange(key)}>{label}</button>)}</div>
      {range === 'custom' && <div className="history-dates"><label>{isAdmin ? 'From' : 'Dari'}<input type="date" value={from} max={to} onChange={event => setFrom(event.target.value)} /></label><label>{isAdmin ? 'To' : 'Sampai'}<input type="date" value={to} min={from} onChange={event => setTo(event.target.value)} /></label></div>}
      <div className="history-filter-row"><label className="history-search"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder={isAdmin ? 'Search order ID or menu item' : 'Cari nomor pesanan atau menu'} /></label><select value={payment} onChange={event => setPayment(event.target.value)} aria-label={isAdmin ? 'Filter payment method' : 'Filter metode pembayaran'}><option value="all">{isAdmin ? 'All payments' : 'Semua pembayaran'}</option>{['Cash','QRIS','Bank Transfer','Transfer','Credit/Debit Card'].map(method => <option key={method}>{method}</option>)}</select><select value={status} onChange={event => setStatus(event.target.value)} aria-label={isAdmin ? 'Filter status' : 'Filter status'}><option value="all">{isAdmin ? 'All statuses' : 'Semua status'}</option><option value="completed">{isAdmin ? 'Completed' : 'Selesai'}</option><option value="cancelled">{isAdmin ? 'Cancelled' : 'Dibatalkan'}</option></select><select value={sort} onChange={event => setSort(event.target.value as 'asc'|'desc')} aria-label={isAdmin ? 'Sort order' : 'Urutan'}><option value="desc">{isAdmin ? 'Newest first' : 'Terbaru'}</option><option value="asc">{isAdmin ? 'Oldest first' : 'Terlama'}</option></select></div></div>
    <div className="panel history-table-panel"><div className="table-wrap"><table><thead><tr><th>{isAdmin ? 'ORDER' : 'PESANAN'}</th><th>{isAdmin ? 'ITEMS' : 'MENU'}</th><th>{isAdmin ? 'TIME' : 'WAKTU'}</th><th>{isAdmin ? 'PAYMENT' : 'PEMBAYARAN'}</th><th>{isAdmin ? 'STATUS' : 'STATUS'}</th><th className="align-right">{isAdmin ? 'AMOUNT' : 'JUMLAH'}</th><th></th></tr></thead><tbody>{rows.map(sale => <tr key={sale.id}><td className="order-id">{sale.id.slice(0,8).toUpperCase()}</td><td>{sale.sale_items.map(item => `${item.product_name} · ${item.quantity}`).join(', ')}</td><td>{new Intl.DateTimeFormat(isAdmin ? 'en-US' : 'id-ID', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(new Date(sale.created_at))}</td><td>{sale.payment_method}</td><td><span className={`status-pill ${sale.status === 'cancelled' ? 'status-low' : 'status-good'}`}>{sale.status === 'cancelled' ? (isAdmin ? 'Cancelled' : 'Dibatalkan') : (isAdmin ? 'Completed' : 'Selesai')}</span></td><td className="align-right amount-cell">{money(Number(sale.total_idr))}</td><td><button className="small-action" onClick={() => openSale(sale)} aria-label={isAdmin ? 'Transaction details' : 'Detail transaksi'}><Eye size={15} /></button></td></tr>)}</tbody></table></div>
      {loading && <div className="history-empty"><LoaderCircle size={18} className="login-spinner" />{isAdmin ? 'Loading transactions…' : 'Memuat transaksi…'}</div>}{!loading && !rows.length && <div className="history-empty"><AlertCircle size={18} />{isAdmin ? 'No transactions match these filters.' : 'Tidak ada transaksi pada filter ini.'}</div>}
      <div className="history-pagination"><span>{isAdmin ? 'Page' : 'Halaman'} {page + 1} · {totalRows} {isAdmin ? 'transactions' : 'transaksi'}</span><div><button className="secondary-btn" disabled={page === 0 || loading} onClick={() => setPage(value => value - 1)}><ChevronLeft size={15} />{isAdmin ? 'Previous' : 'Sebelumnya'}</button><button className="secondary-btn" disabled={loading || (page + 1) * pageSize >= totalRows} onClick={() => setPage(value => value + 1)}>{isAdmin ? 'Next' : 'Berikutnya'}<ChevronRight size={15} /></button></div></div>
    </div>
    {selected && <div className="modal-backdrop" onClick={() => setSelected(null)}><div className="modal-card history-detail" onClick={event => event.stopPropagation()}><div className="modal-top"><div><span className="eyebrow">{isAdmin ? 'ORDER' : 'TRANSAKSI'} · {selected.id.slice(0,8).toUpperCase()}</span><h2>{isAdmin ? 'Order details' : 'Detail pesanan'}</h2></div><button className="icon-button" onClick={() => setSelected(null)} aria-label={isAdmin ? 'Close' : 'Tutup'}><X size={18} /></button></div><div className="history-detail-meta"><span>{new Intl.DateTimeFormat(isAdmin ? 'en-US' : 'id-ID', { timeZone: tz, dateStyle: 'full', timeStyle: 'short' }).format(new Date(selected.created_at))}</span><b>{selected.payment_method} · {selected.status === 'completed' ? (isAdmin ? 'Completed' : 'Selesai') : (isAdmin ? 'Cancelled' : 'Dibatalkan')}</b></div>{isAdmin ? <><div className="history-edit-lines">{editItems.map((line,index) => <div className="history-edit-line" key={`${line.product_id}-${index}`}><b>{line.product_name}</b><label>Quantity<input type="number" min="1" max="99" value={line.quantity} onChange={event => setEditItems(items => items.map((item,i) => i===index ? { ...item, quantity: Number(event.target.value), line_total_idr: Number(event.target.value)*Number(item.unit_price_idr) } : item))} /></label><label>Price / item<input type="number" min="0" step="500" value={line.unit_price_idr} onChange={event => setEditItems(items => items.map((item,i) => i===index ? { ...item, unit_price_idr: Number(event.target.value), line_total_idr: Number(event.target.value)*Number(item.quantity) } : item))} /></label><button className="small-action" title="Remove item" disabled={editItems.length===1} onClick={() => setEditItems(items => items.filter((_,i)=>i!==index))}><X size={14}/></button></div>)}<div className="history-add-line"><select value={addProductId} onChange={event => setAddProductId(event.target.value)}><option value="">Add menu item…</option>{products.filter(product => typeof product.id === 'string').map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select><button className="secondary-btn" disabled={!addProductId} onClick={() => { const product=products.find(item=>String(item.id)===addProductId); if(product) setEditItems(items => [...items,{ product_id:addProductId,product_name:product.name,quantity:1,unit_price_idr:product.price,line_total_idr:product.price }]); setAddProductId('') }}>Add item</button></div></div><label className="history-reason">Payment method<select value={editPayment} onChange={event => setEditPayment(event.target.value)}>{['Cash','QRIS','Bank Transfer','Transfer','Credit/Debit Card'].map(method=><option key={method}>{method}</option>)}</select></label><label className="history-reason">Transaction time · Ternate<input type="datetime-local" value={editDate} onChange={event=>setEditDate(event.target.value)} /></label><label className="history-reason">Transaction status<select value={editStatus} onChange={event=>setEditStatus(event.target.value)}><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label></> : editItems.map((line,index) => <div className="history-line" key={`${line.product_name}-${index}`}><span>{line.product_name} × {line.quantity}<small>{money(Number(line.unit_price_idr))} / item</small></span><b>{money(Number(line.line_total_idr))}</b></div>)}<div className="history-line history-total"><b>{isAdmin ? 'Order total' : 'Total transaksi'}</b><b>{money(isAdmin ? editItems.reduce((sum,item)=>sum+Number(item.quantity)*Number(item.unit_price_idr),0) : Number(selected.total_idr))}</b></div><label className="history-reason">{isAdmin ? 'Reason for change (required)' : 'Alasan permintaan koreksi'}<textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={1000} placeholder={isAdmin ? 'Enter a reason for the audit log' : 'Tuliskan alasan agar tercatat di audit'} /></label><div className="modal-actions"><button className="secondary-btn" onClick={() => setSelected(null)}>{isAdmin ? 'Close' : 'Tutup'}</button>{isAdmin ? <button className={editStatus === 'cancelled' ? 'danger-btn' : 'primary-btn'} disabled={saving || reason.trim().length < 3 || !editItems.length || !editDate} onClick={saveEdit}>{saving ? 'Saving…' : 'Save changes'}</button> : <button className="primary-btn" disabled={saving || reason.trim().length < 3} onClick={requestCorrection}>{saving ? 'Mengirim…' : 'Minta koreksi'}</button>}</div></div></div>}
  </section>
}

