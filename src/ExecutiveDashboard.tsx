import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays, Check, ChevronLeft, ChevronRight, CircleDollarSign, Coffee, CreditCard, Download, Package, RefreshCw, Search, ShoppingBag, TrendingDown, TrendingUp, Wallet } from 'lucide-react'

type StockItem = { id: string; name: string; amount: number; unit: string; low: number }
type Sale = { id: string; total_idr: number; payment_method: string; created_at: string; status: string; cashier_id: string; sale_items: Array<{ product_id: string; product_name: string; quantity: number; line_total_idr: number }> }
type Expense = { id: string; title: string; category: string; amount_idr: number; occurred_at: string }
type DayRow = { date: string; orders: number; drinks: number; revenue: number; cogs: number; gross: number; expenses: number; net: number }
type FinanceEntry = { id: string; entry_type: 'sales' | 'expense' | 'stock'; title: string; amount_idr: number; units: number; occurred_on: string }
type ProductRow = { id: string; name: string; quantity: number; revenue: number; cost: number; costAvailable: boolean }
type Period = 'today' | '7d' | '30d' | 'custom'
const zone = 'Asia/Jayapura'
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date())
const addDays = (value: string, days: number) => { const d = new Date(`${value}T12:00:00+09:00`); d.setDate(d.getDate() + days); return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d) }
const startIso = (day: string) => new Date(`${day}T00:00:00+09:00`).toISOString()
const endIso = (day: string) => new Date(`${addDays(day, 1)}T00:00:00+09:00`).toISOString()
const money = (n: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number.isFinite(n) ? n : 0)
const dateLabel = (value: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00+09:00`))
const isStockExpense = (category: string) => ['ingredients', 'bahan', 'restock', 'stock', 'inventory'].includes(category.trim().toLowerCase())
const pct = (current: number, previous: number) => previous ? ((current - previous) / Math.abs(previous)) * 100 : current ? 100 : 0

export function ExecutiveDashboard({ supabase, businessId, userId, stock, setPage, notify }: { supabase: SupabaseClient; businessId: string; userId: string; stock: StockItem[]; setPage: (page: 'reports' | 'inventory') => void; notify: (message: string, duration?: number) => void }) {
  const [period, setPeriod] = useState<Period>('7d')
  const [from, setFrom] = useState(addDays(today(), -6))
  const [until, setUntil] = useState(today())
  const [customFrom, setCustomFrom] = useState(addDays(today(), -6))
  const [customUntil, setCustomUntil] = useState(today())
  const [sales, setSales] = useState<Sale[]>([])
  const [previousSales, setPreviousSales] = useState<Sale[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [previousExpenses, setPreviousExpenses] = useState<Expense[]>([])
  const [manualEntries, setManualEntries] = useState<FinanceEntry[]>([])
  const [previousManualEntries, setPreviousManualEntries] = useState<FinanceEntry[]>([])
  const [cogs, setCogs] = useState(0)
  const [previousCogs, setPreviousCogs] = useState(0)
  const [costIncomplete, setCostIncomplete] = useState(false)
  const [ingredientCosts, setIngredientCosts] = useState<Record<string, number>>({})
  const [recipes, setRecipes] = useState<Array<{ product_id: string; ingredient_id: string; quantity: number }>>([])
  const [cashiers, setCashiers] = useState<Record<string, string>>({})
  const [monthlyTarget, setMonthlyTarget] = useState(0)
  const [targetInput, setTargetInput] = useState('')
  const [savingTarget, setSavingTarget] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [chartType, setChartType] = useState<'line' | 'bar' | 'area'>('line')
  const [visible, setVisible] = useState({ revenue: true, gross: true, net: true, costs: true })
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'newest' | 'revenue' | 'profit'>('newest')
  const [page, setTablePage] = useState(0)
  const [detail, setDetail] = useState<DayRow | null>(null)

  const setPreset = (next: Period) => {
    setPeriod(next)
    if (next === 'today') { setFrom(today()); setUntil(today()) }
    if (next === '7d') { setFrom(addDays(today(), -6)); setUntil(today()) }
    if (next === '30d') { setFrom(addDays(today(), -29)); setUntil(today()) }
  }
  const applyCustom = () => {
    if (!customFrom || !customUntil || customUntil < customFrom) { notify('Choose a valid start and end date.'); return }
    setFrom(customFrom); setUntil(customUntil); setPeriod('custom')
  }

  const refresh = useCallback(async () => {
    setLoading(true); setError('')
    const rangeDays = Math.max(1, Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1)
    const previousUntil = addDays(from, -1)
    const previousFrom = addDays(previousUntil, -(rangeDays - 1))
    const [salesResult, expensesResult, ingredientsResult, recipesResult, entriesResult, teamResult, settingsResult, monthResult, monthEntriesResult] = await Promise.all([
      supabase.from('sales').select('id,total_idr,payment_method,created_at,cashier_id,sale_items(product_id,product_name,quantity,line_total_idr)').eq('business_id', businessId).gte('created_at', startIso(previousFrom)).lt('created_at', endIso(until)).order('created_at', { ascending: false }).limit(5000),
      supabase.from('expenses').select('id,title,category,amount_idr,occurred_at').eq('business_id', businessId).gte('occurred_at', startIso(previousFrom)).lt('occurred_at', endIso(until)).order('occurred_at', { ascending: false }).limit(5000),
      supabase.from('ingredients').select('id,unit_cost_idr').eq('business_id', businessId),
      supabase.from('recipes').select('product_id,ingredient_id,quantity').eq('business_id', businessId),
      supabase.from('business_financial_entries').select('id,entry_type,title,amount_idr,units,occurred_on').eq('business_id', businessId).gte('occurred_on', previousFrom).lte('occurred_on', until).order('occurred_on', { ascending: false }).limit(5000),
      supabase.from('profiles').select('id,full_name').eq('business_id', businessId),
      supabase.from('business_financial_settings').select('monthly_revenue_target_idr').eq('business_id', businessId).maybeSingle(),
      supabase.from('sales').select('id,total_idr,created_at').eq('business_id', businessId).gte('created_at', startIso(`${today().slice(0, 7)}-01`)).lt('created_at', endIso(today())).limit(5000),
      supabase.from('business_financial_entries').select('id,entry_type,amount_idr,occurred_on').eq('business_id', businessId).eq('entry_type', 'sales').gte('occurred_on', `${today().slice(0, 7)}-01`).lte('occurred_on', today()).limit(5000),
    ])
    const failed = [salesResult, expensesResult, ingredientsResult, recipesResult, entriesResult, teamResult].find(r => r.error)
    if (failed?.error) { setError(`Could not load dashboard data: ${failed.error.message}`); setLoading(false); return }
    const inRange = (rows: any[]) => (rows || []).filter((s: any) => s.status !== 'cancelled')
    const allSales = inRange(salesResult.data || []) as Sale[]
    const current = allSales.filter(s => s.created_at >= startIso(from) && s.created_at < endIso(until))
    const prior = allSales.filter(s => s.created_at >= startIso(previousFrom) && s.created_at < endIso(previousUntil))
    const allExpenses = (expensesResult.data || []) as Expense[]
    const currentExpenses = allExpenses.filter(e => e.occurred_at >= startIso(from) && e.occurred_at < endIso(until))
    const priorExpenses = allExpenses.filter(e => e.occurred_at >= startIso(previousFrom) && e.occurred_at < endIso(previousUntil))
    const unitCosts = new Map((ingredientsResult.data || []).map((i: any) => [i.id, Number(i.unit_cost_idr)]))
    const allRecipes = (recipesResult.data || []) as Array<{ product_id: string; ingredient_id: string; quantity: number }>
    setRecipes(allRecipes)
    setIngredientCosts(Object.fromEntries([...unitCosts.entries()].map(([id, value]) => [String(id), Number(value)])))
    const allEntries = (entriesResult.data || []) as FinanceEntry[]
    const currentEntries = allEntries.filter(e => e.occurred_on >= from && e.occurred_on <= until)
    const priorEntries = allEntries.filter(e => e.occurred_on >= previousFrom && e.occurred_on <= previousUntil)
    const costFor = (rows: Sale[]) => rows.reduce((result, sale) => {
      for (const item of sale.sale_items || []) {
        const productRecipe = allRecipes.filter(recipe => recipe.product_id === item.product_id)
        if (!productRecipe.length) { result.unknown = true; continue }
        for (const recipe of productRecipe) {
          const unitCost = unitCosts.get(recipe.ingredient_id)
          if (typeof unitCost !== 'number' || unitCost <= 0) result.unknown = true
          result.cost += Number(item.quantity) * Number(recipe.quantity) * (typeof unitCost === 'number' ? unitCost : 0)
        }
      }
      return result
    }, { cost: 0, unknown: false })
    const currentCogs = costFor(current), priorCost = costFor(prior)
    setSales(current); setPreviousSales(prior); setExpenses(currentExpenses); setPreviousExpenses(priorExpenses)
    setManualEntries(currentEntries); setPreviousManualEntries(priorEntries)
    setCogs(currentCogs.cost); setPreviousCogs(priorCost.cost); setCostIncomplete(currentCogs.unknown || priorCost.unknown || currentEntries.some(e => e.entry_type === 'sales') || priorEntries.some(e => e.entry_type === 'sales'))
    setCashiers(Object.fromEntries((teamResult.data || []).map((p: any) => [p.id, p.full_name])))
    const savedTarget = Number(settingsResult.data?.monthly_revenue_target_idr || 0)
    setMonthlyTarget(savedTarget); setTargetInput(savedTarget ? String(savedTarget) : '')
    if (settingsResult.error && !settingsResult.error.message.includes('monthly_revenue_target_idr')) setError(`Dashboard loaded, but target settings could not be read: ${settingsResult.error.message}`)
    const monthRevenue = inRange(monthResult.data || []).reduce((sum: number, s: any) => sum + Number(s.total_idr), 0) + (monthEntriesResult.data || []).reduce((sum: number, e: any) => sum + Number(e.amount_idr), 0)
    setMonthRevenueValue(monthRevenue)
    setLoading(false)
  }, [supabase, businessId, from, until])
  const [monthRevenueValue, setMonthRevenueValue] = useState(0)
  useEffect(() => { void refresh() }, [refresh])

  const posRevenue = sales.reduce((n, s) => n + Number(s.total_idr), 0)
  const priorPosRevenue = previousSales.reduce((n, s) => n + Number(s.total_idr), 0)
  const revenue = posRevenue + manualEntries.filter(e => e.entry_type === 'sales').reduce((n, e) => n + Number(e.amount_idr), 0)
  const priorRevenue = priorPosRevenue + previousManualEntries.filter(e => e.entry_type === 'sales').reduce((n, e) => n + Number(e.amount_idr), 0)
  const drinksSold = sales.reduce((n, sale) => n + (sale.sale_items || []).reduce((items, item) => items + Number(item.quantity), 0), 0) + manualEntries.filter(e => e.entry_type === 'sales').reduce((n, e) => n + Number(e.units), 0)
  const priorDrinksSold = previousSales.reduce((n, sale) => n + (sale.sale_items || []).reduce((items, item) => items + Number(item.quantity), 0), 0) + previousManualEntries.filter(e => e.entry_type === 'sales').reduce((n, e) => n + Number(e.units), 0)
  const operating = expenses.filter(e => !isStockExpense(e.category)).reduce((n, e) => n + Number(e.amount_idr), 0) + manualEntries.filter(e => e.entry_type === 'expense').reduce((n, e) => n + Number(e.amount_idr), 0)
  const priorOperating = previousExpenses.filter(e => !isStockExpense(e.category)).reduce((n, e) => n + Number(e.amount_idr), 0) + previousManualEntries.filter(e => e.entry_type === 'expense').reduce((n, e) => n + Number(e.amount_idr), 0)
  const stockPurchases = expenses.filter(e => isStockExpense(e.category)).reduce((n, e) => n + Number(e.amount_idr), 0) + manualEntries.filter(e => e.entry_type === 'stock').reduce((n, e) => n + Number(e.amount_idr), 0)
  const priorStockPurchases = previousExpenses.filter(e => isStockExpense(e.category)).reduce((n, e) => n + Number(e.amount_idr), 0) + previousManualEntries.filter(e => e.entry_type === 'stock').reduce((n, e) => n + Number(e.amount_idr), 0)
  const gross = revenue - cogs, priorGross = priorRevenue - previousCogs
  const net = gross - operating, priorNet = priorGross - priorOperating
  const cashAfterSpending = revenue - operating - stockPurchases
  const priorCashAfterSpending = priorRevenue - priorOperating - priorStockPurchases
  const allCosts = cogs + operating
  const averageOrder = sales.length ? posRevenue / sales.length : 0
  const productRows = useMemo(() => {
    const map = new Map<string, ProductRow>()
    const unitCostByProduct = new Map<string, number>()
    recipes.forEach(recipe => unitCostByProduct.set(recipe.product_id, (unitCostByProduct.get(recipe.product_id) || 0) + Number(recipe.quantity) * (ingredientCosts[recipe.ingredient_id] || 0)))
    sales.forEach(s => (s.sale_items || []).forEach(item => {
      const itemRecipes = recipes.filter(recipe => recipe.product_id === item.product_id)
      const row = map.get(item.product_id) || { id: item.product_id, name: item.product_name, quantity: 0, revenue: 0, cost: 0, costAvailable: itemRecipes.length > 0 && itemRecipes.every(recipe => Number(ingredientCosts[recipe.ingredient_id]) > 0) }
      row.quantity += Number(item.quantity); row.revenue += Number(item.line_total_idr); row.cost += Number(item.quantity) * (unitCostByProduct.get(item.product_id) || 0); map.set(item.product_id, row)
    }))
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 6)
  }, [sales, recipes, ingredientCosts])
  const paymentRows = useMemo(() => {
    const map = new Map<string, number>()
    sales.forEach(s => map.set(s.payment_method, (map.get(s.payment_method) || 0) + Number(s.total_idr)))
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [sales])
  const dailyRows = useMemo(() => {
    const map = new Map<string, DayRow>()
    const get = (day: string) => { const d = map.get(day) || { date: day, orders: 0, drinks: 0, revenue: 0, cogs: 0, gross: 0, expenses: 0, net: 0 }; map.set(day, d); return d }
    sales.forEach(s => { const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(s.created_at)); const d = get(day); d.orders++; d.revenue += Number(s.total_idr); (s.sale_items || []).forEach(item => { d.drinks += Number(item.quantity); recipes.filter(recipe => recipe.product_id === item.product_id).forEach(recipe => { d.cogs += Number(item.quantity) * Number(recipe.quantity) * (ingredientCosts[recipe.ingredient_id] || 0) }) }) })
    manualEntries.forEach(e => { const d = get(e.occurred_on); if (e.entry_type === 'sales') { d.revenue += Number(e.amount_idr); d.drinks += Number(e.units) } else if (e.entry_type === 'expense') d.expenses += Number(e.amount_idr) })
    expenses.filter(e => !isStockExpense(e.category)).forEach(e => { const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(e.occurred_at)); get(day).expenses += Number(e.amount_idr) })
    for (let day = from; day <= until; day = addDays(day, 1)) get(day)
    const days = [...map.values()]
    days.forEach(d => { d.gross = d.revenue - d.cogs; d.net = d.gross - d.expenses })
    return days.sort((a, b) => b.date.localeCompare(a.date))
  }, [sales, expenses, manualEntries, recipes, ingredientCosts, from, until])
  const filteredDays = useMemo(() => dailyRows.filter(d => !search || `${d.date} ${dateLabel(d.date)}`.toLowerCase().includes(search.toLowerCase())).sort((a, b) => sort === 'newest' ? b.date.localeCompare(a.date) : sort === 'revenue' ? b.revenue - a.revenue : b.net - a.net), [dailyRows, search, sort])
  const totalPages = Math.max(1, Math.ceil(filteredDays.length / 8))
  const pageRows = filteredDays.slice(page * 8, page * 8 + 8)
  const chartRows = useMemo(() => {
    const sorted = [...dailyRows].sort((a, b) => a.date.localeCompare(b.date))
    if (period === 'today') {
      return Array.from({ length: 24 }, (_, hour) => {
        const group = sales.filter(s => Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(s.created_at))) === hour)
        const salesTotal = group.reduce((sum, s) => sum + Number(s.total_idr), 0)
        const dailyCostShare = revenue ? allCosts * salesTotal / revenue : 0
        return { label: `${String(hour).padStart(2, '0')}:00`, revenue: salesTotal, gross: salesTotal - dailyCostShare * (cogs / (allCosts || 1)), net: salesTotal - dailyCostShare, costs: dailyCostShare }
      }).filter((x, i) => x.revenue || i >= 7 && i <= 22)
    }
    if (sorted.length <= 30) return sorted.map(d => ({ label: d.date.slice(5), revenue: d.revenue, gross: d.gross, net: d.net, costs: d.cogs + d.expenses }))
    const weekly = sorted.length <= 90
    const buckets = new Map<string, typeof sorted[number]>()
    sorted.forEach((day, index) => {
      const key = weekly ? `Week ${Math.floor(index / 7) + 1}` : day.date.slice(0, 7)
      const bucket = buckets.get(key) || { date: key, orders: 0, drinks: 0, revenue: 0, cogs: 0, gross: 0, expenses: 0, net: 0 }
      bucket.orders += day.orders; bucket.drinks += day.drinks; bucket.revenue += day.revenue; bucket.cogs += day.cogs; bucket.expenses += day.expenses; bucket.gross += day.gross; bucket.net += day.net; buckets.set(key, bucket)
    })
    return [...buckets.entries()].map(([label, d]) => ({ label: weekly ? label : label.slice(2), revenue: d.revenue, gross: d.gross, net: d.net, costs: d.cogs + d.expenses }))
  }, [dailyRows, sales, period, revenue, allCosts, cogs])
  const heat = useMemo(() => {
    const cells = Array.from({ length: 7 * 15 }, () => ({ orders: 0, revenue: 0 }))
    sales.forEach(s => { const date = new Date(s.created_at); const dayName = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short' }).format(date); const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(dayName); const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(date)); if (weekday >= 0 && hour >= 7 && hour <= 21) { const cell = cells[weekday * 15 + hour - 7]; cell.orders++; cell.revenue += Number(s.total_idr) } })
    return cells
  }, [sales])
  const heatMax = Math.max(1, ...heat.map(h => h.orders))
  const weekdayTotals = Array.from({ length: 7 }, (_, d) => heat.slice(d * 15, d * 15 + 15).reduce((sum, cell) => sum + cell.revenue, 0))
  const bestDayIndex = weekdayTotals.indexOf(Math.max(...weekdayTotals)), lowDayIndex = weekdayTotals.indexOf(Math.min(...weekdayTotals))
  const hourTotals = Array.from({ length: 15 }, (_, h) => heat.reduce((sum, cell, i) => i % 15 === h ? sum + cell.orders : sum, 0))
  const busiestHour = hourTotals.indexOf(Math.max(...hourTotals)) + 7
  const margin = revenue ? (net / revenue) * 100 : 0
  const expenseShare = revenue ? (operating / revenue) * 100 : 0
  const cogsShare = revenue ? (cogs / revenue) * 100 : 0
  const daysInMonth = new Date(Number(today().slice(0, 4)), Number(today().slice(5, 7)), 0).getDate()
  const remainingDays = daysInMonth - Number(today().slice(8, 10))
  const targetProgress = monthlyTarget > 0 ? Math.min(100, monthRevenueValue / monthlyTarget * 100) : 0
  const recent = [...sales].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6)

  async function saveTarget(e: React.FormEvent) {
    e.preventDefault(); const value = Number(targetInput)
    if (!Number.isSafeInteger(value) || value < 0) { notify('Enter a valid monthly target in IDR.'); return }
    setSavingTarget(true)
    const { error: saveError } = await supabase.from('business_financial_settings').upsert({ business_id: businessId, monthly_revenue_target_idr: value, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: 'business_id' })
    setSavingTarget(false)
    if (saveError) notify(`Could not save monthly target: ${saveError.message}`)
    else { setMonthlyTarget(value); notify('Monthly revenue target saved.') }
  }
  function downloadCsv() {
    const header = ['Date', 'POS orders', 'Drinks sold', 'Revenue IDR', 'Estimated COGS IDR', 'Gross profit IDR', 'Operating expenses IDR', 'Net profit IDR', 'Margin percent']
    const lines = [header, ...filteredDays.map(d => [d.date, d.orders, d.drinks, Math.round(d.revenue), Math.round(d.cogs), Math.round(d.gross), Math.round(d.expenses), Math.round(d.net), d.revenue ? (d.net / d.revenue * 100).toFixed(1) : '0'])]
    const csv = lines.map(row => row.map(v => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\r\n')
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })); link.download = `selero-financial-report-${from}-${until}.csv`; link.click(); URL.revokeObjectURL(link.href)
  }
  function exportPdf() {
    const safe = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
    const rows = filteredDays.map(d => `<tr><td>${safe(dateLabel(d.date))}</td><td>${d.orders}</td><td>${d.drinks}</td><td>${money(d.revenue)}</td><td>${money(d.cogs)}</td><td>${money(d.gross)}</td><td>${money(d.expenses)}</td><td>${money(d.net)}</td><td>${d.revenue ? `${(d.net / d.revenue * 100).toFixed(1)}%` : '—'}</td></tr>`).join('')
    const printView = window.open('', '_blank')
    if (!printView) { notify('Allow pop-ups to export this report as PDF.'); return }
    printView.document.write(`<!doctype html><html><head><title>Selero Coffee financial report</title><meta charset="utf-8"><style>body{font:12px Arial,sans-serif;color:#17251c;padding:28px}h1{margin:0 0 4px;font-size:22px}p{color:#64748b;margin:0 0 20px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:9px;border-bottom:1px solid #dfe7df;white-space:nowrap}th{background:#edf5ed;color:#35533c;font-size:10px}td{font-size:10px}.foot{margin-top:14px;color:#64748b;font-size:9px}@media print{body{padding:0}}</style></head><body><h1>Selero Coffee · Daily Financial Report</h1><p>${safe(from)} — ${safe(until)} · Ternate, Indonesia (WIT)</p><table><thead><tr><th>Date</th><th>POS orders</th><th>Drinks sold</th><th>Revenue</th><th>Estimated COGS</th><th>Gross profit</th><th>Operating expenses</th><th>Net profit</th><th>Margin</th></tr></thead><tbody>${rows}</tbody></table><div class="foot">COGS and profit are estimates because historical ingredient-cost snapshots are unavailable. Manual historical sales contribute revenue and drink counts, but not product-level cost or payment data.</div><script>window.onload=()=>window.print()</script></body></html>`)
    printView.document.close()
  }

  const kpis = [
    { label: 'Total revenue', value: money(revenue), previous: priorRevenue, icon: CircleDollarSign, tone: 'green', sub: 'POS + historical finance entries' },
    { label: 'POS orders', value: sales.length.toLocaleString('en-US'), previous: previousSales.length, icon: ShoppingBag, tone: 'green', sub: 'Completed POS transactions', count: true },
    { label: 'Drinks sold', value: drinksSold.toLocaleString('en-US'), previous: priorDrinksSold, icon: Coffee, tone: 'green', sub: 'POS items + manually recorded drinks', count: true },
    { label: 'Cost of goods sold', value: money(cogs), previous: previousCogs, icon: Package, tone: 'amber', sub: 'Ingredient usage · estimated' },
    { label: 'Gross profit', value: money(gross), previous: priorGross, icon: TrendingUp, tone: gross < 0 ? 'red' : 'green', sub: 'Revenue less COGS' },
    { label: 'Operating expenses', value: money(operating), previous: priorOperating, icon: Wallet, tone: 'red', sub: 'Excludes stock purchases' },
    { label: 'Stock purchases', value: money(stockPurchases), previous: priorStockPurchases, icon: ArrowDownRight, tone: 'amber', sub: 'Ingredients and restocking' },
    { label: costIncomplete ? 'Estimated net profit' : 'Net profit', value: money(net), previous: priorNet, icon: net < 0 ? TrendingDown : Activity, tone: net < 0 ? 'red' : 'green', sub: costIncomplete ? 'May be overstated · recipe costs missing' : 'Gross profit less expenses' },
    { label: 'Cash after spending', value: money(cashAfterSpending), previous: priorCashAfterSpending, icon: Wallet, tone: cashAfterSpending < 0 ? 'red' : 'green', sub: 'Revenue less expenses and stock purchases' },
  ]

  return <div className="executive-dashboard">
    <section className="exec-header"><div><div className="exec-eyebrow"><span className="exec-live-dot" /> SELERO COFFEE · EXECUTIVE VIEW</div><h1>Business Overview<span>.</span></h1><p>Monitor your business performance.</p><div className="exec-date-line"><CalendarDays size={14} />{new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date())}<span>·</span>Ternate, Indonesia<span>·</span><LiveClock /></div></div><div className="exec-header-actions"><button className="exec-button secondary" onClick={downloadCsv}><Download size={15} /> Export report</button><button className="exec-button primary" onClick={() => void refresh()} disabled={loading}><RefreshCw size={15} className={loading ? 'exec-spin' : ''} /> Refresh data</button></div></section>
      <section className="exec-toolbar"><div className="exec-segments" aria-label="Date range">{(['today', '7d', '30d', 'custom'] as Period[]).map(p => <button key={p} className={period === p ? 'selected' : ''} onClick={() => p === 'custom' ? setPeriod('custom') : setPreset(p)}>{p === 'today' ? 'Today' : p === '7d' ? '7 Days' : p === '30d' ? '30 Days' : 'Custom'}</button>)}</div>{period === 'custom' && <div className="exec-custom-range"><label>Start date<input type="date" value={customFrom} max={customUntil} onChange={e => setCustomFrom(e.target.value)} /></label><label>End date<input type="date" value={customUntil} min={customFrom} max={today()} onChange={e => setCustomUntil(e.target.value)} /></label><button className="exec-button primary" onClick={applyCustom}>Apply filter</button><button className="exec-button secondary" onClick={() => { setCustomFrom(addDays(today(), -6)); setCustomUntil(today()); setPreset('7d') }}>Reset</button></div>}<span className="exec-period-label">{dateLabel(from)} — {dateLabel(until)}</span></section>
    <div className="exec-data-note"><Activity size={16} /><span>Operating expenses include entries dated in this range. Rent and salaries are not prorated because the current expense records do not store recurring schedules.</span></div>
    {error && <div className="exec-error"><Activity size={17} /><div><b>Some dashboard data could not be loaded.</b><p>{error}</p></div></div>}
    {costIncomplete && <div className="exec-data-note"><Activity size={16} /><span><b>COGS is incomplete or estimated.</b> It uses current recipe and ingredient costs because historical cost snapshots are unavailable. Manual historical sales have no product breakdown, so their revenue is included but ingredient cost cannot be estimated.</span></div>}
    {costIncomplete && <div className="exec-data-note exec-data-note-warning"><Activity size={16} /><span><b>Net profit may be overstated.</b> Add missing recipes and ingredient costs for sold items. Stock purchases are shown separately in cash after spending because buying stock is not the same as using it.</span></div>}
    {loading && !sales.length ? <div className="exec-loading"><i /><i /><i /><i /><i /><i /></div> : <>
      <section className="exec-kpi-grid">{kpis.map(k => { const Icon = k.icon; const change = pct(Number(k.value.replace(/[^\d-]/g, '')) || 0, Number(k.previous) || 0); const positive = k.label === 'Operating expenses' || k.label === 'Cost of goods sold' ? change <= 0 : change >= 0; return <article className={`exec-kpi tone-${k.tone}`} key={k.label}><div className="exec-kpi-top"><span className="exec-kpi-icon"><Icon size={18} /></span><span className={`exec-change ${positive ? 'is-good' : 'is-bad'}`}>{positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{Math.abs(change).toFixed(1)}%</span></div><small>{k.label}</small><strong>{k.value}</strong><span className="exec-kpi-sub">{k.sub}</span><span className="exec-compare">vs previous {period === 'today' ? 'day' : `${Math.max(1, Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1)} days`}</span></article> })}</section>
      <section className="exec-main-grid"><article className="exec-card exec-chart-card"><div className="exec-card-head"><div><span className="exec-overline">FINANCIAL PERFORMANCE</span><h2>Revenue &amp; profit</h2><p>{money(revenue)} revenue in the selected period</p></div><div className="exec-chart-switch">{(['line', 'bar', 'area'] as const).map(type => <button key={type} className={chartType === type ? 'selected' : ''} onClick={() => setChartType(type)}>{type === 'line' ? 'Line' : type === 'bar' ? 'Bars' : 'Area'}</button>)}</div></div><div className="exec-chart-legend">{([{ key: 'revenue', label: 'Revenue', color: '#15803d' }, { key: 'gross', label: 'Gross profit', color: '#65a30d' }, { key: 'net', label: 'Net profit', color: '#16a34a' }, { key: 'costs', label: 'Total costs', color: '#dc6b52' }] as const).map(s => <button key={s.key} className={!visible[s.key] ? 'muted' : ''} onClick={() => setVisible(v => ({ ...v, [s.key]: !v[s.key] }))}><i style={{ background: s.color }} />{s.label}</button>)}</div><FinancialChart data={chartRows} type={chartType} visible={visible} /></article>
        <article className="exec-card exec-margin-card"><div className="exec-card-head"><div><span className="exec-overline">PROFITABILITY</span><h2>Profit margin</h2></div></div><div className="exec-donut-wrap"><div className="exec-donut" style={{ background: `conic-gradient(#15803d 0 ${Math.max(0, Math.min(100, margin))}%, #84cc16 ${Math.max(0, Math.min(100, margin))}% ${Math.max(0, Math.min(100, margin + cogsShare))}%, #f1a18d ${Math.max(0, Math.min(100, margin + cogsShare))}% ${Math.max(0, Math.min(100, margin + cogsShare + expenseShare))}%, #edf1ed 0)` }}><div><b>{revenue ? `${margin.toFixed(1)}%` : '—'}</b><small>net margin</small></div></div></div><div className="exec-breakdown"><span><i className="profit" />Net profit<b>{money(net)}</b></span><span><i className="cogs" />COGS<b>{money(cogs)}</b></span><span><i className="expense" />Operating expenses<b>{money(operating)}</b></span></div><small className="exec-muted">Margin = net profit ÷ revenue. Values can exceed 100% cost share during a loss.</small></article></section>
      <section className="exec-secondary-grid"><article className="exec-card"><div className="exec-card-head"><div><span className="exec-overline">PRODUCT PERFORMANCE</span><h2>Best-selling products</h2></div><button className="exec-text-button" onClick={() => setPage('reports')}>View reports <ArrowUpRight size={14} /></button></div>{productRows.length ? <div className="exec-products">{productRows.map((p, i) => <div className="exec-product-row" key={p.id}><b className="exec-rank">{String(i + 1).padStart(2, '0')}</b><div className="exec-product-copy"><b>{p.name}</b><small>{p.quantity} sold · revenue {money(p.revenue)} · {p.costAvailable ? `estimated cost ${money(p.cost)} · gross ${money(p.revenue - p.cost)}` : 'recipe cost unavailable'}</small><i><span style={{ width: `${revenue ? Math.max(5, p.revenue / revenue * 100) : 0}%` }} /></i></div></div>)}</div> : <ExecEmpty text="No product sales in this date range." />}</article>
        <article className="exec-card"><div className="exec-card-head"><div><span className="exec-overline">PAYMENTS</span><h2>Payment methods</h2></div></div>{paymentRows.length ? <><div className="exec-payments">{paymentRows.map(([name, amount], i) => <div className="exec-payment-row" key={name}><span className={`exec-payment-icon payment-${i % 4}`}><CreditCard size={16} /></span><div><b>{name}</b><small>{posRevenue ? `${(amount / posRevenue * 100).toFixed(1)}%` : '0%'} of POS sales</small></div><strong>{money(amount)}</strong></div>)}</div><div className="exec-payment-total"><span>Total collected via POS</span><b>{money(posRevenue)}</b></div></> : <ExecEmpty text="No payment records in this date range." />}</article></section>
      <section className="exec-secondary-grid"><article className="exec-card exec-heat-card"><div className="exec-card-head"><div><span className="exec-overline">SALES BY TIME</span><h2>Weekly activity</h2><p>Orders by weekday and local time · 07:00–21:00 WIT</p></div><span className="exec-heat-legend">Less <i /> <i /> <i /> <i /> More</span></div><div className="exec-heat-scroll"><div className="exec-heatmap"><div className="exec-heat-empty" />{Array.from({ length: 15 }, (_, h) => <span className="exec-hour" key={h}>{h % 2 === 0 ? `${String(h + 7).padStart(2, '0')}` : ''}</span>)}{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, d) => <div className="exec-heat-row" key={day}><b>{day}</b>{heat.slice(d * 15, d * 15 + 15).map((cell, h) => <span key={h} title={`${day} ${String(h + 7).padStart(2, '0')}:00 · ${cell.orders} orders · ${money(cell.revenue)}`} style={{ opacity: cell.orders ? .24 + .76 * cell.orders / heatMax : .08 }} />)}</div>)}</div></div><div className="exec-insights"><span><b>Top day</b>{weekdayTotals[bestDayIndex] ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][bestDayIndex] : '—'}</span><span><b>Busiest hour</b>{hourTotals[busiestHour - 7] ? `${String(busiestHour).padStart(2, '0')}:00` : '—'}</span><span><b>Lowest day</b>{weekdayTotals.some(Boolean) ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][lowDayIndex] : '—'}</span><span><b>Average order</b>{money(averageOrder)}</span></div></article>
        <article className="exec-card exec-target-card"><div className="exec-card-head"><div><span className="exec-overline">MONTHLY GOAL</span><h2>Revenue target</h2></div><span className="exec-target-calendar"><CalendarDays size={16} />{new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'long' }).format(new Date())}</span></div><div className="exec-target-numbers"><div><small>Month-to-date revenue</small><b>{money(monthRevenueValue)}</b></div><div><small>Monthly target</small><b>{monthlyTarget ? money(monthlyTarget) : 'Not set'}</b></div></div><div className="exec-target-progress"><i style={{ width: `${targetProgress}%` }} /></div><div className="exec-target-foot"><b>{monthlyTarget ? `${targetProgress.toFixed(1)}% achieved` : 'Set a target to track progress'}</b><span>{monthlyTarget ? `${money(Math.max(0, monthlyTarget - monthRevenueValue))} remaining` : `${remainingDays} days left`}</span></div><div className="exec-target-days">{remainingDays} days remaining this month</div><form className="exec-target-form" onSubmit={saveTarget}><label className="sr-only" htmlFor="monthly-target">Monthly revenue target in IDR</label><input id="monthly-target" type="number" min="0" step="1000" value={targetInput} onChange={e => setTargetInput(e.target.value)} placeholder="Monthly target (IDR)"/><button className="exec-button primary" disabled={savingTarget}>{savingTarget ? 'Saving…' : 'Save target'}</button></form></article></section>
      <section className="exec-card exec-report-card"><div className="exec-card-head exec-report-head"><div><span className="exec-overline">FINANCIAL REPORT · {from} TO {until}</span><h2>Daily financial report</h2><p>Click a date to inspect that day’s sales and expense detail. Manual historical sales include a drink count and total only.</p></div><div className="exec-report-actions"><button className="exec-button secondary" onClick={downloadCsv}><Download size={14} /> CSV / Excel</button><button className="exec-button secondary" onClick={exportPdf}>PDF / Print</button></div></div><div className="exec-table-tools"><label className="exec-search"><Search size={15} /><input value={search} onChange={e => { setSearch(e.target.value); setTablePage(0) }} placeholder="Search dates…" /></label><label className="exec-sort">Sort by<select value={sort} onChange={e => { setSort(e.target.value as typeof sort); setTablePage(0) }}><option value="newest">Newest</option><option value="revenue">Revenue</option><option value="profit">Net profit</option></select></label></div><div className="exec-table-wrap"><table className="exec-report-table"><thead><tr><th>Date</th><th>POS orders</th><th>Drinks sold</th><th>Revenue</th><th>COGS*</th><th>Gross profit*</th><th>Operating expenses</th><th>Net profit*</th><th>Margin*</th></tr></thead><tbody>{pageRows.map(row => <tr key={row.date} onClick={() => setDetail(row)}><td><button className="exec-day-link" onClick={e => { e.stopPropagation(); setDetail(row) }}>{dateLabel(row.date)}</button></td><td>{row.orders}</td><td>{row.drinks}</td><td>{money(row.revenue)}</td><td>{money(row.cogs)}</td><td className={row.gross < 0 ? 'exec-loss' : ''}>{money(row.gross)}</td><td>{money(row.expenses)}</td><td className={row.net < 0 ? 'exec-loss' : 'exec-profit'}>{money(row.net)}</td><td>{row.revenue ? `${(row.net / row.revenue * 100).toFixed(1)}%` : '—'}</td></tr>)}</tbody><tfoot><tr><td>Total</td><td>{sales.length}</td><td>{dailyRows.reduce((sum, row) => sum + row.drinks, 0)}</td><td>{money(revenue)}</td><td>{money(cogs)}</td><td>{money(gross)}</td><td>{money(operating)}</td><td className={net < 0 ? 'exec-loss' : 'exec-profit'}>{money(net)}</td><td>{revenue ? `${margin.toFixed(1)}%` : '—'}</td></tr></tfoot></table>{!pageRows.length && <ExecEmpty text="No financial activity found for this range." />}</div><div className="exec-table-foot"><span>{filteredDays.length} day{filteredDays.length === 1 ? '' : 's'} · Page {page + 1} of {totalPages}</span><div><button aria-label="Previous page" disabled={page === 0} onClick={() => setTablePage(p => Math.max(0, p - 1))}><ChevronLeft size={16} /></button><button aria-label="Next page" disabled={page + 1 >= totalPages} onClick={() => setTablePage(p => Math.min(totalPages - 1, p + 1))}><ChevronRight size={16} /></button></div></div><small className="exec-report-footnote">* COGS and profit are estimates because the database does not keep historical ingredient-cost snapshots. Stock purchases are excluded from operating expenses to avoid counting them again when consumed.</small></section>
      <section className="exec-secondary-grid exec-bottom-grid"><article className="exec-card"><div className="exec-card-head"><div><span className="exec-overline">LATEST ACTIVITY</span><h2>Recent transactions</h2></div><button className="exec-text-button" onClick={() => setPage('reports')}>All reports <ArrowUpRight size={14} /></button></div>{recent.length ? <div className="exec-table-wrap"><table className="exec-recent-table"><thead><tr><th>Order</th><th>Product</th><th>Cashier</th><th>Payment</th><th>Time</th><th className="right">Amount</th></tr></thead><tbody>{recent.map(s => <tr key={s.id}><td>{s.id.slice(0, 8).toUpperCase()}</td><td>{(s.sale_items || []).map(i => `${i.product_name} × ${i.quantity}`).join(', ') || '—'}</td><td>{cashiers[s.cashier_id] || 'Staff'}</td><td>{s.payment_method}</td><td>{new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(new Date(s.created_at))}</td><td className="right">{money(s.total_idr)}</td></tr>)}</tbody></table></div> : <ExecEmpty text="No completed orders in this date range." />}</article><article className="exec-card"><div className="exec-card-head"><div><span className="exec-overline">INVENTORY</span><h2>Restock alerts</h2></div><button className="exec-text-button" onClick={() => setPage('inventory')}>Inventory <ArrowUpRight size={14} /></button></div>{stock.filter(item => item.amount <= item.low).length ? stock.filter(item => item.amount <= item.low).slice(0, 5).map(item => <div className="exec-stock-row" key={item.id}><span><Package size={16} /></span><div><b>{item.name}</b><small>{item.amount} {item.unit} left · minimum {item.low}</small></div><em>Low stock</em></div>) : <div className="exec-stock-good"><Check size={17} />No ingredients are below their minimum level.</div>}</article></section>
    </>}
    {detail && <div className="exec-detail-backdrop" role="presentation" onClick={() => setDetail(null)}><section className="exec-detail" role="dialog" aria-modal="true" aria-label={`Financial detail for ${detail.date}`} onClick={e => e.stopPropagation()}><button className="exec-detail-close" onClick={() => setDetail(null)}>Close</button><span className="exec-overline">DAILY BREAKDOWN</span><h2>{dateLabel(detail.date)}</h2><div className="exec-detail-metrics"><span>POS orders<b>{detail.orders}</b></span><span>Drinks sold<b>{detail.drinks}</b></span><span>Revenue<b>{money(detail.revenue)}</b></span><span>Estimated COGS<b>{money(detail.cogs)}</b></span><span>Operating expenses<b>{money(detail.expenses)}</b></span><span>Estimated net profit<b className={detail.net < 0 ? 'exec-loss' : 'exec-profit'}>{money(detail.net)}</b></span></div><h3>Transactions</h3>{sales.filter(s => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(s.created_at)) === detail.date).map(s => <div className="exec-detail-sale" key={s.id}><span>{(s.sale_items || []).map(i => `${i.product_name} × ${i.quantity}`).join(', ') || 'Order'}</span><b>{money(s.total_idr)}</b></div>)}{manualEntries.filter(e => e.occurred_on === detail.date && e.entry_type === 'sales').map(e => <div className="exec-detail-sale" key={e.id}><span>{e.title} · historical sales · {e.units} drinks</span><b>{money(e.amount_idr)}</b></div>)}<h3>Expenses</h3>{expenses.filter(e => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(e.occurred_at)) === detail.date && !isStockExpense(e.category)).map(e => <div className="exec-detail-sale" key={e.id}><span>{e.title} · {e.category}</span><b>{money(e.amount_idr)}</b></div>)}{manualEntries.filter(e => e.occurred_on === detail.date && e.entry_type === 'expense').map(e => <div className="exec-detail-sale" key={e.id}><span>{e.title} · manually entered expense</span><b>{money(e.amount_idr)}</b></div>)}{!sales.some(s => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(s.created_at)) === detail.date) && !manualEntries.some(e => e.occurred_on === detail.date && ['sales', 'expense'].includes(e.entry_type)) && !expenses.some(e => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(e.occurred_at)) === detail.date && !isStockExpense(e.category)) && <ExecEmpty text="No transactions or expenses recorded." />}</section></div>}
  </div>
}

function LiveClock() {
  const [time, setTime] = useState('')
  useEffect(() => { const update = () => setTime(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date())); update(); const timer = window.setInterval(update, 1000); return () => window.clearInterval(timer) }, [])
  return <span>{time} WIT</span>
}
function ExecEmpty({ text }: { text: string }) { return <div className="exec-empty"><BarChart3 size={19} />{text}</div> }
function FinancialChart({ data, type, visible }: { data: Array<{ label: string; revenue: number; gross: number; net: number; costs: number }>; type: 'line' | 'bar' | 'area'; visible: { revenue: boolean; gross: boolean; net: boolean; costs: boolean } }) {
  const width = Math.max(680, data.length * (data.length > 12 ? 38 : 68)), height = 230, padX = 30, padY = 18
  const series = [{ key: 'revenue', color: '#15803d' }, { key: 'gross', color: '#65a30d' }, { key: 'net', color: '#16a34a' }, { key: 'costs', color: '#dc6b52' }] as const
  const values = data.flatMap(d => series.filter(s => visible[s.key]).map(s => d[s.key]))
  const max = Math.max(1, ...values), min = Math.min(0, ...values), spread = Math.max(1, max - min)
  const x = (i: number) => padX + (data.length <= 1 ? 0 : i * (width - padX * 2) / (data.length - 1))
  const y = (v: number) => height - padY - ((v - min) / spread) * (height - padY * 2)
  const baseline = y(0)
  return <div className="exec-chart-scroll"><svg className={`exec-svg-chart chart-${type}`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Revenue, profit and costs chart">{[0, .25, .5, .75, 1].map(t => { const yy = padY + t * (height - padY * 2); return <line key={t} x1={padX} x2={width - padX} y1={yy} y2={yy} stroke="#e8eee8" strokeDasharray="3 5" /> })}{series.map(s => visible[s.key] && <g key={s.key}>{type === 'bar' ? data.map((d, i) => { const groupW = (width - padX * 2) / Math.max(1, data.length), barW = Math.min(12, groupW / 5); const offset = (series.findIndex(x => x.key === s.key) - 1.5) * (barW + 2); const yy = y(d[s.key]); return <rect key={`${s.key}-${i}`} x={x(i) + offset} y={Math.min(yy, baseline)} width={barW} height={Math.max(1, Math.abs(baseline - yy))} rx="3" fill={s.color}><title>{d.label}: {s.key} {money(d[s.key])}</title></rect> }) : <>{type === 'area' && <polygon points={`${x(0)},${baseline} ${data.map((d, i) => `${x(i)},${y(d[s.key])}`).join(' ')} ${x(Math.max(0, data.length - 1))},${baseline}`} fill={s.color} opacity=".09" />}<polyline points={data.map((d, i) => `${x(i)},${y(d[s.key])}`).join(' ')} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />{data.map((d, i) => <circle key={`${s.key}-${i}`} cx={x(i)} cy={y(d[s.key])} r="4" fill="#fff" stroke={s.color} strokeWidth="2"><title>{d.label}: {s.key} {money(d[s.key])}</title></circle>)}</>}</g>)}{data.map((d, i) => <text key={i} x={x(i)} y={height - 2} textAnchor="middle" fill="#879289" fontSize="10">{d.label}</text>)}</svg>{!data.length && <ExecEmpty text="No records to chart." />}</div>
}

