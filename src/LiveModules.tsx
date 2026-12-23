import { ArrowDownLeft, ArrowUpRight, CalendarDays, Check, CircleDollarSign, Pencil, Plus, ShieldCheck, ShoppingBag, Trash2, Wallet, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

const money = (value: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value)
type Row = { id: string; title?: string; category?: string; amount: number; date: string; payment?: string; items?: string }
type Translate = (key: string) => string

type FinanceTotals = { sales_idr: number; cash_idr: number; noncash_idr: number; order_count: number; cups: number; manual_sales_idr: number; manual_cups: number; operating_expense_idr: number; stock_purchase_idr: number; consumed_cost_idr: number }
type FinanceEntry = { id: string; entry_type: 'sales' | 'expense' | 'stock'; title: string; amount_idr: number; units: number; occurred_on: string }
type DailyFinance = { business_date: string; day_status: string; revenue_idr: number; order_count: number; cups: number; expense_idr: number; stock_idr: number; net_idr: number; opening_cash_idr: number; counted_cash_idr: number | null }
const todayInTernate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jayapura' }).format(new Date())
const monthStart = (value: string) => `${value.slice(0, 7)}-01`
const moveTernateDate = (value: string, amount: number) => { const date = new Date(`${value}T12:00:00+09:00`); date.setDate(date.getDate() + amount); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jayapura' }).format(date) }
const dateStartIso = (value: string) => new Date(`${value}T00:00:00+09:00`).toISOString()
const dateEndIso = (value: string) => dateStartIso(moveTernateDate(value, 1))
const dateRangeLabel = (value: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jayapura', dateStyle: 'medium' }).format(new Date(`${value}T12:00:00+09:00`))
const zeroFinance: FinanceTotals = { sales_idr: 0, cash_idr: 0, noncash_idr: 0, order_count: 0, cups: 0, manual_sales_idr: 0, manual_cups: 0, operating_expense_idr: 0, stock_purchase_idr: 0, consumed_cost_idr: 0 }

export function FinanceCenter({ supabase, businessId, userId, notify, onManageSource, initialRange }: { supabase: SupabaseClient; businessId: string; userId: string; notify: (message: string, duration?: number) => void; onManageSource: (page: 'expenses' | 'history', from: string, until: string) => void; initialRange?: { from: string; until: string } | null }) {
  const [from, setFrom] = useState(initialRange?.from || monthStart(todayInTernate()))
  const [until, setUntil] = useState(initialRange?.until || todayInTernate())
  const [totals, setTotals] = useState<FinanceTotals>(zeroFinance)
  const [lifetime, setLifetime] = useState<FinanceTotals>(zeroFinance)
  const [entries, setEntries] = useState<FinanceEntry[]>([])
  const [days, setDays] = useState<DailyFinance[]>([])
  const [capital, setCapital] = useState('')
  const [capitalDate, setCapitalDate] = useState(monthStart(todayInTernate()))
  const [entryType, setEntryType] = useState<FinanceEntry['entry_type']>('expense')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [units, setUnits] = useState('0')
  const [entryDate, setEntryDate] = useState(todayInTernate())
  const [editing, setEditing] = useState<string | null>(null)
  const [showEntryForm, setShowEntryForm] = useState(false)
  const [showCapitalForm, setShowCapitalForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(0)

  useEffect(() => { if (initialRange) { setFrom(initialRange.from); setUntil(initialRange.until) } }, [initialRange?.from, initialRange?.until])

  async function refresh() {
    const request = ++requestId.current
    setBusy(true); setError('')
    if (!from || !until || until < from) { setError(`Invalid selected date range: ${from || 'missing'} to ${until || 'missing'}`); setBusy(false); return }
    const settings = await supabase.from('business_financial_settings').select('initial_investment_idr,investment_start_date').eq('business_id', businessId).maybeSingle()
    if (request !== requestId.current) return
    if (settings.error) { setError(`Finance settings failed: ${settings.error.message}`); setBusy(false); return }
    const currentDate = todayInTernate()
    const investmentStart = settings.data?.investment_start_date || monthStart(currentDate)
    // A saved investment start date may be later than the current business date.
    // Keep the lifetime summary range valid so it cannot block the selected-period finance view.
    const lifetimeStart = investmentStart > currentDate ? currentDate : investmentStart
    setCapital(String(settings.data?.initial_investment_idr ?? 0)); setCapitalDate(investmentStart)
    const [rangeResult, lifetimeResult, entryResult, dayResult] = await Promise.all([
      supabase.rpc('finance_summary', { p_from: from, p_until: until }),
      supabase.rpc('finance_summary', { p_from: lifetimeStart, p_until: currentDate }),
      supabase.from('business_financial_entries').select('id,entry_type,title,amount_idr,units,occurred_on').eq('business_id', businessId).gte('occurred_on', from).lte('occurred_on', until).order('occurred_on', { ascending: false }).limit(100),
      supabase.rpc('finance_daily_summary', { p_from: from, p_until: until }),
    ])
    if (request !== requestId.current) return
    if (rangeResult.error) setError(`Selected-period summary (${from} to ${until}) failed: ${rangeResult.error.message}`)
    else if (lifetimeResult.error) setError(`Investment summary (${lifetimeStart} to ${currentDate}) failed: ${lifetimeResult.error.message}`)
    else if (entryResult.error) setError(`Finance entries failed: ${entryResult.error.message}`)
    else if (dayResult.error) setError(`Daily register (${from} to ${until}) failed: ${dayResult.error.message}`)
    else {
      setTotals({ ...zeroFinance, ...(rangeResult.data?.[0] || {}) })
      setLifetime({ ...zeroFinance, ...(lifetimeResult.data?.[0] || {}) })
      setEntries((entryResult.data || []) as FinanceEntry[])
      setDays((dayResult.data || []) as DailyFinance[])
    }
    setBusy(false)
  }
  useEffect(() => { void refresh() }, [businessId, from, until])

  async function openDay(day: string) {
    const opening = window.prompt(`Opening cash for ${day} (IDR):`, '0')
    if (opening === null) return
    const openingCash = Number(opening)
    if (!Number.isSafeInteger(openingCash) || openingCash < 0) { notify('Enter a valid opening cash amount in IDR.'); return }
    setBusy(true)
    const { error: actionError } = await supabase.rpc('open_business_day', { p_date: day, p_opening_cash: openingCash })
    if (actionError) notify(`Could not open day: ${actionError.message}`)
    else { notify(`Business day ${day} opened`); await refresh() }
    setBusy(false)
  }
  async function closeDay(day: string) {
    const entered = window.prompt(`Enter counted cash for ${day} (IDR):`, '0')
    if (entered === null) return
    const counted = Number(entered)
    if (!Number.isSafeInteger(counted) || counted < 0) { notify('Enter a valid cash amount in IDR.'); return }
    const note = window.prompt('Optional closing note:', '')
    setBusy(true)
    const { error: actionError } = await supabase.rpc('close_business_day', { p_date: day, p_counted_cash: counted, p_note: note || null })
    if (actionError) notify(`Could not close day: ${actionError.message}`)
    else { notify(`Business day ${day} closed and saved`); await refresh() }
    setBusy(false)
  }

  const revenue = Number(totals.sales_idr) + Number(totals.manual_sales_idr)
  const operatingProfit = revenue - Number(totals.operating_expense_idr) - Number(totals.consumed_cost_idr)
  const cashAfterSpend = revenue - Number(totals.operating_expense_idr) - Number(totals.stock_purchase_idr)
  const lifetimeRevenue = Number(lifetime.sales_idr) + Number(lifetime.manual_sales_idr)
  const lifetimeProfit = lifetimeRevenue - Number(lifetime.operating_expense_idr) - Number(lifetime.consumed_cost_idr)
  const initialInvestment = Number(capital) || 0
  const recovered = Math.max(0, lifetimeProfit)
  const remaining = Math.max(0, initialInvestment - recovered)
  const recoveryPercent = initialInvestment ? Math.min(100, recovered / initialInvestment * 100) : 0
  const monthsObserved = Math.max(1, (new Date(`${todayInTernate()}T00:00:00Z`).getTime() - new Date(`${capitalDate}T00:00:00Z`).getTime()) / (30.4375 * 86400000))
  const averageMonthlyProfit = lifetimeProfit > 0 ? lifetimeProfit / monthsObserved : 0
  const paybackMonths = remaining === 0 ? 0 : averageMonthlyProfit > 0 ? Math.ceil(remaining / averageMonthlyProfit) : null
  const chartDays = [...days].reverse().slice(-14)
  const maxDailyRevenue = Math.max(1, ...chartDays.map(day => Number(day.revenue_idr)))

  function resetEntry() { setEditing(null); setTitle(''); setAmount(''); setUnits('0'); setEntryDate(todayInTernate()); setEntryType('expense') }
  async function saveEntry(event: React.FormEvent) {
    event.preventDefault()
    if (!title.trim() || Number(amount) <= 0 || Number(units) < 0) return
    setBusy(true)
    const payload = { business_id: businessId, created_by: userId, entry_type: entryType, title: title.trim(), amount_idr: Math.round(Number(amount)), units: entryType === 'sales' ? Math.round(Number(units)) : 0, occurred_on: entryDate }
    const result = editing ? await supabase.from('business_financial_entries').update({ ...payload, created_by: undefined }).eq('id', editing).eq('business_id', businessId) : await supabase.from('business_financial_entries').insert(payload)
    if (result.error) notify(`Could not save record: ${result.error.message}`)
    else { notify(editing ? 'Finance record updated' : 'Finance record added'); setShowEntryForm(false); resetEntry(); await refresh() }
    setBusy(false)
  }
  async function saveCapital(event: React.FormEvent) {
    event.preventDefault()
    if (Number(capital) < 0 || !capitalDate) return
    setBusy(true)
    const { error: saveError } = await supabase.from('business_financial_settings').upsert({ business_id: businessId, initial_investment_idr: Math.round(Number(capital)), investment_start_date: capitalDate, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: 'business_id' })
    if (saveError) notify(`Could not save initial investment: ${saveError.message}`)
    else { notify('Initial investment and start date saved'); setShowCapitalForm(false); await refresh() }
    setBusy(false)
  }
  async function deleteEntry(id: string) {
    if (!window.confirm('Delete this finance record?')) return
    const { error: deleteError } = await supabase.from('business_financial_entries').delete().eq('business_id', businessId).eq('id', id)
    if (deleteError) notify(`Could not delete record: ${deleteError.message}`); else { notify('Record deleted'); await refresh() }
  }

  const kindLabel: Record<FinanceEntry['entry_type'], string> = { sales: 'Historical sales', expense: 'Operating expense', stock: 'Stock purchase' }
  return <>
    <div className="page-heading finance-heading"><div><span className="eyebrow">SELERO COFFEE · FINANCE</span><h1>Daily finances<span>.</span></h1><p>Review sales, expenses, stock purchases, and capital recovery by date.</p></div><button className="primary-btn" onClick={() => { resetEntry(); setEntryDate(until); setShowEntryForm(true) }}><Plus size={16} /> Add record for {new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jayapura', dateStyle: 'medium' }).format(new Date(`${until}T12:00:00+09:00`))}</button></div>
    {error && <div className="finance-error"><ShieldCheck size={18} /><div><b>Database update required</b><p>{error}</p><small>Apply <code>202612120001_finance_center.sql</code> and <code>202612120002_business_days.sql</code>.</small></div></div>}
    <section className="finance-filter panel"><div><span className="eyebrow">Reporting period</span><b>Select a start and end date</b></div><label>From<input type="date" value={from} max={until} onChange={e => setFrom(e.target.value)} /></label><label>To<input type="date" value={until} min={from} onChange={e => setUntil(e.target.value)} /></label><button className="secondary-btn" onClick={() => { setFrom(monthStart(todayInTernate())); setUntil(todayInTernate()) }}>This month</button><button className="secondary-btn" onClick={() => { setFrom('2020-01-01'); setUntil(todayInTernate()) }}>All time</button></section>
    <section className="panel finance-ledger business-day-ledger"><div className="finance-section-title"><div><span className="eyebrow">BUSINESS DAY REGISTER</span><h2>One row for every day<span>.</span></h2></div><div className="business-day-actions"><input aria-label="Selected business date" type="date" max={todayInTernate()} value={until} onChange={e => { setFrom(e.target.value); setUntil(e.target.value) }} /><button className="secondary-btn" disabled={busy || days.find(day => day.business_date === until)?.day_status === 'open'} onClick={() => void openDay(until)}>Open day</button><button className="primary-btn" disabled={busy || days.find(day => day.business_date === until)?.day_status !== 'open'} onClick={() => void closeDay(until)}>Close and save</button></div></div><p className="finance-note">Choose a date, open it before taking orders, and close it when the shift is finished. Closed dates stay in the register; totals for a new date start separately.</p><div className="finance-daily-chart"><div className="finance-daily-chart-title"><b>Sales by day</b><span>Last {chartDays.length} days in this period</span></div><div className="finance-daily-chart-bars">{chartDays.map(day => <div className="finance-daily-chart-item" key={day.business_date} title={`${day.business_date}: ${money(Number(day.revenue_idr))}`}><i style={{ height: `${Math.max(4, Number(day.revenue_idr) / maxDailyRevenue * 100)}%` }} /><small>{day.business_date.slice(5).replace('-', '/')}</small></div>)}</div></div><div className="table-wrap"><table><thead><tr><th>Date</th><th>Status</th><th>Orders</th><th>Drinks</th><th className="align-right">Sales</th><th className="align-right">Expenses + stock</th><th className="align-right">Net cash</th><th className="align-right">Opening cash</th><th className="align-right">Counted cash</th></tr></thead><tbody>{days.map(day => <tr key={day.business_date} className={day.business_date === until ? 'business-day-selected' : ''} onClick={() => { setFrom(day.business_date); setUntil(day.business_date) }}><td><button className="business-day-date">{new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jayapura', dateStyle: 'medium' }).format(new Date(`${day.business_date}T12:00:00+09:00`))}</button></td><td><span className={`finance-entry-tag ${day.day_status === 'open' ? 'sales' : day.day_status === 'closed' ? 'stock' : ''}`}>{day.day_status === 'not opened' ? 'Not opened' : day.day_status}</span></td><td>{Number(day.order_count)}</td><td>{Number(day.cups)}</td><td className="align-right amount-cell">{money(Number(day.revenue_idr))}</td><td className="align-right">{money(Number(day.expense_idr) + Number(day.stock_idr))}</td><td className="align-right amount-cell">{money(Number(day.net_idr))}</td><td className="align-right">{money(Number(day.opening_cash_idr))}</td><td className="align-right">{day.counted_cash_idr == null ? '—' : money(Number(day.counted_cash_idr))}</td></tr>)}</tbody></table></div>{!days.length && <p className="empty-logs">No days found in this date range.</p>}</section>
    <div className="finance-kpis">
      <div className="finance-kpi finance-kpi-primary"><button className="finance-kpi-edit" onClick={() => onManageSource('history', from, until)}><Pencil size={11} /> Edit</button><span><CircleDollarSign size={17} /> Total sales</span><b>{money(revenue)}</b><small>{Number(totals.order_count)} POS orders · {Number(totals.manual_cups)} manually recorded drinks</small></div>
      <div className="finance-kpi"><button className="finance-kpi-edit" onClick={() => onManageSource('history', from, until)}><Pencil size={11} /> Edit</button><span><ShoppingBag size={17} /> Drinks sold</span><b>{Number(totals.cups).toLocaleString('en-US')}</b><small>From POS orders and historical records</small></div>
      <div className="finance-kpi"><button className="finance-kpi-edit" onClick={() => onManageSource('expenses', from, until)}><Pencil size={11} /> Edit</button><span><Wallet size={17} /> Operating expenses</span><b>{money(Number(totals.operating_expense_idr))}</b><small>Utilities, wages, and other non-stock costs</small></div>
      <div className="finance-kpi"><button className="finance-kpi-edit" onClick={() => onManageSource('expenses', from, until)}><Pencil size={11} /> Edit</button><span><ArrowDownLeft size={17} /> Stock purchases</span><b>{money(Number(totals.stock_purchase_idr))}</b><small>Ingredients and restocking · reduces cash</small></div>
      <div className={`finance-kpi finance-net-kpi ${operatingProfit < 0 ? 'expense-net-loss' : 'expense-net-positive'}`}><button className="finance-kpi-edit" onClick={() => onManageSource('expenses', from, until)}><Pencil size={11} /> Edit</button><span><ArrowUpRight size={17} /> Net profit</span><b>{money(operatingProfit)}</b><small>Sales − expenses − recipe costs · selected dates</small></div>
      <div className={`finance-kpi finance-cash-kpi ${cashAfterSpend < 0 ? 'expense-net-loss' : 'expense-net-positive'}`}><button className="finance-kpi-edit" onClick={() => onManageSource('expenses', from, until)}><Pencil size={11} /> Edit</button><span><Wallet size={17} /> Cash after spending</span><b>{money(cashAfterSpend)}</b><small>Sales − operating expenses − stock purchases</small></div>
    </div>
    <div className="finance-grid">
      <section className="panel finance-profit"><div className="finance-section-title"><div><span className="eyebrow">Selected period · {from} to {until}</span><h2>Net profit breakdown<span>.</span></h2></div><span className={operatingProfit >= 0 ? 'finance-positive' : 'finance-negative'}>{operatingProfit >= 0 ? '+' : ''}{money(operatingProfit)}</span></div><div className="finance-equation"><span>Sales</span><b>{money(revenue)}</b><span>Operating expenses</span><b>− {money(Number(totals.operating_expense_idr))}</b><span>Recipe ingredient cost used</span><b>− {money(Number(totals.consumed_cost_idr))}</b><span>Net profit</span><b className={operatingProfit >= 0 ? 'finance-positive' : 'finance-negative'}>{money(operatingProfit)}</b></div><p className="finance-note">Every expense dated in this period is deducted automatically. Expenses under Ingredients are counted as stock purchases, so they reduce cash after spending rather than operating expenses. Recipe cost is deducted as ingredients are used.</p><div className="finance-cashline"><span>Cash after expenses and stock purchases</span><b>{money(cashAfterSpend)}</b></div><div className="finance-payment-split"><div><small>Cash at POS</small><b>{money(Number(totals.cash_idr))}</b></div><div><small>QRIS / Transfer / card at POS</small><b>{money(Number(totals.noncash_idr))}</b></div></div></section>
      <section className="panel investment-panel"><div className="finance-section-title"><div><span className="eyebrow">Capital recovery plan</span><h2>How far to break-even?<span>.</span></h2></div><button className="small-action" onClick={() => setShowCapitalForm(true)}><Pencil size={14} /> Edit</button></div><div className="investment-amount"><small>Initial investment</small><b>{money(initialInvestment)}</b></div><div className="investment-progress"><i style={{ width: `${recoveryPercent}%` }} /></div><div className="investment-percent"><b>{recoveryPercent.toLocaleString('en-US', { maximumFractionDigits: 1 })}%</b><span>of initial investment recovered</span></div><div className="investment-stats"><div><small>Estimated profit since start date</small><b>{money(recovered)}</b></div><div><small>Investment remaining</small><b>{money(remaining)}</b></div></div><div className="payback-estimate"><span>Estimate based on average profit</span><b>{paybackMonths === null ? 'Add sales and expense records' : paybackMonths === 0 ? 'Investment recovered' : `About ${paybackMonths} months`}</b></div><p className="finance-note">This estimate uses recorded profit since {new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jayapura', dateStyle: 'medium' }).format(new Date(`${capitalDate}T12:00:00+09:00`))}. Adding previous months will improve the estimate.</p></section>
    </div>
    <section className="panel finance-ledger"><div className="finance-section-title"><div><span className="eyebrow">MANUAL LEDGER</span><h2>Historical records and adjustments<span>.</span></h2></div><span className="activity-count">{entries.length} records in this period</span></div><p className="finance-note">Add historical sales once. POS orders appear automatically and should not be entered again.</p><div className="table-wrap"><table><thead><tr><th>Date</th><th>Record type</th><th>Description</th><th>Drinks</th><th className="align-right">Amount</th><th className="align-right">Edit</th></tr></thead><tbody>{entries.map(entry => <tr key={entry.id}><td>{new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jayapura', dateStyle: 'medium' }).format(new Date(`${entry.occurred_on}T12:00:00+09:00`))}</td><td><span className={`finance-entry-tag ${entry.entry_type}`}>{kindLabel[entry.entry_type]}</span></td><td>{entry.title}</td><td>{entry.entry_type === 'sales' ? Number(entry.units).toLocaleString('en-US') : '—'}</td><td className="align-right amount-cell">{money(Number(entry.amount_idr))}</td><td className="align-right"><button className="icon-button" aria-label="Edit record" onClick={() => { setEditing(entry.id); setEntryType(entry.entry_type); setTitle(entry.title); setAmount(String(entry.amount_idr)); setUnits(String(entry.units)); setEntryDate(entry.occurred_on); setShowEntryForm(true) }}><Pencil size={14} /></button><button className="icon-button" aria-label="Delete record" onClick={() => void deleteEntry(entry.id)}><Trash2 size={14} /></button></td></tr>)}</tbody></table></div>{!entries.length && <p className="empty-logs">No manual records for this period. Add historical sales or expenses on their transaction dates.</p>}{busy && <div className="finance-loading">Updating totals…</div>}</section>
    {showEntryForm && <div className="modal-backdrop" onClick={() => setShowEntryForm(false)}><form className="modal-card finance-modal" onClick={e => e.stopPropagation()} onSubmit={saveEntry}><div className="modal-top"><div><span className="eyebrow">FINANCE · SELERO COFFEE</span><h2>{editing ? 'Edit record' : 'Add dated record'}</h2></div><button type="button" className="icon-button" onClick={() => setShowEntryForm(false)}><X size={18} /></button></div><label>Record type<select value={entryType} onChange={e => setEntryType(e.target.value as FinanceEntry['entry_type'])}><option value="sales">Historical sales (before using POS)</option><option value="expense">Operating expense (utilities, wages…)</option><option value="stock">Stock purchase or restock</option></select></label><label>Description<input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Friday sales" required /></label><label>Transaction date<input type="date" value={entryDate} max={todayInTernate()} onChange={e => setEntryDate(e.target.value)} required /></label>{entryType === 'sales' && <label>Drinks sold<input type="number" min="0" step="1" value={units} onChange={e => setUnits(e.target.value)} required /></label>}<label>Amount in IDR<input type="number" min="1" step="1" value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 800000" required /></label><div className="modal-actions"><button type="button" className="secondary-btn" onClick={() => setShowEntryForm(false)}>Cancel</button><button className="primary-btn" disabled={busy}>Save record <Check size={15} /></button></div></form></div>}
    {showCapitalForm && <div className="modal-backdrop" onClick={() => setShowCapitalForm(false)}><form className="modal-card finance-modal" onClick={e => e.stopPropagation()} onSubmit={saveCapital}><div className="modal-top"><div><span className="eyebrow">Capital recovery</span><h2>Business starting figures</h2></div><button type="button" className="icon-button" onClick={() => setShowCapitalForm(false)}><X size={18} /></button></div><label>Initial investment to recover<input type="number" min="0" step="1" value={capital} onChange={e => setCapital(e.target.value)} placeholder="Enter the actual amount" required /></label><label>Profit calculation start date<input type="date" value={capitalDate} max={todayInTernate()} onChange={e => setCapitalDate(e.target.value)} required /></label><p className="finance-note">No investment estimate is prefilled. Enter the actual amount to calculate recovery percentage and timing.</p><div className="modal-actions"><button type="button" className="secondary-btn" onClick={() => setShowCapitalForm(false)}>Cancel</button><button className="primary-btn" disabled={busy}>Save <Check size={15} /></button></div></form></div>}
  </>
}

export function LiveDashboard({ sales, expenses, stock, setPage, t }: { sales: Row[]; expenses: Row[]; stock: Array<{ id: string; name: string; amount: number; unit: string; low: number }>; setPage: (page: 'reports' | 'inventory') => void; t: Translate }) {
  const revenue = sales.reduce((sum, sale) => sum + sale.amount, 0)
  const cost = expenses.reduce((sum, expense) => sum + expense.amount, 0)
  const low = stock.filter(item => item.amount <= item.low)
  return <><div className="page-heading"><div><span className="eyebrow">{new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jayapura', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date()).toUpperCase()} · TERNATE, WIT</span><h1>{t('overview')}<span>.</span></h1><p>{t('subtitle')}</p></div><span className="date-button"><CalendarDays size={15} />Ternate</span></div><div className="metric-grid"><Metric icon={<CircleDollarSign size={18} />} label={t('revenue')} value={money(revenue)} sub="Recorded sales"/><Metric icon={<ShoppingBag size={18} />} label={t('orders')} value={String(sales.length)} sub="Completed orders"/><Metric icon={<Wallet size={18} />} label={t('expensesToday')} value={money(cost)} sub="Recorded expenses"/><Metric icon={<ArrowUpRight size={18} />} label={t('net')} value={money(revenue-cost)} sub="Sales minus expenses"/></div><div className="lower-grid"><div className="panel transactions-panel"><div className="panel-header"><div><span className="eyebrow">SALES · TODAY</span><h2>{t('recent')}<span>.</span></h2></div><button className="panel-link" onClick={() => setPage('reports')}>{t('reports')} <ArrowUpRight size={13} /></button></div><div className="table-wrap"><table><thead><tr><th>ORDER</th><th>ITEMS</th><th>TIME</th><th>PAYMENT</th><th className="align-right">AMOUNT</th></tr></thead><tbody>{sales.slice(0, 6).map(sale => <tr key={sale.id}><td className="order-id">{sale.id}</td><td>{sale.items}</td><td>{sale.date}</td><td>{sale.payment}</td><td className="align-right amount-cell">{money(sale.amount)}</td></tr>)}</tbody></table></div>{sales.length === 0 && <p className="empty-logs">No sales recorded today.</p>}</div><div className="panel stock-panel"><div className="panel-header"><div><span className="eyebrow">INVENTORY</span><h2>{t('stockAlert')}<span>.</span></h2></div><button className="panel-link" onClick={() => setPage('inventory')}>{t('inventory')} <ArrowUpRight size={13} /></button></div>{low.map(item => <div className="stock-alert-row" key={item.id}><div className="stock-item-avatar">📦</div><div className="stock-item-copy"><b>{item.name}</b><small>{item.amount} {item.unit} remaining</small></div><span className="low-tag"><i />{t('low')}</span></div>)}{low.length === 0 && <div className="stock-allgood">All ingredients are above their minimum level.</div>}</div></div></>
}

function Metric({ icon, label, value, sub }: { icon: ReactNode; label: string; value: string; sub: string }) {
  return <div className="metric-card"><div className="metric-head"><span className="metric-icon green">{icon}</span></div><span className="metric-label">{label}</span><b className="metric-value">{value}</b><small className="metric-sub">{sub}</small></div>
}

export function LiveExpenses({ supabase, businessId, isAdmin, refreshKey, initialRange, onAdd, onEdit, t }: { supabase: SupabaseClient; businessId: string; isAdmin: boolean; refreshKey: number; initialRange?: { from: string; until: string } | null; onAdd: (day: string) => void; onEdit: (expense: { id: string; title: string; category: string; amount_idr: number; occurred_at: string }) => void; t: Translate }) {
  const today = todayInTernate()
  const [from, setFrom] = useState(initialRange?.from || today)
  const [until, setUntil] = useState(initialRange?.until || today)
  const [expenses, setExpenses] = useState<Array<{ id: string; title: string; category: string; amount_idr: number; occurred_at: string }>>([])
  const [manualCosts, setManualCosts] = useState<Array<{ id: string; title: string; entry_type: 'expense' | 'stock'; amount_idr: number; occurred_on: string }>>([])
  const [salesTotal, setSalesTotal] = useState(0)
  const [manualSalesTotal, setManualSalesTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [localRevision, setLocalRevision] = useState(0)
  const english = t('overview') === 'Overview'

  useEffect(() => { if (initialRange?.from && initialRange.until) { setFrom(initialRange.from); setUntil(initialRange.until) } }, [initialRange?.from, initialRange?.until])

  useEffect(() => {
    let active = true
    async function loadPeriod() {
      if (!from || !until || from > until) { setError(english ? 'Choose a start date on or before the end date.' : 'Pilih tanggal mulai yang tidak melewati tanggal akhir.'); setExpenses([]); setSalesTotal(0); setManualSalesTotal(0); setLoading(false); return }
      setLoading(true); setError('')
      const queries = await Promise.all([
        supabase.from('expenses').select('id,title,category,amount_idr,occurred_at').eq('business_id', businessId).gte('occurred_at', dateStartIso(from)).lt('occurred_at', dateEndIso(until)).order('occurred_at', { ascending: false }).limit(5000),
        supabase.from('sales').select('total_idr,status,created_at').eq('business_id', businessId).gte('created_at', dateStartIso(from)).lt('created_at', dateEndIso(until)).limit(5000),
        isAdmin ? supabase.from('business_financial_entries').select('id,title,entry_type,amount_idr,occurred_on').eq('business_id', businessId).in('entry_type', ['sales', 'expense', 'stock']).gte('occurred_on', from).lte('occurred_on', until).limit(5000) : Promise.resolve({ data: [], error: null } as any),
      ])
      if (!active) return
      const [expenseResult, salesResult, manualResult] = queries
      const failure = expenseResult.error || salesResult.error || manualResult.error
      if (failure) { setError(`${english ? 'Could not load expense accounts' : 'Gagal memuat data pengeluaran'}: ${failure.message}`); setLoading(false); return }
      setExpenses(expenseResult.data || [])
      setSalesTotal((salesResult.data || []).filter((sale: any) => sale.status !== 'cancelled').reduce((sum: number, sale: any) => sum + Number(sale.total_idr), 0))
      const manual = manualResult.data || []
      setManualSalesTotal(manual.filter((entry: any) => entry.entry_type === 'sales').reduce((sum: number, entry: any) => sum + Number(entry.amount_idr), 0))
      setManualCosts(manual.filter((entry: any) => entry.entry_type === 'expense' || entry.entry_type === 'stock'))
      setLoading(false)
    }
    void loadPeriod()
    return () => { active = false }
  }, [supabase, businessId, isAdmin, from, until, english, refreshKey, localRevision])

  const isStock = (category: string) => /^(ingredients?|bahan( baku)?|restock(ing)?|stock( purchases?)?|inventory)$/i.test(category.trim())
  const operatingExpenseTotal = expenses.filter(item => !isStock(item.category)).reduce((sum, item) => sum + Number(item.amount_idr), 0) + manualCosts.filter(item => item.entry_type === 'expense').reduce((sum, item) => sum + Number(item.amount_idr), 0)
  const stockPurchaseTotal = expenses.filter(item => isStock(item.category)).reduce((sum, item) => sum + Number(item.amount_idr), 0) + manualCosts.filter(item => item.entry_type === 'stock').reduce((sum, item) => sum + Number(item.amount_idr), 0)
  const expenseTotal = operatingExpenseTotal + stockPurchaseTotal
  const revenue = salesTotal + manualSalesTotal
  const netAfterExpenses = revenue - expenseTotal
  function selectDay(day: string) { setFrom(day); setUntil(day) }
  function selectThisMonth() { setFrom(monthStart(today)); setUntil(today) }
  function selectPreviousMonth() { const firstOfThisMonth = monthStart(today); const lastOfPreviousMonth = moveTernateDate(firstOfThisMonth, -1); setFrom(monthStart(lastOfPreviousMonth)); setUntil(lastOfPreviousMonth) }
  function addForSelectedDate() { onAdd(until) }
  async function deleteExpense(item: { id: string; title: string }) { if (!window.confirm(`${english ? 'Delete this expense?' : 'Hapus pengeluaran ini?'}\n${item.title}`)) return; const { error: deleteError } = await supabase.from('expenses').delete().eq('business_id', businessId).eq('id', item.id); if (deleteError) { setError(`${english ? 'Could not delete expense' : 'Gagal menghapus pengeluaran'}: ${deleteError.message}`); return } setLocalRevision(value => value + 1) }

  return <>
    <div className="page-heading"><div><span className="eyebrow">{english ? 'FINANCE · EXPENSES' : 'KEUANGAN · PENGELUARAN'}</span><h1>{t('expenses')}<span>.</span></h1><p>{english ? 'Record expenses on their actual dates and review the net for any period.' : 'Catat pengeluaran sesuai tanggalnya dan lihat saldo bersih untuk periode pilihan.'}</p></div><button className="primary-btn" onClick={addForSelectedDate}><Plus size={16} />{english ? `Add expense for ${dateRangeLabel(until)}` : `Tambah pengeluaran · ${dateRangeLabel(until)}`}</button></div>
    <section className="finance-filter panel expenses-period-filter"><div><span className="eyebrow">{english ? 'REPORTING PERIOD' : 'PERIODE LAPORAN'}</span><b>{english ? 'Pick a day or review a full month' : 'Pilih satu hari atau tinjau sebulan penuh'}</b></div><label>{english ? 'From' : 'Dari'}<input type="date" value={from} max={until} onChange={e => setFrom(e.target.value)} /></label><label>{english ? 'To' : 'Sampai'}<input type="date" value={until} min={from} max={today} onChange={e => setUntil(e.target.value)} /></label><button className="secondary-btn" onClick={() => selectDay(today)}>{english ? 'Today' : 'Hari ini'}</button><button className="secondary-btn" onClick={selectThisMonth}>{english ? 'This month' : 'Bulan ini'}</button><button className="secondary-btn" onClick={selectPreviousMonth}>{english ? 'Last month' : 'Bulan lalu'}</button></section>
    {error && <div className="finance-error"><ShieldCheck size={18} /><div><b>{english ? 'Expense data could not be loaded' : 'Data pengeluaran tidak dapat dimuat'}</b><p>{error}</p></div></div>}
    <section className="finance-kpis expenses-kpis"><div className="finance-kpi"><span><Wallet size={16} />{english ? 'Total spending' : 'Total pengeluaran'}</span><b>{money(expenseTotal)}</b><small>{expenses.length + manualCosts.length} {english ? 'expense and stock records' : 'catatan pengeluaran dan stok'}</small></div><div className="finance-kpi"><span><Wallet size={16} />{english ? 'Operating expenses' : 'Biaya operasional'}</span><b>{money(operatingExpenseTotal)}</b><small>{english ? 'Utilities, wages, ice, and other daily costs' : 'Listrik, air, es, upah, dan biaya harian lainnya'}</small></div><div className="finance-kpi"><span><ArrowDownLeft size={16} />{english ? 'Stock purchases' : 'Pembelian stok'}</span><b>{money(stockPurchaseTotal)}</b><small>{english ? 'Ingredients and restocking' : 'Bahan baku dan pengisian stok'}</small></div><div className="finance-kpi"><span><CircleDollarSign size={16} />{english ? 'Recorded sales' : 'Penjualan tercatat'}</span><b>{money(revenue)}</b><small>{english ? 'POS sales and historical sales entries' : 'Pesanan POS dan catatan penjualan lama'}</small></div><div className={`finance-kpi ${netAfterExpenses < 0 ? 'expense-net-loss' : 'expense-net-positive'}`}><span><ArrowDownLeft size={16} />{english ? 'Cash after spending' : 'Sisa setelah pengeluaran'}</span><b>{money(netAfterExpenses)}</b><small>{english ? 'Sales minus operating costs and stock purchases' : 'Penjualan dikurangi biaya operasional dan stok'}</small></div></section>
    <section className="panel expense-list expenses-range-list"><div className="panel-header"><div><span className="eyebrow">{english ? 'EXPENSE LEDGER' : 'DAFTAR PENGELUARAN'}</span><h2>{english ? 'Expenses by date' : 'Pengeluaran berdasarkan tanggal'}<span>.</span></h2></div><span className="activity-count">{dateRangeLabel(from)} — {dateRangeLabel(until)}</span></div><div className="table-wrap"><table><thead><tr><th>{english ? 'DATE' : 'TANGGAL'}</th><th>{english ? 'DESCRIPTION' : 'KETERANGAN'}</th><th>{english ? 'CATEGORY' : 'KATEGORI'}</th><th className="align-right">{english ? 'AMOUNT' : 'JUMLAH'}</th>{isAdmin && <th className="align-right">{english ? 'ACTIONS' : 'TINDAKAN'}</th>}</tr></thead><tbody>{[...expenses.map(item => ({ ...item, source: 'expense' as const })), ...manualCosts.map(item => ({ id: item.id, title: item.title, category: item.entry_type === 'stock' ? 'Stock purchase' : 'Operating expense', amount_idr: item.amount_idr, occurred_at: `${item.occurred_on}T12:00:00+09:00`, source: 'finance' as const }))].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).map(item => <tr key={`${item.source}-${item.id}`}><td>{new Intl.DateTimeFormat(english ? 'en-US' : 'id-ID', { timeZone: 'Asia/Jayapura', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.occurred_at))}</td><td>{item.title}</td><td>{item.category}</td><td className="align-right amount-cell">{money(Number(item.amount_idr))}</td>{isAdmin && <td className="align-right expense-row-actions">{item.source === 'expense' ? <><button className="icon-button" aria-label={english ? `Edit ${item.title}` : `Ubah ${item.title}`} title={english ? 'Edit expense' : 'Ubah pengeluaran'} onClick={() => onEdit(item)}><Pencil size={14} /></button><button className="icon-button expense-delete-button" aria-label={english ? `Delete ${item.title}` : `Hapus ${item.title}`} title={english ? 'Delete expense' : 'Hapus pengeluaran'} onClick={() => void deleteExpense(item)}><Trash2 size={14} /></button></> : <span className="finance-entry-source">{english ? 'Edit in Finance' : 'Ubah di Finance'}</span>}</td>}</tr>)}</tbody><tfoot><tr><td colSpan={isAdmin ? 4 : 3}>{english ? 'Period total' : 'Total periode'}</td><td className="align-right amount-cell">{money(expenseTotal)}</td>{isAdmin && <td />}</tr></tfoot></table></div>{loading ? <div className="finance-loading">{english ? 'Loading period totals…' : 'Memuat total periode…'}</div> : expenses.length + manualCosts.length === 0 && <p className="empty-logs">{english ? 'No expenses recorded in this date range.' : 'Belum ada pengeluaran pada rentang tanggal ini.'}</p>}</section>
    {!isAdmin && <p className="finance-note expenses-scope-note">{english ? 'Your account only shows sales and expense records allowed by your staff permissions.' : 'Akun ini hanya menampilkan catatan penjualan dan pengeluaran sesuai izin staf.'}</p>}
  </>
}

export function LiveReports({ sales, expenses, t }: { sales: Row[]; expenses: Row[]; t: Translate }) {
  const english = t('overview') === 'Overview'
  const revenue = sales.reduce((sum, sale) => sum + sale.amount, 0)
  const costs = expenses.reduce((sum, item) => sum + item.amount, 0)
  const byMethod = ['Cash', 'QRIS', 'Bank Transfer', 'Credit/Debit Card', 'Transfer'].map(method => [method, sales.filter(sale => sale.payment === method).reduce((sum, sale) => sum + sale.amount, 0)] as const)
  return <><div className="page-heading"><div><span className="eyebrow">{english ? 'REPORTS · LIVE DATA' : 'LAPORAN · DATA AKTUAL'}</span><h1>{t('reports')}<span>.</span></h1><p>{english ? 'Today’s transactions, using Ternate local time.' : 'Transaksi aktual hari ini, menurut waktu Ternate.'}</p></div><span className="date-button"><CalendarDays size={15} />{new Intl.DateTimeFormat(english ? 'en-US' : 'id-ID', { timeZone: 'Asia/Jayapura', dateStyle: 'medium' }).format(new Date())}</span></div><div className="metric-grid"><Metric icon={<CircleDollarSign size={18} />} label={t('revenue')} value={money(revenue)} sub={english ? 'recorded sales' : 'rekaman aktual'}/><Metric icon={<ShoppingBag size={18} />} label={t('orders')} value={String(sales.length)} sub={english ? 'completed orders' : 'pesanan selesai'}/><Metric icon={<Wallet size={18} />} label={t('expensesToday')} value={money(costs)} sub={english ? 'recorded expenses' : 'entri aktual'}/><Metric icon={<ArrowUpRight size={18} />} label={t('net')} value={money(revenue - costs)} sub={english ? 'sales minus expenses' : 'penjualan dikurangi biaya'}/></div><div className="panel expense-list"><div className="panel-header"><div><span className="eyebrow">{english ? 'PAYMENTS · TODAY' : 'PEMBAYARAN · HARI INI'}</span><h2>{t('reports')}<span>.</span></h2></div></div><div className="inventory-summary">{byMethod.map(([method, total]) => <div key={method}><span>{method.toUpperCase()}</span><b>{money(total)}</b><small>{english ? 'recorded sales' : 'penjualan tercatat'}</small></div>)}</div><div className="table-wrap"><table><thead><tr><th>{english ? 'ORDER' : 'PESANAN'}</th><th>{english ? 'ITEMS' : 'ITEM'}</th><th>{english ? 'TIME' : 'WAKTU'}</th><th>{english ? 'PAYMENT' : 'METODE'}</th><th className="align-right">{t('amount')}</th></tr></thead><tbody>{sales.map(sale => <tr key={sale.id}><td className="order-id">{sale.id}</td><td>{sale.items}</td><td>{sale.date}</td><td>{sale.payment}</td><td className="align-right amount-cell">{money(sale.amount)}</td></tr>)}</tbody></table></div>{sales.length === 0 && <p className="empty-logs">{english ? 'No sales recorded today.' : 'Belum ada penjualan hari ini.'}</p>}</div></>
}

export function LiveTeam({ team, t }: { team: Array<{ id: string; full_name: string; role: string; active: boolean; created_at: string }>; t: Translate }) {
  return <><div className="page-heading"><div><span className="eyebrow">TEAM · ACCESS</span><h1>{t('team')}<span>.</span></h1><p>Team member profiles and access roles for this business.</p></div><div className="primary-btn"><Plus size={16} />Manage access in Supabase</div></div><div className="sample-notice"><ShieldCheck size={15} /><span>Invite staff through Supabase Auth, then assign the cashier role. Each staff member keeps their own password.</span></div><div className="panel team-panel"><div className="panel-header"><div><span className="eyebrow">TEAM MEMBERS</span><h2>{t('team')}<span>.</span></h2></div><span className="activity-count">{team.length} PROFILE{team.length === 1 ? '' : 'S'}</span></div>{team.map(person => <div className="team-row" key={person.id}><div className={`avatar ${person.role === 'admin' ? 'team-admin' : 'team-cashier'}`}>{person.full_name.split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase()}</div><div className="team-person"><b>{person.full_name}</b><small>Joined {new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jayapura', dateStyle: 'medium' }).format(new Date(person.created_at))}</small></div><span className={`role-pill ${person.role === 'admin' ? 'role-admin' : 'role-cashier'}`}>{person.role}</span><span className="team-last-active">{person.active ? 'Active' : 'Disabled'}</span></div>)}{team.length === 0 && <p className="empty-logs">No staff profiles yet.</p>}</div></>
}

export function LiveInventory({ stock, products, onAddStock, onAddIngredient, onSaveRecipe, onQuickAdd, t }: { stock: Array<{ id: string; name: string; amount: number; unit: string; low: number; cost: number }>; products: Array<{ id: string | number; name: string; recipe: Record<string, number> }>; onAddStock: () => void; onAddIngredient: () => void; onSaveRecipe: (productId: string, ingredientId: string, quantity: number) => void; onQuickAdd: (id: string) => void; t: Translate }) {
  const [productId, setProductId] = useState('')
  const [ingredientId, setIngredientId] = useState('')
  const [quantity, setQuantity] = useState('')
  const selectedProduct = products.find(item => item.id === productId) ?? products[0]
  const lowCount = stock.filter(item => item.amount <= item.low).length
  const value = stock.reduce((sum, item) => sum + item.amount * item.cost, 0)
  return <><div className="page-heading"><div><span className="eyebrow">OPERATIONS · INGREDIENTS</span><h1>{t('inventory')}<span>.</span></h1><p>Current ingredient levels and recipe consumption.</p></div><div className="top-actions"><button className="secondary-btn" onClick={onAddIngredient}><Plus size={16} />Add ingredient</button><button className="primary-btn" onClick={onAddStock}><Plus size={16} />{t('addStock')}</button></div></div><div className="inventory-summary"><div><span>ACTIVE INGREDIENTS</span><b>{stock.length}</b><small>tracked items</small></div><div><span>LOW STOCK</span><b className="summary-alert">{lowCount}</b><small>needs attention</small></div><div><span>ESTIMATED VALUE</span><b>{money(value)}</b><small>based on unit cost</small></div></div><div className="panel inventory-panel"><div className="table-wrap"><table className="inventory-table"><thead><tr><th>INGREDIENT</th><th>QUANTITY</th><th>{t('status')}</th><th className="align-right">ACTIONS</th></tr></thead><tbody>{stock.map(item => <tr key={item.id}><td><div className="ingredient-cell"><span className="ingredient-icon">📦</span><div><b>{item.name}</b><small>Minimum {item.low} {item.unit}</small></div></div></td><td>{item.amount.toLocaleString('en-US')} {item.unit}</td><td><span className={`status-pill ${item.amount <= item.low ? 'status-low' : 'status-good'}`}><i />{item.amount <= item.low ? t('low') : t('inStock')}</span></td><td className="align-right"><button className="small-action" onClick={() => onQuickAdd(item.id)}><Plus size={14} />{t('addStock')} 500</button></td></tr>)}</tbody></table></div>{stock.length === 0 && <p className="empty-logs">Add ingredients in the database first.</p>}</div><div className="panel expense-list recipe-manager"><div className="panel-header"><div><span className="eyebrow">MENU · STOCK USAGE</span><h2>Set menu recipes<span>.</span></h2></div></div><p className="recipe-help">Enter the ingredient quantity used for one serving. Use the same unit as the ingredient (g, ml, or pcs). Cashiers cannot save a sale when no recipe is configured.</p>{!stock.length ? <div className="empty-logs">Add ingredients first, then configure each menu recipe.</div> : <><div className="recipe-form"><label>Menu item<select value={selectedProduct?.id ?? ''} onChange={e => setProductId(e.target.value)}>{products.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Ingredient<select value={ingredientId || stock[0]?.id || ''} onChange={e => setIngredientId(e.target.value)}>{stock.map(item => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}</select></label><label>Quantity per serving<input type="number" min="0.001" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)} placeholder="e.g. 18" /></label><button className="primary-btn" disabled={!selectedProduct || !stock.length || Number(quantity) <= 0} onClick={() => { if (selectedProduct && stock.length && Number(quantity) > 0) { onSaveRecipe(String(selectedProduct.id), ingredientId || stock[0].id, Number(quantity)); setQuantity('') } }}>Save recipe <Plus size={15} /></button></div>{selectedProduct && <div className="recipe-current"><b>{selectedProduct.name}</b>{Object.entries(selectedProduct.recipe).length ? Object.entries(selectedProduct.recipe).map(([id, amount]) => { const ingredient = stock.find(item => item.id === id); return <span key={id}>{ingredient?.name ?? 'Ingredient'} · {amount} {ingredient?.unit ?? ''}</span> }) : <small>No ingredients configured yet.</small>}</div>}</>}</div></>
}

