import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { Activity, ArrowDownLeft, ArrowUpRight, Bell, BookOpen, Boxes, CalendarDays, Check, ChevronDown, CircleDollarSign, Clock3, Coffee, CreditCard, Eye, EyeOff, FileBarChart, LayoutDashboard, LoaderCircle, LogOut, Menu, Minus, Plus, ReceiptText, Search, Settings2, ShieldCheck, ShoppingBag, Sparkles, UserRound, Users, Wallet, X } from 'lucide-react'
import { ExecutiveDashboard } from './ExecutiveDashboard'
import { FinanceCenter, LiveExpenses, LiveInventory, LiveReports, LiveTeam } from './LiveModules'
import { SalesHistory } from './SalesHistory'
import { NotificationsInbox } from './NotificationsInbox'
import { canAccessWorkspace, createAuthStorage, signInWithIdentifier } from './auth-utils.js'

type Role = 'admin' | 'cashier'
type Page = 'overview' | 'pos' | 'inventory' | 'expenses' | 'finance' | 'shifts' | 'reports' | 'team' | 'activity' | 'history' | 'notifications'
type Product = { id: string | number; name: string; category: string; price: number; color: string; icon: string; recipe: Record<string, number> }
type Stock = { id: string; name: string; amount: number; unit: string; low: number; cost: number }
type Sale = { id: string; total: number; payment: string; date: string; items: string }
type Expense = { id: string; title: string; category: string; amount: number; date: string }
const money = (n: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
const dateStamp = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jayapura' }).format(new Date())
type Lang = 'id' | 'en' | 'ar'
const nextDateStamp = () => {
  const [year, month, day] = dateStamp().split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, day + 1))
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`
}
async function readTodaySales(client: SupabaseClient, businessId: string) {
  const from = `${dateStamp()}T00:00:00+09:00`
  const until = `${nextDateStamp()}T00:00:00+09:00`
  const current = await client.from('sales').select('id,total_idr,payment_method,created_at,sale_items(product_name,quantity)').eq('business_id', businessId).eq('status', 'completed').gte('created_at', from).lt('created_at', until).order('created_at', { ascending: false }).limit(1000)
  if (current.error?.code === '42703' || current.error?.code === 'PGRST204') return client.from('sales').select('id,total_idr,payment_method,created_at,sale_items(product_name,quantity)').eq('business_id', businessId).gte('created_at', from).lt('created_at', until).order('created_at', { ascending: false }).limit(1000)
  return current
}
const sampleProducts: Product[] = [
  { id: 1, name: 'caramel', category: 'Coffee', price: 25000, color: 'caramel', icon: '☕', recipe: {} },
  { id: 2, name: 'aren', category: 'Coffee', price: 25000, color: 'latte', icon: '☕', recipe: {} },
  { id: 3, name: 'palm sugar', category: 'Coffee', price: 25000, color: 'caramel', icon: '☕', recipe: {} },
  { id: 4, name: 'chochonut', category: 'Coffee', price: 25000, color: 'cocoa', icon: '☕', recipe: {} },
  { id: 5, name: 'huzelnut', category: 'Coffee', price: 25000, color: 'latte', icon: '☕', recipe: {} },
  { id: 6, name: 'butterscotch', category: 'Coffee', price: 25000, color: 'caramel', icon: '☕', recipe: {} },
  { id: 7, name: 'cappuchino', category: 'Coffee', price: 25000, color: 'latte', icon: '☕', recipe: {} },
  { id: 8, name: 'vanilla', category: 'Coffee', price: 25000, color: 'cream', icon: '☕', recipe: {} },
  { id: 9, name: 'pandan', category: 'Coffee', price: 25000, color: 'matcha', icon: '☕', recipe: {} },
  { id: 10, name: 'americano', category: 'Coffee', price: 25000, color: 'espresso', icon: '☕', recipe: {} },
  { id: 11, name: 'espresso', category: 'Coffee', price: 25000, color: 'espresso', icon: '☕', recipe: {} },
  { id: 12, name: 'bon - bon', category: 'Coffee', price: 25000, color: 'cocoa', icon: '☕', recipe: {} },
  { id: 13, name: 'coklat', category: 'Non-coffee', price: 25000, color: 'cocoa', icon: '🍫', recipe: {} },
  { id: 14, name: 'coklat caramel', category: 'Non-coffee', price: 25000, color: 'caramel', icon: '🍫', recipe: {} },
  { id: 15, name: 'coklat vanila', category: 'Non-coffee', price: 25000, color: 'cream', icon: '🍫', recipe: {} },
  { id: 16, name: 'coklat huzelnut', category: 'Non-coffee', price: 25000, color: 'cocoa', icon: '🍫', recipe: {} },
  { id: 17, name: 'matcha', category: 'Non-coffee', price: 25000, color: 'matcha', icon: '🍵', recipe: {} },
  { id: 18, name: 'red velvet', category: 'Non-coffee', price: 25000, color: 'rose', icon: '🥤', recipe: {} },
  { id: 19, name: 'taro', category: 'Non-coffee', price: 25000, color: 'lavender', icon: '🥤', recipe: {} },
  { id: 20, name: 'lemon tea', category: 'Non-coffee', price: 25000, color: 'lemon', icon: '🍋', recipe: {} },
  { id: 21, name: 'susu pandan', category: 'Non-coffee', price: 25000, color: 'matcha', icon: '🥤', recipe: {} },
  { id: 22, name: 'susu huzelnut', category: 'Non-coffee', price: 25000, color: 'latte', icon: '🥤', recipe: {} },
  { id: 23, name: 'susu caramel', category: 'Non-coffee', price: 25000, color: 'caramel', icon: '🥤', recipe: {} },
  { id: 24, name: 'avocado', category: 'Non-coffee', price: 25000, color: 'matcha', icon: '🥑', recipe: {} },
  { id: 25, name: 'avocado caramel', category: 'Non-coffee', price: 25000, color: 'caramel', icon: '🥑', recipe: {} },
  { id: 26, name: 'avocado hazelnut', category: 'Non-coffee', price: 25000, color: 'latte', icon: '🥑', recipe: {} },
  { id: 27, name: 'mojito melon', category: 'Fresh', price: 18000, color: 'matcha', icon: '🍈', recipe: {} },
  { id: 28, name: 'mojito lychee', category: 'Fresh', price: 18000, color: 'rose', icon: '🍹', recipe: {} },
  { id: 29, name: 'mojito mangga', category: 'Fresh', price: 18000, color: 'lemon', icon: '🥭', recipe: {} },
  { id: 30, name: 'mojito coco pandan', category: 'Fresh', price: 18000, color: 'matcha', icon: '🥥', recipe: {} },
  { id: 31, name: 'mixplater', category: 'Snack', price: 30000, color: 'toast-product', icon: '🍟', recipe: {} },
  { id: 32, name: 'kentang goreng', category: 'Snack', price: 20000, color: 'banana', icon: '🍟', recipe: {} },
  { id: 33, name: 'kentang + sosis', category: 'Snack', price: 25000, color: 'toast-product', icon: '🌭', recipe: {} },
  { id: 34, name: 'kentang + nugget', category: 'Snack', price: 25000, color: 'toast-product', icon: '🍗', recipe: {} },
  { id: 35, name: 'sosis', category: 'Snack', price: 20000, color: 'rose', icon: '🌭', recipe: {} },
  { id: 36, name: 'nugget', category: 'Snack', price: 20000, color: 'banana', icon: '🍗', recipe: {} },
  { id: 37, name: 'nugget + sosis', category: 'Snack', price: 25000, color: 'toast-product', icon: '🍗', recipe: {} },
  { id: 38, name: 'roti bakar', category: 'Snack', price: 20000, color: 'toast-product', icon: '🍞', recipe: {} },
  { id: 39, name: 'pop mie kuah', category: 'Snack', price: 15000, color: 'lemon', icon: '🍜', recipe: {} },
  { id: 40, name: 'pop mie goreng', category: 'Snack', price: 15000, color: 'caramel', icon: '🍜', recipe: {} },
]
const sampleStock: Stock[] = [
  { id: 'coffee', name: 'Arabica beans', amount: 2400, unit: 'g', low: 500, cost: 0.18 },
  { id: 'milk', name: 'Fresh milk', amount: 3900, unit: 'ml', low: 1200, cost: 0.025 },
  { id: 'cup', name: '12oz cups', amount: 67, unit: 'pcs', low: 24, cost: 650 },
  { id: 'matcha', name: 'Matcha powder', amount: 480, unit: 'g', low: 100, cost: 0.36 },
  { id: 'cocoa', name: 'Cocoa powder', amount: 760, unit: 'g', low: 150, cost: 0.21 },
  { id: 'banana', name: 'Bananas', amount: 34, unit: 'pcs', low: 10, cost: 900 },
  { id: 'bread', name: 'Bread slices', amount: 38, unit: 'slices', low: 12, cost: 550 },
  { id: 'pastry', name: 'Croissants', amount: 14, unit: 'pcs', low: 5, cost: 7500 },
]
const sampleSales: Sale[] = [
  { id: 'SC-0142', total: 66000, payment: 'QRIS', date: '10:42', items: 'Es Kopi Susu Selero · 3' },
  { id: 'SC-0141', total: 45000, payment: 'Cash', date: '10:26', items: 'Americano · 1, Roti Bakar · 1' },
  { id: 'SC-0140', total: 54000, payment: 'QRIS', date: '10:18', items: 'Caramel Latte · 2' },
  { id: 'SC-0139', total: 43000, payment: 'Cash', date: '09:56', items: 'Matcha Latte · 1, Chocolate · 1' },
]
const sampleExpenses: Expense[] = [
  { id: 'EX-031', title: 'Fresh milk restock', category: 'Ingredients', amount: 185000, date: 'Today · 09:12' },
  { id: 'EX-030', title: 'Electricity bill', category: 'Utilities', amount: 325000, date: 'Yesterday · 16:40' },
]
const translations: Record<Lang, Record<string, string>> = {
  id: { overview: 'Ringkasan', pos: 'Kasir POS', inventory: 'Stok bahan', expenses: 'Pengeluaran', finance: 'Keuangan', shifts: 'Shift kerja', reports: 'Laporan', team: 'Tim', activity: 'Riwayat aktivitas', welcome: 'Selamat pagi', subtitle: 'Ini ringkasan bisnismu hari ini.', revenue: 'Penjualan hari ini', orders: 'Total pesanan', expensesToday: 'Pengeluaran', net: 'Pendapatan bersih', recent: 'Transaksi terbaru', seeAll: 'Lihat semua', stockAlert: 'Perlu restok', stockSub: 'Bahan yang hampir habis', topProducts: 'Menu terlaris', week: 'Penjualan minggu ini', newSale: 'Pesanan baru', all: 'Semua', signature: 'Signature', coffee: 'Coffee', noncoffee: 'Non-coffee', fresh: 'Minuman segar', snack: 'Snack', menuPhoto: 'Foto menu', pay: 'Bayar sekarang', cart: 'Pesanan', empty: 'Pilih menu untuk memulai', cash: 'Tunai', qris: 'QRIS', bank: 'Transfer bank', card: 'Kartu', search: 'Cari menu...', admin: 'Admin', cashier: 'Kasir', sample: 'DATA CONTOH', noBackend: 'Mode demo · Data contoh tersimpan di perangkat ini', logout: 'Keluar demo', addExpense: 'Tambah pengeluaran', amount: 'Jumlah', title: 'Keterangan', category: 'Kategori', save: 'Simpan', cancel: 'Batal', addStock: 'Tambah stok', beginShift: 'Mulai shift', endShift: 'Akhiri shift', open: 'Sedang buka', closed: 'Belum dimulai', roleNote: 'Tampilan admin', date: 'Hari ini', status: 'Status', low: 'Rendah', inStock: 'Tersedia', sold: 'terjual', loyalty: 'Loyalitas', loyaltySub: 'Beli 5 minuman, gratis 1', customers: 'pelanggan aktif', staff: 'Staf', recentLogs: 'Aktivitas terbaru', noLogs: 'Aktivitas akan muncul di sini', weekday: 'Sen', month: 'Bulan ini', total: 'Total' },
  en: { overview: 'Overview', pos: 'Cashier POS', inventory: 'Inventory', expenses: 'Expenses', finance: 'Finance', shifts: 'Shifts', reports: 'Reports', team: 'Team', activity: 'Activity log', welcome: 'Good morning', subtitle: 'Here’s your business at a glance.', revenue: 'Today’s sales', orders: 'Total orders', expensesToday: 'Expenses', net: 'Net earnings', recent: 'Recent transactions', seeAll: 'See all', stockAlert: 'Restock soon', stockSub: 'Ingredients running low', topProducts: 'Top sellers', week: 'This week’s sales', newSale: 'New order', all: 'All items', signature: 'Signature', coffee: 'Coffee', noncoffee: 'Non-coffee', fresh: 'Fresh', snack: 'Snack', menuPhoto: 'Menu photo', pay: 'Charge order', cart: 'Your order', empty: 'Add items to get started', cash: 'Cash', qris: 'QRIS', bank: 'Bank transfer', card: 'Credit / debit card', search: 'Search menu...', admin: 'Admin', cashier: 'Cashier', sample: 'SAMPLE DATA', noBackend: 'Demo mode · Sample data saved on this device', logout: 'Exit demo', addExpense: 'Add expense', amount: 'Amount', title: 'Description', category: 'Category', save: 'Save', cancel: 'Cancel', addStock: 'Add stock', beginShift: 'Start shift', endShift: 'End shift', open: 'Open', closed: 'Not started', roleNote: 'Admin view', date: 'Today', status: 'Status', low: 'Low', inStock: 'In stock', sold: 'sold', loyalty: 'Loyalty', loyaltySub: 'Buy 5 drinks, get 1 free', customers: 'active customers', staff: 'Team', recentLogs: 'Recent activity', noLogs: 'Activity will appear here', weekday: 'Mon', month: 'This month', total: 'Total' },
  ar: { overview: 'نظرة عامة', pos: 'نقطة البيع', inventory: 'المخزون', expenses: 'المصروفات', finance: 'المالية', shifts: 'الورديات', reports: 'التقارير', team: 'الفريق', activity: 'سجل النشاط', welcome: 'صباح الخير', subtitle: 'إليك ملخص عملك اليوم.', revenue: 'مبيعات اليوم', orders: 'إجمالي الطلبات', expensesToday: 'المصروفات', net: 'صافي الدخل', recent: 'أحدث المعاملات', seeAll: 'عرض الكل', stockAlert: 'بحاجة لإعادة التخزين', stockSub: 'مواد قاربت على النفاد', topProducts: 'الأكثر مبيعاً', week: 'مبيعات هذا الأسبوع', newSale: 'طلب جديد', all: 'الكل', signature: 'المميزة', coffee: 'قهوة', noncoffee: 'غير القهوة', fresh: 'مشروبات طازجة', snack: 'وجبات خفيفة', menuPhoto: 'صورة المنيو', pay: 'إتمام الدفع', cart: 'طلبك', empty: 'أضف منتجات للبدء', cash: 'نقداً', qris: 'QRIS', bank: 'تحويل بنكي', card: 'بطاقة ائتمان/خصم', search: 'ابحث عن منتج...', admin: 'مسؤول', cashier: 'كاشير', sample: 'بيانات تجريبية', noBackend: 'وضع تجريبي · بيانات محفوظة على هذا الجهاز', logout: 'إنهاء التجربة', addExpense: 'إضافة مصروف', amount: 'المبلغ', title: 'الوصف', category: 'الفئة', save: 'حفظ', cancel: 'إلغاء', addStock: 'إضافة مخزون', beginShift: 'بدء الوردية', endShift: 'إنهاء الوردية', open: 'مفتوح', closed: 'لم تبدأ', roleNote: 'عرض المسؤول', date: 'اليوم', status: 'الحالة', low: 'منخفض', inStock: 'متوفر', sold: 'مباع', loyalty: 'الولاء', loyaltySub: 'اشترِ 5 مشروبات واحصل على السادس مجاناً', customers: 'عملاء نشطون', staff: 'الفريق', recentLogs: 'النشاط الأخير', noLogs: 'سيظهر النشاط هنا', weekday: 'الاثنين', month: 'هذا الشهر', total: 'الإجمالي' },
}
const hasSupabase = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
const rememberStorageKey = 'selero-remember-session'
const authStorage = createAuthStorage({
  getPreference: () => window.localStorage.getItem(rememberStorageKey) !== 'false',
  getPersistentStorage: () => window.localStorage,
  getSessionStorage: () => window.sessionStorage,
})
const supabase: SupabaseClient | null = hasSupabase
  ? createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
      auth: { storage: authStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null

type LoginPageProps = {
  identifier: string
  onIdentifierChange: (value: string) => void
  password: string
  onPasswordChange: (value: string) => void
  showPassword: boolean
  onTogglePassword: () => void
  rememberMe: boolean
  onRememberChange: (value: boolean) => void
  loginLoading: boolean
  loginError: string
  hasSupabase: boolean
  onSubmit: (event: React.FormEvent) => void
  onExploreSample: () => void
}

function LoginPage(props: LoginPageProps) {
  return <div className="login-page">
    <div className="login-art">
      <div className="brand-lockup"><div className="brand-mark"><Coffee size={22} /></div><span>SELERO <i>COFFEE</i></span></div>
      <div className="login-art-copy">
        <span className="eyebrow light"><Sparkles size={13} /> KOPI ANDA, SELALU TERKENDALI</span>
        <h1>Lebih mudah<br /><em>mengelola.</em></h1>
        <p>Setiap pesanan, setiap bahan, setiap shift — dalam satu tempat.</p>
        <div className="coffee-stamp">S<span>·</span>C</div>
      </div>
      <div className="art-footer"><span>Dirancang untuk kegiatan sehari-hari.</span><span>01 — 26</span></div>
    </div>
    <div className="login-panel">
      <div className="login-mobile-brand"><div className="brand-mark"><Coffee size={19} /></div><span>SELERO <i>COFFEE</i></span></div>
      <form className="login-form" onSubmit={props.onSubmit} aria-busy={props.loginLoading}>
        <span className="eyebrow">SELERO COFFEE OS</span>
        <h2>Selamat datang kembali<span>.</span></h2>
        <p>Masuk untuk melanjutkan ke ruang kerja Anda.</p>
        <label htmlFor="selero-username">Nama pengguna</label>
        <input id="selero-username" type="text" autoComplete="username" value={props.identifier} onChange={event => props.onIdentifierChange(event.target.value)} placeholder="Masukkan nama pengguna" required disabled={props.loginLoading} aria-invalid={Boolean(props.loginError)} />
        <small className="login-help">Staf: gunakan <b>staff01</b> atau <b>staff02</b>. Admin: masukkan email yang terdaftar.</small>
        <label htmlFor="selero-password">Kata sandi</label>
        <div className="password-field">
          <input id="selero-password" type={props.showPassword ? 'text' : 'password'} autoComplete="current-password" value={props.password} onChange={event => props.onPasswordChange(event.target.value)} placeholder="Masukkan kata sandi" required disabled={props.loginLoading} aria-invalid={Boolean(props.loginError)} />
          <button className="password-toggle" type="button" onClick={props.onTogglePassword} aria-label={props.showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} aria-pressed={props.showPassword} disabled={props.loginLoading}>{props.showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>
        </div>
        <div className="login-options">
          <label className="remember-option"><input type="checkbox" checked={props.rememberMe} onChange={event => props.onRememberChange(event.target.checked)} /><span>Ingat saya</span></label>
        </div>
        {props.loginError && <div className="login-error" role="alert" aria-live="polite">{props.loginError}</div>}
        <button className="primary-btn full-btn login-submit" type="submit" disabled={props.loginLoading}>
          {props.loginLoading ? <><LoaderCircle size={17} className="login-spinner" /> Sedang masuk…</> : <>Masuk <ArrowUpRight size={16} /></>}
        </button>
        {!props.hasSupabase && <div className="setup-hint"><ShieldCheck size={15} /><span>Supabase belum dikonfigurasi. Tambahkan URL proyek dan kunci publik.</span></div>}
        <div className="login-divider"><span>ATAU PRATINJAU</span></div>
        <button type="button" className="demo-btn" onClick={props.onExploreSample}><LayoutDashboard size={16} /> Buka ruang kerja contoh</button>
        <small className="login-sample-note">Mode demo hanya memakai data contoh. Tidak perlu akun.</small>
        <div className="login-bottom">© 2026 SELERO COFFEE <span>·</span> Dibuat dengan sepenuh hati di Indonesia</div>
      </form>
    </div>
  </div>
}

export default function App() {
  const checkoutAttempt = useRef<{ signature: string; key: string } | null>(null)
  const [session, setSession] = useState<any>(null)
  const [businessId, setBusinessId] = useState('')
  const [openShiftId, setOpenShiftId] = useState('')
  const [liveName, setLiveName] = useState('')
  const [team, setTeam] = useState<any[]>([])
  const [loading, setLoading] = useState(Boolean(supabase))
  const [workspaceLoading, setWorkspaceLoading] = useState(false)
  const [workspaceAuthorized, setWorkspaceAuthorized] = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(() => {
    try { return window.localStorage.getItem(rememberStorageKey) !== 'false' } catch { return true }
  })
  const [demo, setDemo] = useState(false)
  const [role, setRole] = useState<Role>('admin')
  const [page, setPage] = useState<Page>('overview')
  const lang = role === 'admin' ? 'en' : 'id'
  const [mobileMenu, setMobileMenu] = useState(false)
  const [products, setProducts] = useState<Product[]>(sampleProducts)
  const [stock, setStock] = useState<Stock[]>(sampleStock)
  const [sales, setSales] = useState<Sale[]>(sampleSales)
  const [expenses, setExpenses] = useState<Expense[]>(sampleExpenses)
  const [cart, setCart] = useState<Record<string, number>>({})
  const [payMethod, setPayMethod] = useState('QRIS')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [modal, setModal] = useState<'expense' | 'stock' | 'ingredient' | null>(null)
  const [form, setForm] = useState({ title: '', category: 'Ingredients', amount: '', unit: 'pcs', low: '0', cost: '0' })
  const [expenseDate, setExpenseDate] = useState(dateStamp())
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null)
  const [expensesRevision, setExpensesRevision] = useState(0)
  const [financeManageRange, setFinanceManageRange] = useState<{ from: string; until: string } | null>(null)
  const [shiftOpen, setShiftOpen] = useState(false)
  const [logs, setLogs] = useState<string[]>(['Shift opened · Demo user · 08:00', 'Stock updated · Fresh milk · 07:42', 'Order SC-0142 completed · 10:42'])
  const [toast, setToast] = useState('')
  const [newOrderCount, setNewOrderCount] = useState(0)
  const [loyaltyOn, setLoyaltyOn] = useState(true)
  const t = (k: string) => translations[lang][k] ?? k
  const isAdmin = role === 'admin'

  useEffect(() => {
    if (!mobileMenu) return
    const previousOverflow = document.body.style.overflow
    if (window.matchMedia('(max-width: 850px)').matches) document.body.style.overflow = 'hidden'
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMobileMenu(false) }
    document.addEventListener('keydown', closeOnEscape)
    return () => { document.removeEventListener('keydown', closeOnEscape); document.body.style.overflow = previousOverflow }
  }, [mobileMenu])

  useEffect(() => {
    if (!supabase) return
    let active = true
    let authTimer: number | undefined
    const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'INITIAL_SESSION') return
      setSession(next)
      if (next) {
        setWorkspaceLoading(true)
        window.clearTimeout(authTimer)
        authTimer = window.setTimeout(() => {
          void loadWorkspace(next.user.id).catch(() => {
            if (active) setLoginError('Unable to verify this account. Sign in again or contact the owner.')
            return supabase!.auth.signOut()
          }).finally(() => { if (active) setWorkspaceLoading(false) })
        }, 0)
      } else {
        setRole('cashier')
        setWorkspaceAuthorized(false)
        setBusinessId('')
        setOpenShiftId('')
        setLiveName('')
        setTeam([])
        setWorkspaceLoading(false)
      }
    })
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return
      setSession(data.session)
      if (data.session) {
        setWorkspaceLoading(true)
        try { await loadWorkspace(data.session.user.id) }
        finally { if (active) setWorkspaceLoading(false) }
      }
    }).catch(() => {
      if (active) {
        setSession(null)
        setLoginError('Unable to restore your session. Please sign in again.')
      }
    }).finally(() => { if (active) setLoading(false) })
    return () => {
      active = false
      window.clearTimeout(authTimer)
      listener.subscription.unsubscribe()
    }
  }, [])
  async function loadWorkspace(id: string) {
    setWorkspaceAuthorized(false)
    setProducts([])
    setSales([])
    setExpenses([])
    setStock([])
    setCart({})
    const { data: profile, error: profileError } = await supabase!.from('profiles').select('role,business_id,full_name').eq('id', id).single()
    if (profileError || !profile || (profile.role !== 'admin' && profile.role !== 'cashier')) { setLoginError('This account has no staff access yet. Ask the owner to assign its role.'); await supabase!.auth.signOut(); return }
    setRole(profile.role); setBusinessId(profile.business_id); setLiveName(profile.full_name)
    if (profile.role === 'cashier') setPage('pos')
    const [menu, recipeRows, inventory, saleRows, expenseRows, shifts, audit, settings, teamRows] = await Promise.all([
      supabase!.from('products').select('id,name,category,price_idr,icon,color').eq('active', true).order('sort_order'),
      supabase!.from('recipes').select('product_id,ingredient_id,quantity').eq('business_id', profile.business_id),
      supabase!.from('ingredients').select('id,name,stock,unit,low_stock,unit_cost_idr').eq('active', true).order('name'),
      readTodaySales(supabase!, profile.business_id),
      supabase!.from('expenses').select('id,title,category,amount_idr,occurred_at').gte('occurred_at', `${dateStamp()}T00:00:00+09:00`).lt('occurred_at', `${nextDateStamp()}T00:00:00+09:00`).order('occurred_at', { ascending: false }).limit(100),
      supabase!.from('shifts').select('id,user_id,opened_at,closed_at,opening_cash_idr,profiles(full_name,role)').is('closed_at', null).order('opened_at', { ascending: false }),
      profile.role === 'admin' ? supabase!.from('audit_logs').select('id,action,entity,entity_id,created_at,profiles(full_name)').order('created_at', { ascending: false }).limit(30) : Promise.resolve({ data: [], error: null } as any),
      supabase!.from('business_settings').select('loyalty_enabled').eq('business_id', profile.business_id).maybeSingle(),
      profile.role === 'admin' ? supabase!.from('profiles').select('id,full_name,role,active,created_at').eq('business_id', profile.business_id).order('created_at') : Promise.resolve({ data: [], error: null } as any),
    ])
    if (menu.error) {
      setProducts([])
      const detail = [menu.error.code, menu.error.message, menu.error.details].filter(Boolean).join(' · ')
      notify(`Menu gagal dimuat: ${detail || 'kesalahan database'}. Minta admin memeriksa akses tabel products.`, 10000)
    } else if (menu.data?.length) {
      const recipeMap = new Map<string, Record<string, number>>()
      for (const row of recipeRows.data || []) {
        const recipe = recipeMap.get(row.product_id) || {}
        recipe[row.ingredient_id] = Number(row.quantity)
        recipeMap.set(row.product_id, recipe)
      }
      setProducts(menu.data.map((p: any) => ({ id: p.id, name: p.name, category: p.category, price: Number(p.price_idr), icon: p.icon, color: p.color, recipe: recipeMap.get(p.id) || {} })))
      if (recipeRows.error) {
        const detail = [recipeRows.error.code, recipeRows.error.message].filter(Boolean).join(' · ')
        notify(`Menu tampil, tetapi resep tidak terbaca; penjualan belum bisa disimpan. Admin: periksa akses tabel recipes. ${detail}`, 10000)
      }
    } else {
      setProducts([])
      notify('Tidak ada menu aktif di database. Hubungi admin.')
    }
    if (inventory.data) setStock(inventory.data.map((s: any) => ({ id: s.id, name: s.name, amount: Number(s.stock), unit: s.unit, low: Number(s.low_stock), cost: Number(s.unit_cost_idr) })))
    if (saleRows.error) {
      const detail = [saleRows.error.code, saleRows.error.message, saleRows.error.details].filter(Boolean).join(' · ')
      notify(`Penjualan gagal dimuat: ${detail || 'kesalahan database'}. Periksa akses tabel sales dan sale_items.`, 10000)
    } else {
      setSales((saleRows.data || []).map((s: any) => ({ id: s.id.slice(0, 8).toUpperCase(), total: Number(s.total_idr), payment: s.payment_method, date: new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jayapura', hour: '2-digit', minute: '2-digit' }).format(new Date(s.created_at)), items: (s.sale_items || []).map((i: any) => `${i.product_name} · ${i.quantity}`).join(', ') })))
    }
    if (expenseRows.data) setExpenses(expenseRows.data.map((e: any) => ({ id: e.id, title: e.title, category: e.category, amount: Number(e.amount_idr), date: new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jayapura', dateStyle: 'medium' }).format(new Date(e.occurred_at)) })))
    const ownOpen = (shifts.data || []).find((s: any) => s.user_id === id)
    setOpenShiftId(ownOpen?.id || ''); setShiftOpen(Boolean(ownOpen))
    if (audit.data) setLogs(audit.data.map((a: any) => `${a.action} · ${a.entity} · ${a.profiles?.full_name || 'staff'} · ${new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jayapura', hour: '2-digit', minute: '2-digit' }).format(new Date(a.created_at))}`))
    setLoyaltyOn(Boolean(settings.data?.loyalty_enabled))
    if (teamRows.data) setTeam(teamRows.data)
    setWorkspaceAuthorized(true)
  }
  useEffect(() => {
    if (!supabase || demo || !session?.user?.id || !businessId) return
    let active = true
    const refreshSales = async () => {
      const { data, error } = await readTodaySales(supabase, businessId)
      if (!active || error || !data) return
      setSales(data.map((sale: any) => ({ id: sale.id.slice(0, 8).toUpperCase(), total: Number(sale.total_idr), payment: sale.payment_method, date: new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jayapura', hour: '2-digit', minute: '2-digit' }).format(new Date(sale.created_at)), items: (sale.sale_items || []).map((item: any) => `${item.product_name} · ${item.quantity}`).join(', ') })))
    }
    const channel = supabase.channel(`live-sales-${businessId}-${session.user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales', filter: `business_id=eq.${businessId}` }, () => {
        void refreshSales()
      })
      .subscribe()
    return () => { active = false; void supabase.removeChannel(channel) }
  }, [session?.user?.id, role, demo, businessId])
  useEffect(() => {
    if (!supabase || demo || role !== 'admin' || !session?.user?.id || !businessId) return
    let active = true
    const refreshUnread = async () => {
      const { count } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('business_id', businessId).eq('recipient_id', session.user.id).is('read_at', null)
      if (active) setNewOrderCount(count || 0)
    }
    void refreshUnread()
    const channel = supabase.channel(`notification-badge-${businessId}-${session.user.id}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${session.user.id}` }, payload => {
      setNewOrderCount(count => count + 1)
      const notice = payload.new as any
      notify(`${notice.title}: ${notice.body}`, 6000)
    }).subscribe()
    return () => { active = false; void supabase.removeChannel(channel) }
  }, [session?.user?.id, role, demo, businessId])
  useEffect(() => {
    const openHistory = () => setPage('history')
    window.addEventListener('selero:open-history', openHistory)
    if (new URLSearchParams(window.location.search).get('view') === 'notifications') setPage('notifications')
    return () => window.removeEventListener('selero:open-history', openHistory)
  }, [])
  async function login(e: React.FormEvent) {
    e.preventDefault()
    setLoginError('')
    if (!supabase) { setLoginError('Login is unavailable because Supabase is not configured.'); return }
    setLoginLoading(true)
    try {
      window.localStorage.setItem(rememberStorageKey, String(rememberMe))
      const { error } = await signInWithIdentifier(supabase, identifier, password)
      if (error) setLoginError('Username or password is incorrect. Check your details and try again.')
      else setPassword('')
    } catch {
      setLoginError('Unable to sign in right now. Check your connection and try again.')
    } finally {
      setLoginLoading(false)
    }
  }
  async function exitDemo() {
    setDemo(false)
    if (supabase && session) {
      setLoading(true)
      const { error } = await supabase.auth.signOut()
      if (error) { setLoginError('Unable to sign out. Please try again.'); setLoading(false); return }
    }
    setSession(null)
    setRole('cashier')
    setWorkspaceAuthorized(false)
    setBusinessId('')
    setOpenShiftId('')
    setLiveName('')
    setTeam([])
    setLoading(false)
  }
  function log(message: string) { if (demo) setLogs(prev => [`${message} · ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jayapura' })}`, ...prev].slice(0, 12)) }
  function notify(msg: string, duration = 2600) { setToast(msg); window.setTimeout(() => setToast(''), duration) }
  function addToCart(id: string | number) { setCart(c => ({ ...c, [id]: (c[id] || 0) + 1 })) }
  function changeQty(id: string | number, delta: number) { setCart(c => { const next = { ...c, [id]: (c[id] || 0) + delta }; if (next[id] <= 0) delete next[id]; return next }) }
  const cartItems = products.filter(p => cart[p.id])
  const cartTotal = cartItems.reduce((sum, p) => sum + p.price * cart[p.id], 0)
  const todaySales = sales.reduce((s, sale) => s + sale.total, 0)
    const todayExpenses = expenses.filter(e => e.date.startsWith('Today') || e.date === 'Hari ini').reduce((s, e) => s + e.amount, 0)
  const lowStock = stock.filter(s => s.amount <= s.low)
  const filteredProducts = useMemo(() => products.filter(p => (category === 'All' || p.category === category) && p.name.toLowerCase().includes(query.toLowerCase())), [products, category, query])
  async function completeSale() {
    if (!cartItems.length) return
    if (!demo && supabase) {
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      if (cartItems.some(product => typeof product.id !== 'string' || !uuidPattern.test(product.id))) {
        notify('Menu belum dimuat dari database. Segarkan halaman sebelum melanjutkan.')
        return
      }
      const signature = JSON.stringify({ items: cartItems.map(p => ({ product_id: p.id, quantity: cart[p.id] })), payment: payMethod })
      if (!checkoutAttempt.current || checkoutAttempt.current.signature !== signature) checkoutAttempt.current = { signature, key: crypto.randomUUID() }
      let { data, error } = await supabase.rpc('checkout_sale', { items: cartItems.map(p => ({ product_id: p.id, quantity: cart[p.id] })), payment: payMethod, request_key: checkoutAttempt.current.key })
      if (error?.code === 'PGRST202') ({ data, error } = await supabase.rpc('checkout_sale', { items: cartItems.map(p => ({ product_id: p.id, quantity: cart[p.id] })), payment: payMethod }))
      if (error) { notify(error.message.includes('Start a shift') ? 'Mulai shift terlebih dahulu' : error.message); return }
      checkoutAttempt.current = null
      if (data?.id) void supabase.functions.invoke('dispatch-push', { body: { event: 'sale', id: data.id } })
      if (data) setSales(prev => [{ id: String(data.id).slice(0, 8).toUpperCase(), total: Number(data.total_idr), payment: payMethod, date: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jayapura' }), items: cartItems.map(p => `${p.name} · ${cart[p.id]}`).join(', ') }, ...prev])
      setCart({}); await loadWorkspace(session.user.id); notify(data.inventory_tracked === false ? 'Pesanan tersimpan. Stok tidak dikurangi karena resep belum diatur.' : 'Pesanan berhasil disimpan'); return
    }
    const shortIngredient = cartItems.flatMap(p => Object.entries(p.recipe).filter(([ingredient, quantity]) => (stock.find(item => item.id === ingredient)?.amount ?? 0) < quantity * cart[p.id]).map(([ingredient]) => stock.find(item => item.id === ingredient)?.name ?? ingredient))[0]
    if (shortIngredient) { notify(`Stok contoh tidak cukup: ${shortIngredient}`); return }
    const id = `SC-${String(143 + sales.length - sampleSales.length).padStart(4, '0')}`
    const itemText = cartItems.map(p => `${p.name} · ${cart[p.id]}`).join(', ')
    setSales(prev => [{ id, total: cartTotal, payment: payMethod, date: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jayapura' }), items: itemText }, ...prev])
    setStock(prev => prev.map(s => ({ ...s, amount: s.amount - cartItems.reduce((sum, p) => sum + (p.recipe[s.id] || 0) * cart[p.id], 0) })))
    setCart({}); log(`Sale ${id} · ${money(cartTotal)} · ${payMethod}`); notify('Pesanan berhasil disimpan · Data contoh')
  }
  async function saveForm() {
    const value = Number(form.amount)
    if (modal === 'ingredient') {
      if (!form.title.trim() || !Number.isFinite(value) || value < 0 || Number(form.low) < 0 || Number(form.cost) < 0) return
      if (!demo && supabase) {
        const { error } = await supabase.from('ingredients').insert({ business_id: businessId, name: form.title.trim(), unit: form.unit, stock: value, low_stock: Number(form.low), unit_cost_idr: Number(form.cost), active: true })
        if (error) { notify(error.message, 7000); return }
        await loadWorkspace(session.user.id)
        notify('Bahan berhasil ditambahkan')
      }
      setForm({ title: '', category: 'Ingredients', amount: '', unit: 'pcs', low: '0', cost: '0' }); setModal(null); return
    }
    if (!Number.isFinite(value) || !value || value < 0) return
    if (!demo && supabase && modal === 'expense') { const payload = { title: form.title, category: form.category, amount_idr: value, occurred_at: new Date(`${expenseDate}T12:00:00+09:00`).toISOString() }; let savedId: string | undefined; let saveError: { message: string } | null = null; if (editingExpenseId) { const result = await supabase.from('expenses').update(payload).eq('id', editingExpenseId).eq('business_id', businessId); saveError = result.error } else { const result = await supabase.from('expenses').insert({ ...payload, business_id: businessId, created_by: session.user.id }).select('id').single(); saveError = result.error; savedId = result.data?.id } if (saveError) { notify(saveError.message); return } if (savedId) void supabase.functions.invoke('dispatch-push', { body: { event: 'expense', id: savedId } }); await loadWorkspace(session.user.id); setExpensesRevision(revision => revision + 1); notify(editingExpenseId ? (isAdmin ? 'Expense updated' : 'Pengeluaran diperbarui') : (isAdmin ? 'Expense saved' : 'Pengeluaran tersimpan')); setEditingExpenseId(null); setForm({ title: '', category: 'Ingredients', amount: '', unit: 'pcs', low: '0', cost: '0' }); setModal(null); return }
    if (!demo && supabase && modal === 'stock') { const { error } = await supabase.rpc('restock_ingredient', { ingredient: form.category, quantity: value }); if (error) { notify(error.message); return } await loadWorkspace(session.user.id); notify('Stok diperbarui'); setForm({ title: '', category: 'Ingredients', amount: '', unit: 'pcs', low: '0', cost: '0' }); setModal(null); return }
    if (modal === 'expense') { setExpenses(prev => [{ id: `EX-0${32 + prev.length - sampleExpenses.length}`, title: form.title || 'Pengeluaran baru', category: form.category, amount: value, date: new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jayapura', dateStyle: 'medium' }).format(new Date(`${expenseDate}T12:00:00+09:00`)) }, ...prev]); log(`Expense added · ${form.title} · ${money(value)}`); notify('Pengeluaran tersimpan · Data contoh') }
    if (modal === 'stock') { setStock(prev => prev.map(s => s.id === form.category ? { ...s, amount: s.amount + value } : s)); log(`Stock restocked · ${form.category}`); notify('Stok diperbarui · Data contoh') }
    setForm({ title: '', category: 'Ingredients', amount: '', unit: 'pcs', low: '0', cost: '0' }); setModal(null)
  }
  async function saveRecipe(productId: string, ingredientId: string, quantity: number) {
    if (!supabase || !isAdmin || quantity <= 0) return
    const { error } = await supabase.from('recipes').upsert({ business_id: businessId, product_id: productId, ingredient_id: ingredientId, quantity }, { onConflict: 'product_id,ingredient_id' })
    if (error) { notify(error.message, 7000); return }
    await loadWorkspace(session.user.id)
    notify('Resep bahan disimpan')
  }

  if (loading || workspaceLoading) return <div className="center-screen"><div className="spinner" /><span>Checking your secure session...</span></div>
  if (!canAccessWorkspace({ demo, session, role, authorized: workspaceAuthorized })) return <LoginPage
    identifier={identifier}
    onIdentifierChange={value => { setIdentifier(value); setLoginError('') }}
    password={password}
    onPasswordChange={value => { setPassword(value); setLoginError('') }}
    showPassword={showPassword}
    onTogglePassword={() => setShowPassword(value => !value)}
    rememberMe={rememberMe}
    onRememberChange={value => { setRememberMe(value); try { window.localStorage.setItem(rememberStorageKey, String(value)) } catch {} }}
    loginLoading={loginLoading}
    loginError={loginError}
    hasSupabase={hasSupabase}
    onSubmit={login}
    onExploreSample={() => { setDemo(true); setRole('admin') }}
  />

  const nav: { id: Page; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean; group?: string }[] = [
    { id: 'overview', label: t('overview'), icon: LayoutDashboard, adminOnly: true, group: 'WORKSPACE' },
    { id: 'pos', label: t('pos'), icon: ShoppingBag, group: 'WORKSPACE' },
    { id: 'inventory', label: t('inventory'), icon: Boxes, adminOnly: true },
    { id: 'expenses', label: t('expenses'), icon: Wallet },
    { id: 'finance', label: t('finance'), icon: CircleDollarSign, adminOnly: true, group: 'DATA' },
    { id: 'shifts', label: t('shifts'), icon: Clock3, group: 'MANAGEMENT' },
    { id: 'reports', label: t('reports'), icon: FileBarChart, adminOnly: true },
    { id: 'team', label: t('team'), icon: Users, adminOnly: true },
    { id: 'activity', label: t('activity'), icon: Activity, adminOnly: true },
    { id: 'history', label: isAdmin ? 'Sales history' : 'Riwayat penjualan', icon: ReceiptText, group: 'DATA' },
    { id: 'notifications', label: isAdmin ? 'Notifications' : 'Notifikasi', icon: Bell, adminOnly: true, group: 'DATA' },
  ]
  const allowedNav = nav.filter(n => !n.adminOnly || isAdmin)

  return <div className="app-shell">
    {mobileMenu && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setMobileMenu(false)} />}
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}><div className="sidebar-brand"><div className="brand-mark"><Coffee size={19} /></div><div className="sidebar-brand-copy"><span className="sidebar-wordmark">SELERO COFFEE</span><span className="sidebar-subtitle">OPERATIONS SYSTEM</span></div><button className="mobile-close icon-button" onClick={() => setMobileMenu(false)} aria-label="Tutup menu"><X size={18} /></button></div><div className="location-switch"><div className="location-pin">S</div><div><b>Selero Coffee</b><small>Ternate, Indonesia</small></div><ChevronDown size={14} /></div><div className="nav-scroll">{allowedNav.map((item) => <div key={item.id}>{item.group && <div className="nav-group">{item.group}</div>}<button className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => { setPage(item.id); setMobileMenu(false) }}><item.icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{item.id === 'inventory' && lowStock.length > 0 && <b className="nav-count">{lowStock.length}</b>}{item.id === 'pos' && <span className="nav-shortcut">⌘ 1</span>}</button></div>)}</div><div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><BookOpen size={16} /></div><b>Perlu bantuan?</b><p>Temukan panduan singkat untuk memulai.</p><button onClick={() => notify('Panduan akan segera tersedia')}>Buka pusat bantuan <ArrowUpRight size={13} /></button></div><div className="side-profile"><div className="avatar">{isAdmin ? 'A' : 'K'}</div><div className="profile-copy"><b>{demo ? (isAdmin ? 'Admin Contoh' : 'Kasir Contoh') : (liveName || session?.user?.email?.split('@')[0])}</b><small>{isAdmin ? t('admin') : t('cashier')}</small></div><button title={demo ? t('logout') : 'Keluar'} onClick={exitDemo} className="icon-button" aria-label={demo ? t('logout') : 'Keluar'}><LogOut size={16} /></button></div></div></aside>
    <main className="main-area"><header className="topbar"><button className="mobile-menu icon-button" onClick={() => setMobileMenu(true)} aria-label={isAdmin ? 'Open menu' : 'Buka menu'}><Menu size={20} /></button><div className="breadcrumb"><span>Selero Coffee</span><span className="crumb-slash">/</span><b>{page === 'history' ? (isAdmin ? 'Sales history' : 'Riwayat penjualan') : page === 'notifications' ? (isAdmin ? 'Notifications' : 'Notifikasi') : t(page)}</b></div><div className="top-actions">{demo && <span className="demo-badge"><span /> {t('sample')}</span>}<button className="icon-button notification-btn" aria-label={isAdmin ? 'Notifications' : 'Notifikasi'} onClick={() => { if (isAdmin && !demo) setPage('notifications'); else if (newOrderCount) { setNewOrderCount(0); notify(`${newOrderCount} pesanan baru diterima`, 6000) } else notify(lowStock.length ? `${lowStock.length} bahan perlu restok` : 'Tidak ada notifikasi baru') }}><Bell size={18} />{(lowStock.length > 0 || newOrderCount > 0) && <i />}</button><div className="top-divider" /><button className="top-avatar" onClick={demo ? () => setRole(isAdmin ? 'cashier' : 'admin') : undefined} title={isAdmin ? 'Switch demo role' : 'Ganti peran demo'}>{isAdmin ? 'A' : 'K'}</button></div></header>
      <div className="content-area">
    {page === 'overview' && (demo ? <Overview t={t} todaySales={todaySales} todayExpenses={todayExpenses} sales={sales} lowStock={lowStock} products={products} role={role} setPage={setPage} loyaltyOn={loyaltyOn} setLoyaltyOn={setLoyaltyOn} demo /> : supabase && isAdmin && <ExecutiveDashboard supabase={supabase} businessId={businessId} userId={session.user.id} stock={stock} setPage={setPage} onEdit={(target, from, until) => { setFinanceManageRange({ from, until }); setPage(target) }} notify={notify} />)}
        {page === 'pos' && <section className="pos-layout"><div className="pos-menu"><div className="page-heading pos-heading"><div><span className="eyebrow">SELERO COFFEE · KASIR</span><h1>{t('newSale')}<span>.</span></h1><p>Pilih menu untuk menambahkannya ke pesanan.</p></div><div className="shift-pill"><span className={shiftOpen ? 'live-dot' : 'closed-dot'} />{shiftOpen ? (demo ? 'Shift dimulai · 08:00' : 'Shift berjalan') : 'Shift belum dimulai'}</div></div><div className="menu-toolbar"><a className="panel-link" href={import.meta.env.BASE_URL + 'menu/selero-coffee-menu.jpg'} target="_blank" rel="noreferrer">Foto menu <ArrowUpRight size={13} /></a><div className="search-box"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari menu..." /><kbd>⌘ K</kbd></div><div className="category-tabs">{['All', 'Coffee', 'Non-coffee', 'Fresh', 'Snack'].map((c, i) => <button key={c} className={category === c ? 'selected' : ''} onClick={() => setCategory(c)}>{['Semua', 'Kopi', 'Non-kopi', 'Minuman segar', 'Camilan'][i]}</button>)}</div></div><div className="product-grid">{filteredProducts.map(p => { const name = p.name.toLowerCase(); const photo = name.includes('coklat') || name.includes('chocho') ? 'chocolate' : name.includes('caramel') ? 'caramel' : p.category === 'Coffee' ? 'coffee' : null; const photoPosition = photo === 'coffee' ? '0%' : photo === 'caramel' ? '50%' : '100%'; const productColor = p.color === 'toast' ? 'toast-product' : p.color; return <button className="product-card" key={p.id} onClick={() => addToCart(p.id)}><div className={`product-art ${productColor}${photo ? ` photo-${photo}` : ''}`} style={photo ? { backgroundImage: `url("${import.meta.env.BASE_URL}menu/drink-photo-triptych.jpg")`, backgroundPosition: `center ${photoPosition}` } : undefined} aria-label={photo ? `${p.name} drink photo` : undefined}><span>{p.icon}</span><i>SELERO</i></div><div className="product-info"><div><b>{p.name}</b><small>{({Coffee:'Kopi','Non-coffee':'Non-kopi',Fresh:'Minuman segar',Snack:'Camilan'} as Record<string,string>)[p.category] || p.category}</small></div><strong>{money(p.price)}</strong></div><span className="add-product"><Plus size={15} /></span></button>})}</div></div><aside className="cart-panel"><div className="cart-title"><div><span className="eyebrow">PESANAN #{String(sales.length + 143).padStart(4, '0')}</span><h2>{t('cart')}<span>.</span></h2></div><button className="icon-button" onClick={() => setCart({})} title="Hapus pesanan"><X size={17} /></button></div><div className="cart-items">{cartItems.length === 0 ? <div className="cart-empty"><div className="empty-cup">☕</div><b>{t('empty')}</b><small>Pesanan akan muncul di sini</small></div> : cartItems.map(p => <div className="cart-row" key={p.id}><div className={`mini-product ${p.color === 'toast' ? 'toast-product' : p.color}`}>{p.icon}</div><div className="cart-product-copy"><b>{p.name}</b><small>{money(p.price)}</small></div><div className="quantity-control"><button aria-label="Kurangi jumlah" onClick={() => changeQty(p.id, -1)}><Minus size={12} /></button><b>{cart[p.id]}</b><button aria-label="Tambah jumlah" onClick={() => changeQty(p.id, 1)}><Plus size={12} /></button></div><strong>{money(p.price * cart[p.id])}</strong></div>)}</div><div className="cart-bottom"><div className="payment-label">METODE PEMBAYARAN</div><div className="payment-options"><button className={payMethod === 'Cash' ? 'chosen' : ''} onClick={() => setPayMethod('Cash')}><Wallet size={16} />Tunai</button><button className={payMethod === 'QRIS' ? 'chosen' : ''} onClick={() => setPayMethod('QRIS')}><CreditCard size={16} />QRIS</button><button className={payMethod === 'Bank Transfer' ? 'chosen' : ''} onClick={() => setPayMethod('Bank Transfer')}><CreditCard size={16} />Transfer bank</button><button className={payMethod === 'Credit/Debit Card' ? 'chosen' : ''} onClick={() => setPayMethod('Credit/Debit Card')}><CreditCard size={16} />Kartu debit/kredit</button></div><div className="total-row"><span>Subtotal</span><b>{money(cartTotal)}</b></div><div className="total-row service-row"><span>Biaya layanan</span><span>{money(0)}</span></div><div className="grand-total"><span>Total</span><b>{money(cartTotal)}</b></div><button className="primary-btn charge-btn" disabled={!cartItems.length} onClick={completeSale}>Bayar sekarang <ArrowUpRight size={16} /></button><small className="sample-cart-note">{demo ? 'Demo memperbarui stok contoh di perangkat ini.' : 'Penjualan disimpan; stok berkurang jika resep bahan sudah diatur.'}</small></div></aside></section>}
    {page === 'inventory' && (demo ? <Inventory t={t} stock={stock} setModal={setModal} onQuickAdd={(id: string) => { setStock(s => s.map(item => item.id === id ? { ...item, amount: item.amount + 500 } : item)); log(`Stock restocked · ${id} · 500`); notify('500 unit ditambahkan · Data contoh') }} /> : <LiveInventory stock={stock} products={products} t={t} onAddIngredient={() => { setForm({ title: '', category: 'Ingredients', amount: '', unit: 'pcs', low: '0', cost: '0' }); setModal('ingredient') }} onSaveRecipe={saveRecipe} onAddStock={() => setModal('stock')} onQuickAdd={async id => { const { error } = await supabase!.rpc('restock_ingredient', { ingredient: id, quantity: 500 }); if (error) { notify(error.message); return } await loadWorkspace(session.user.id); notify('500 ditambahkan ke stok') }} />)}
        {page === 'expenses' && (demo ? <Expenses t={t} expenses={expenses} setModal={setModal} /> : <LiveExpenses supabase={supabase!} businessId={businessId} isAdmin={isAdmin} refreshKey={expensesRevision} initialRange={financeManageRange} t={t} onAdd={day => { setEditingExpenseId(null); setExpenseDate(day); setForm({ title: '', category: 'Ingredients', amount: '', unit: 'pcs', low: '0', cost: '0' }); setModal('expense') }} onEdit={expense => { setEditingExpenseId(expense.id); setExpenseDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jayapura' }).format(new Date(expense.occurred_at))); setForm({ title: expense.title, category: expense.category, amount: String(expense.amount_idr), unit: 'pcs', low: '0', cost: '0' }); setModal('expense') }} />)}
        {page === 'finance' && !demo && supabase && <FinanceCenter supabase={supabase} businessId={businessId} userId={session.user.id} notify={notify} initialRange={financeManageRange} onManageSource={(target, from, until) => { setFinanceManageRange({ from, until }); setPage(target) }} />}
        {page === 'shifts' && <Shifts t={t} shiftOpen={shiftOpen} setShiftOpen={setShiftOpen} sales={sales} log={log} demo={demo} supabase={supabase} userId={session?.user?.id} shiftId={openShiftId} onShiftChange={loadWorkspace} notify={notify} />}
        {page === 'reports' && (demo ? <Reports t={t} sales={sales} expenses={expenses} products={products} /> : <LiveReports sales={sales.map(s => ({ ...s, amount: s.total }))} expenses={expenses} t={t} />)}
        {page === 'team' && (demo ? <Team t={t} /> : <LiveTeam team={team} t={t} />)}
        {page === 'activity' && <ActivityPage t={t} logs={logs} demo={demo} />}
        {page === 'history' && (demo ? <ActivityPage t={t} logs={logs} demo /> : <SalesHistory supabase={supabase!} businessId={businessId} isAdmin={isAdmin} notify={notify} products={products} initialRange={financeManageRange} />)}
        {page === 'notifications' && isAdmin && !demo && <NotificationsInbox supabase={supabase!} businessId={businessId} userId={session.user.id} notify={notify} onUnread={setNewOrderCount} />}
      </div><footer className="app-footer"><span>SELERO COFFEE OS <i>·</i> Ternate</span><span>Semua harga dalam IDR <i>·</i> WIT (UTC+9)</span></footer>
    </main>
    {modal && <div className="modal-backdrop" onClick={() => setModal(null)}><form className="modal-card" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); saveForm() }}><div className="modal-top"><div><span className="eyebrow">SELERO COFFEE</span><h2>{modal === 'expense' ? (editingExpenseId ? (isAdmin ? 'Edit expense' : 'Ubah pengeluaran') : t('addExpense')) : modal === 'ingredient' ? (isAdmin ? 'Add ingredient' : 'Tambah bahan') : t('addStock')}</h2></div><button type="button" className="icon-button" onClick={() => setModal(null)}><X size={18} /></button></div>{modal === 'expense' ? <><label>{t('title')}<input autoFocus value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Ice delivery" required /></label><label>{t('category')}<select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}><option>Ingredients</option><option>Electricity</option><option>Water</option><option>Ice</option><option>Rent</option><option>Salaries</option><option>Internet</option><option>Supplies</option><option>Other</option></select></label><label>{isAdmin ? 'Expense date' : 'Tanggal pengeluaran'}<input type="date" value={expenseDate} max={dateStamp()} onChange={e => setExpenseDate(e.target.value)} required /></label><label>{t('amount')}<input type="number" min="1" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="150000" required /></label></> : modal === 'ingredient' ? <><label>{isAdmin ? 'Ingredient name' : 'Nama bahan'}<input autoFocus value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder={isAdmin ? 'e.g. Ground coffee' : 'contoh: Kopi bubuk'} required /></label><label>{isAdmin ? 'Unit' : 'Satuan'}<select value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}><option value="g">gram (g)</option><option value="ml">milliliter (ml)</option><option value="pcs">pieces</option></select></label><label>{isAdmin ? 'Opening stock' : 'Stok awal'}<input type="number" min="0" step="0.001" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} required /></label><label>{isAdmin ? 'Minimum level' : 'Batas minimum'}<input type="number" min="0" step="0.001" value={form.low} onChange={e => setForm(f => ({ ...f, low: e.target.value }))} required /></label><label>{isAdmin ? 'Unit cost (IDR)' : 'Biaya per satuan (IDR)'}<input type="number" min="0" step="0.01" value={form.cost} onChange={e => setForm(f => ({ ...f, cost: e.target.value }))} required /></label></> : <><label>Ingredient<select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>{stock.map(s => <option key={s.id} value={s.id}>{s.name} · {s.unit}</option>)}</select></label><label>{t('amount')} · amount to add<input type="number" min="1" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="500" required /></label></>}<div className="modal-actions"><button type="button" className="secondary-btn" onClick={() => setModal(null)}>{t('cancel')}</button><button className="primary-btn">{editingExpenseId && modal === 'expense' ? (isAdmin ? 'Update expense' : 'Simpan perubahan') : t('save')} <Check size={15} /></button></div><small className="sample-cart-note">{modal === 'expense' ? (isAdmin ? 'Saved to the business expense ledger.' : 'Pengeluaran disimpan ke catatan usaha.') : 'Changes are saved to the business database.'}</small></form></div>}
    {toast && <div className="toast"><Check size={16} />{toast}</div>}
  </div>
}

function Overview({ t, todaySales, todayExpenses, sales, lowStock, products, role, setPage, loyaltyOn, setLoyaltyOn, demo }: any) {
  const bars = [32, 48, 38, 60, 52, 78, 64]
  const chartLabels = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
  return <><div className="page-heading overview-heading"><div><span className="eyebrow">{new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jayapura', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date()).toUpperCase()} <span className="eyebrow-dot">·</span> TERNATE, WIT</span><h1>{t('welcome')}<span>.</span></h1><p>{t('subtitle')}</p></div><button className="date-button"><CalendarDays size={15} />{t('date')}<ChevronDown size={14} /></button></div><div className="sample-notice"><Sparkles size={15} /><span>{demo ? 'Ruang demo · semua angka adalah data contoh, bukan catatan usaha sebenarnya.' : 'Ruang aktif · total transaksi adalah data nyata; tren dasbor hanya ilustrasi.'}</span><button onClick={() => setPage('pos')}>Buka kasir <ArrowUpRight size={14} /></button></div>{role === 'cashier' && <div className="cashier-quick"><div><b>Siap menerima pesanan berikutnya?</b><span>Buka kasir untuk memulai transaksi baru.</span></div><button className="primary-btn" onClick={() => setPage('pos')}>Buka kasir <ArrowUpRight size={15} /></button></div>}<div className="metric-grid"><Metric icon={<CircleDollarSign size={18} />} label={t('revenue')} value={money(todaySales)} delta="12.8%" color="green" sub="dibanding kemarin"/><Metric icon={<ShoppingBag size={18} />} label={t('orders')} value={String(sales.length + 20)} delta="8.2%" color="green" sub="dibanding kemarin"/><Metric icon={<ArrowDownLeft size={18} />} label={t('expensesToday')} value={money(todayExpenses)} delta="4.1%" color="rose" sub="dibanding kemarin"/><Metric icon={<Wallet size={18} />} label={t('net')} value={money(Math.max(0, todaySales - todayExpenses))} delta="16.4%" color="green" sub="perkiraan hari ini"/></div><div className="dashboard-grid"><div className="panel sales-chart-panel"><div className="panel-header"><div><span className="eyebrow">RINGKASAN</span><h2>{t('week')}<span>.</span></h2></div><button className="select-small">Minggu ini <ChevronDown size={13} /></button></div><div className="chart-summary"><b>{money(2875000)}</b><span className="positive"><ArrowUpRight size={14} /> 12.8%</span><small>dibanding minggu lalu</small></div><div className="chart-area"><div className="chart-y-axis"><span>Rp 600k</span><span>Rp 400k</span><span>Rp 200k</span><span>Rp 0</span></div><div className="chart-bars">{bars.map((height, i) => <div className="bar-column" key={i}><div className={`bar ${i === 5 ? 'bar-highlight' : ''}`} style={{ height: `${height}%` }}><span className="bar-tooltip">{money((height + 15) * 6000)}</span></div><small>{chartLabels[i]}</small></div>)}</div></div><div className="chart-legend"><span><i className="legend-dot" /> Pendapatan penjualan</span><span className="chart-sample-label">Tren contoh</span></div></div><div className="panel stock-panel"><div className="panel-header"><div><span className="eyebrow">PERSEDIAAN</span><h2>{t('stockAlert')}<span>.</span></h2></div><button className="panel-link" onClick={() => setPage('inventory')}>{t('seeAll')} <ArrowUpRight size={13} /></button></div><p className="panel-subtitle">{t('stockSub')}</p>{lowStock.length ? lowStock.map((s: Stock) => <div className="stock-alert-row" key={s.id}><div className="stock-item-avatar">{s.id === 'cup' ? '🥤' : s.id === 'milk' ? '🥛' : '📦'}</div><div className="stock-item-copy"><b>{s.name}</b><small>{s.amount} {s.unit} tersisa</small></div><span className="low-tag"><i /> Rendah</span></div>) : <div className="stock-allgood"><Check size={17} /> Semua bahan tersedia dengan baik</div>}<button className="restock-link" onClick={() => setPage('inventory')}>Tinjau stok bahan <ArrowUpRight size={14} /></button></div></div><div className="lower-grid"><div className="panel transactions-panel"><div className="panel-header"><div><span className="eyebrow">AKTIVITAS TERBARU</span><h2>{t('recent')}<span>.</span></h2></div><button className="panel-link" onClick={() => setPage('reports')}>{t('seeAll')} <ArrowUpRight size={13} /></button></div><div className="table-wrap"><table><thead><tr><th>PESANAN</th><th>MENU</th><th>WAKTU</th><th>PEMBAYARAN</th><th className="align-right">JUMLAH</th></tr></thead><tbody>{sales.slice(0, 4).map((sale: Sale) => <tr key={sale.id}><td className="order-id">{sale.id}</td><td className="item-cell">{sale.items}</td><td>{sale.date}</td><td><span className="payment-pill"><span className={sale.payment === 'QRIS' ? 'qris-dot' : 'cash-dot'} />{sale.payment}</span></td><td className="align-right amount-cell">{money(sale.total)}</td></tr>)}</tbody></table></div></div><div className="panel loyalty-panel"><div className="loyalty-top"><div><span className="eyebrow">PROGRAM PELANGGAN</span><h2>{t('loyalty')}<span>.</span></h2></div><button className={`toggle ${loyaltyOn ? 'on' : ''}`} onClick={() => setLoyaltyOn(!loyaltyOn)} aria-label="Toggle loyalty"><i /></button></div><div className="loyalty-visual"><div className="loyalty-cup">☕</div><div><b>{t('loyaltySub')}</b><span>PROGRAM CONTOH SELERO REWARDS</span></div></div><div className="stamp-row">{[1, 2, 3, 4, 5, 6].map(i => <div className={`stamp ${i < 5 ? 'stamped' : i === 6 ? 'free' : ''}`} key={i}>{i === 6 ? <Sparkles size={14} /> : i < 5 ? <Check size={13} /> : <Coffee size={13} />}</div>)}</div><div className="loyalty-bottom"><span>48 {t('customers')}</span><button onClick={() => setLoyaltyOn(!loyaltyOn)}>{loyaltyOn ? 'Program aktif' : 'Program dijeda'} <span className="live-dot" /></button></div></div></div><div className="top-products-strip">{products.slice(0, 3).map((p: Product, i: number) => <div key={p.id} className="top-product"><span className="product-rank">0{i + 1}</span><span className="top-product-emoji">{p.icon}</span><div><b>{p.name}</b><small>{[124, 86, 63][i]} {t('sold')} minggu ini</small></div><div className="product-trend"><span style={{ width: `${78 - i * 16}%` }} /></div><span className="trend-label">+{[18, 12, 8][i]}%</span></div>)}</div></> 
}

function Metric({ icon, label, value, delta, color, sub }: any) { return <div className="metric-card"><div className="metric-head"><span className={`metric-icon ${color}`}>{icon}</span><span className={`metric-delta ${color}`}><ArrowUpRight size={13} />{delta}</span></div><span className="metric-label">{label}</span><b className="metric-value">{value}</b><small className="metric-sub">{sub}</small><div className={`metric-decoration ${color}`} /></div> }

function Inventory({ t, stock, setModal, onQuickAdd }: any) { const [term, setTerm] = useState(''); const [filter, setFilter] = useState('All'); const shown = stock.filter((s: Stock) => s.name.toLowerCase().includes(term.toLowerCase()) && (filter === 'All' || (filter === 'Low stock' ? s.amount <= s.low : s.amount > s.low))); return <><div className="page-heading"><div><span className="eyebrow">OPERATIONS · BAHAN</span><h1>{t('inventory')}<span>.</span></h1><p>Track ingredients and restock before you run out.</p></div><button className="primary-btn" onClick={() => setModal('stock')}><Plus size={16} />{t('addStock')}</button></div><div className="sample-notice"><Sparkles size={15} /><span>Inventory levels are sample values. Checkout deducts ingredients using each menu recipe.</span></div><div className="inventory-summary"><div><span>BAHAN</span><b>{stock.length}</b><small>bahan tercatat</small></div><div><span>STOK MENIPIS</span><b className="summary-alert">{stock.filter((s: Stock) => s.amount <= s.low).length}</b><small>perlu diperiksa</small></div><div><span>PERKIRAAN NILAI STOK</span><b>{money(stock.reduce((sum: number, s: Stock) => sum + s.amount * s.cost, 0))}</b><small>perkiraan</small></div></div><div className="panel inventory-panel"><div className="table-toolbar"><div className="search-box inventory-search"><Search size={16} /><input placeholder="Cari bahan..." value={term} onChange={e => setTerm(e.target.value)} /></div><div className="filter-tabs">{['All', 'Low stock', 'In stock'].map(x => <button key={x} className={filter === x ? 'selected' : ''} onClick={() => setFilter(x)}>{x}</button>)}</div></div><div className="table-wrap"><table className="inventory-table"><thead><tr><th>BAHAN</th><th>JUMLAH STOK</th><th>STATUS</th><th>PEMAKAIAN RESEP</th><th className="align-right">TINDAKAN</th></tr></thead><tbody>{shown.map((s: Stock) => <tr key={s.id}><td><div className="ingredient-cell"><span className={`ingredient-icon ${s.id}`}>{s.id === 'coffee' ? '🫘' : s.id === 'milk' ? '🥛' : s.id === 'cup' ? '🥤' : '📦'}</span><div><b>{s.name}</b><small>Batas minimum {s.low} {s.unit}</small></div></div></td><td><div className="stock-progress"><div><b>{s.amount.toLocaleString()} {s.unit}</b><small>{Math.min(100, s.amount / (s.low * 2) * 100).toFixed(0)}%</small></div><div className="progress-track"><i className={s.amount <= s.low ? 'progress-low' : ''} style={{ width: `${Math.min(100, s.amount / (s.low * 2) * 100)}%` }} /></div></div></td><td><span className={`status-pill ${s.amount <= s.low ? 'status-low' : 'status-good'}`}><i />{s.amount <= s.low ? t('low') : t('inStock')}</span></td><td className="recipe-usage">{s.id === 'coffee' ? '18 g per kopi' : s.id === 'milk' ? '120–150 ml per latte' : s.id === 'cup' ? '1 gelas per minuman' : 'Resep menu'}</td><td className="align-right"><button className="small-action" onClick={() => onQuickAdd(s.id)}><Plus size={14} /> Tambah stok 500</button></td></tr>)}</tbody></table></div><div className="table-foot">Showing {shown.length} of {stock.length} ingredients <span>Angka stok adalah data contoh</span></div></div></> }

function Expenses({ t, expenses, setModal }: any) { const total = expenses.reduce((s: number, e: Expense) => s + e.amount, 0); return <><div className="page-heading"><div><span className="eyebrow">FINANCE · OUTGOINGS</span><h1>{t('expenses')}<span>.</span></h1><p>Catat pengeluaran harian dan pantau keuntungan usahamu.</p></div><button className="primary-btn" onClick={() => setModal('expense')}><Plus size={16} />{t('addExpense')}</button></div><div className="sample-notice"><Sparkles size={15} /><span>Semua nominal adalah data contoh dan hanya tersimpan selama sesi demo.</span></div><div className="expense-stats"><div className="panel expense-total"><span className="eyebrow">TOTAL TERCATAT · BULAN INI</span><b>{money(total + 2430000)}</b><small><span className="positive"><ArrowDownLeft size={13} /> 6.2%</span> lebih rendah dari bulan lalu</small><div className="expense-mini-bars">{[34, 58, 42, 75, 52, 88, 66, 46, 79, 55, 62, 70].map((n, i) => <i key={i} style={{ height: `${n}%` }} />)}</div></div><div className="panel category-breakdown"><span className="eyebrow">BERDASARKAN KATEGORI</span><h2>Rincian pengeluaran<span>.</span></h2>{[['Ingredients', 68, 'brown'], ['Utilities', 21, 'gold'], ['Supplies', 11, 'sage']].map(([name, n, col]) => <div className="category-meter" key={name as string}><div><span>{name}</span><b>{n}%</b></div><i><span className={`meter-${col}`} style={{ width: `${n}%` }} /></i></div>)}</div></div><div className="panel expense-list"><div className="panel-header"><div><span className="eyebrow">ENTRI TERBARU</span><h2>Semua pengeluaran<span>.</span></h2></div><button className="select-small">This month <ChevronDown size={13} /></button></div><div className="table-wrap"><table><thead><tr><th>KETERANGAN</th><th>KATEGORI</th><th>TANGGAL</th><th className="align-right">JUMLAH</th></tr></thead><tbody>{expenses.map((e: Expense) => <tr key={e.id}><td><div className="expense-name"><span><Wallet size={15} /></span><b>{e.title}</b></div></td><td><span className="category-tag">{e.category}</span></td><td>{e.date}</td><td className="align-right amount-cell">{money(e.amount)}</td></tr>)}</tbody></table></div></div></> }

function ShiftsSample({ t, shiftOpen, setShiftOpen, sales, log }: any) { return <><div className="page-heading"><div><span className="eyebrow">TIM · KEHADIRAN</span><h1>{t('shifts')}<span>.</span></h1><p>Lihat staf yang bertugas dan perkembangan hari ini.</p></div><button className={`primary-btn ${shiftOpen ? 'end-shift-btn' : ''}`} onClick={() => { setShiftOpen(!shiftOpen); log(shiftOpen ? 'Shift ended · Sample Admin' : 'Shift opened · Sample Admin'); }}>{shiftOpen ? <Check size={16} /> : <Plus size={16} />}{shiftOpen ? t('endShift') : t('beginShift')}</button></div><div className="sample-notice"><Sparkles size={15} /><span>Catatan shift ini adalah data contoh dan hanya tersimpan selama sesi demo.</span></div><div className="shift-banner"><div className="shift-clock-icon"><Clock3 size={24} /></div><div className="shift-banner-copy"><span className="eyebrow">SHIFT SAAT INI</span><b>{shiftOpen ? 'Sample Admin · Cashier' : t('closed')}</b><small>{shiftOpen ? 'Dimulai pukul 08.00 · Selasa, 2 Des' : 'Mulai shift untuk mencatat jam kerja dan total tunai.'}</small></div><span className={`shift-status ${shiftOpen ? 'shift-active' : ''}`}><i />{shiftOpen ? t('open') : 'Closed'}</span></div><div className="metric-grid shift-metrics"><Metric icon={<Clock3 size={18} />} label="JAM KERJA HARI INI" value={shiftOpen ? '02h 42m' : '—'} delta="" color="green" sub="Sesi saat ini"/><Metric icon={<ShoppingBag size={18} />} label="PESANAN DILAYANI" value={String(sales.length + 20)} delta="" color="green" sub="Total shift contoh"/><Metric icon={<Wallet size={18} />} label="UANG TUNAI DITERIMA" value={money(435000)} delta="" color="green" sub="Nominal contoh"/><Metric icon={<Users size={18} />} label="STAF BERTUGAS" value={shiftOpen ? '1' : '0'} delta="" color="green" sub="Tim contoh"/></div><div className="panel schedule-panel"><div className="panel-header"><div><span className="eyebrow">HARI INI · 2 DESEMBER</span><h2>Jadwal shift<span>.</span></h2></div><button className="panel-link">Jadwal lengkap <ArrowUpRight size={13} /></button></div>{[{ name: 'Sample Admin', initials: 'SA', role: 'Manager · Shift pembukaan', time: '08:00 – 16:00', status: shiftOpen ? 'Sedang bertugas' : 'Terjadwal' }, { name: 'Sample Cashier', initials: 'SC', role: 'Cashier · Shift penutupan', time: '14:00 – 22:00', status: 'Berikutnya' }].map((m, i) => <div className="schedule-row" key={m.initials}><div className={`avatar schedule-avatar avatar-${i}`}>{m.initials}</div><div className="schedule-person"><b>{m.name}</b><small>{m.role}</small></div><div className="schedule-time"><Clock3 size={14} />{m.time}</div><span className={`schedule-status ${m.status === 'Sedang bertugas' ? 'now' : ''}`}><i />{m.status}</span></div>)}</div></> }

function Shifts({ t, shiftOpen, setShiftOpen, sales, log, demo, supabase, userId, shiftId, onShiftChange, notify }: any) {
  async function toggleShift() {
    if (demo) { setShiftOpen(!shiftOpen); log(shiftOpen ? 'Shift ended · Sample Admin' : 'Shift opened · Sample Admin'); return }
    if (shiftOpen) { const { error } = await supabase.rpc('close_shift', { shift: shiftId, cash_count: 0 }); if (error) { notify(error.message); return } if (shiftId) void supabase.functions.invoke('dispatch-push', { body: { event: 'shift', id: shiftId } }) }
    else { const { error } = await supabase.rpc('open_shift', { opening_cash: 0 }); if (error) { notify(error.message); return } }
    await onShiftChange(userId); notify(shiftOpen ? 'Shift selesai' : 'Shift dimulai')
  }
  return demo ? <ShiftsSample t={t} shiftOpen={shiftOpen} setShiftOpen={setShiftOpen} sales={sales} log={log} /> : <><div className="page-heading"><div><span className="eyebrow">TIM · KEHADIRAN</span><h1>{t('shifts')}<span>.</span></h1><p>Lihat staf yang bertugas dan perkembangan hari ini.</p></div><button className={`primary-btn ${shiftOpen ? 'end-shift-btn' : ''}`} onClick={toggleShift}>{shiftOpen ? <Check size={16} /> : <Plus size={16} />}{shiftOpen ? t('endShift') : t('beginShift')}</button></div><div className="shift-banner"><div className="shift-clock-icon"><Clock3 size={24} /></div><div className="shift-banner-copy"><span className="eyebrow">YOUR SHIFT SAAT INI</span><b>{shiftOpen ? 'Shift sedang berjalan' : t('closed')}</b><small>{shiftOpen ? `Opened ${new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jayapura', dateStyle: 'medium', timeStyle: 'short' }).format(new Date())}` : 'Mulai shift sebelum menerima pesanan.'}</small></div><span className={`shift-status ${shiftOpen ? 'shift-active' : ''}`}><i />{shiftOpen ? t('open') : 'Closed'}</span></div><div className="metric-grid shift-metrics"><Metric icon={<Clock3 size={18} />} label="PESANAN TERLIHAT" value={String(sales.length)} delta="" color="green" sub="Pesanan terbaru"/><Metric icon={<ShoppingBag size={18} />} label="SHIFT AKTIF" value={shiftOpen ? 'Active' : 'Closed'} delta="" color="green" sub={shiftOpen ? 'Siap untuk pembayaran' : 'Tidak ada shift aktif'}/></div></>
}

function Reports({ t, sales, expenses, products }: any) { return <><div className="page-heading"><div><span className="eyebrow">LAPORAN · KINERJA</span><h1>{t('reports')}<span>.</span></h1><p>Lihat menu terlaris dan perkembangan usahamu.</p></div><button className="date-button"><CalendarDays size={15} />This month<ChevronDown size={14} /></button></div><div className="sample-notice"><Sparkles size={15} /><span>Laporan menggabungkan ringkasan contoh dan transaksi demo sesi ini.</span></div><div className="metric-grid report-metrics"><Metric icon={<CircleDollarSign size={18} />} label="PENJUALAN KOTOR" value={money(sales.reduce((s: number, x: Sale) => s + x.total, 0) + 8450000)} delta="12.8%" color="green" sub="dibanding periode sebelumnya"/><Metric icon={<ShoppingBag size={18} />} label="PESANAN" value="864" delta="8.2%" color="green" sub="bulan ini"/><Metric icon={<Wallet size={18} />} label="PENGELUARAN" value={money(expenses.reduce((s: number, x: Expense) => s + x.amount, 0) + 4920000)} delta="4.1%" color="rose" sub="bulan ini"/><Metric icon={<ArrowUpRight size={18} />} label="RATA-RATA PESANAN" value={money(34600)} delta="3.4%" color="green" sub="rata-rata nilai pesanan"/></div><div className="panel report-chart"><div className="panel-header"><div><span className="eyebrow">KINERJA PENJUALAN</span><h2>Pendapatan dari waktu ke waktu<span>.</span></h2></div><button className="select-small">30 hari terakhir <ChevronDown size={13} /></button></div><div className="report-bars">{[44, 57, 38, 69, 51, 75, 58, 82, 63, 46, 72, 88, 63, 78, 53, 67, 91, 72, 61, 80, 50, 69, 84, 59, 73, 92, 64, 76, 83, 68].map((n, i) => <div key={i} className="report-bar-col"><i style={{ height: `${n}%` }} /><small>{i % 5 === 0 ? i + 1 : ''}</small></div>)}</div><div className="chart-legend"><span><i className="legend-dot" /> Pendapatan harian</span><span className="chart-sample-label">Tren contoh</span></div></div><div className="panel product-performance"><div className="panel-header"><div><span className="eyebrow">RINCIAN MENU</span><h2>Kinerja menu<span>.</span></h2></div><button className="select-small">This month <ChevronDown size={13} /></button></div><div className="performance-list">{products.slice(0, 5).map((p: Product, i: number) => <div className="performance-row" key={p.id}><span className="perf-rank">0{i + 1}</span><span className={`mini-product ${p.color}`}>{p.icon}</span><div className="perf-product"><b>{p.name}</b><small>{[186, 144, 102, 78, 65][i]} orders · {money(p.price)}</small></div><div className="perf-track"><i style={{ width: `${92 - i * 14}%` }} /></div><b className="perf-total">{money(p.price * [186, 144, 102, 78, 65][i])}</b></div>)}</div></div></> }

function Team({ t }: any) { const [show, setShow] = useState(false); return <><div className="page-heading"><div><span className="eyebrow">TIM · AKSES</span><h1>{t('team')}<span>.</span></h1><p>Atur akses masuk dan izin setiap anggota.</p></div><button className="primary-btn" onClick={() => setShow(true)}><Plus size={16} />Undang anggota tim</button></div><div className="sample-notice"><ShieldCheck size={15} /><span>Anggota tim di sini adalah contoh. Undang staf setelah Supabase terhubung.</span></div><div className="team-summary"><div className="panel team-summary-card"><Users size={18} /><span>ANGGOTA TIM</span><b>2</b><small>1 admin · 1 kasir</small></div><div className="panel team-summary-card"><ShieldCheck size={18} /><span>KEAMANAN AKSES</span><b>Terlindungi</b><small>Peran diatur melalui kebijakan database</small></div></div><div className="panel team-panel"><div className="panel-header"><div><span className="eyebrow">ANGGOTA TIM</span><h2>Anggota tim<span>.</span></h2></div><button className="select-small"><UserRound size={14} /> Semua peran <ChevronDown size={13} /></button></div><div className="team-row"><div className="avatar team-admin">SA</div><div className="team-person"><b>Sample Admin</b><small>admin@sample.selero · Bergabung hari ini</small></div><span className="role-pill role-admin">Admin</span><span className="team-last-active"><i />Aktif sekarang</span><button className="icon-button"><Settings2 size={16} /></button></div><div className="team-row"><div className="avatar team-cashier">SC</div><div className="team-person"><b>Sample Cashier</b><small>cashier@sample.selero · Bergabung hari ini</small></div><span className="role-pill role-cashier">Cashier</span><span className="team-last-active">Terakhir aktif 10.42</span><button className="icon-button"><Settings2 size={16} /></button></div></div>{show && <div className="modal-backdrop" onClick={() => setShow(false)}><div className="modal-card" onClick={e => e.stopPropagation()}><div className="modal-top"><div><span className="eyebrow">AKSES TIM</span><h2>Undang anggota tim</h2></div><button className="icon-button" onClick={() => setShow(false)}><X size={18} /></button></div><p className="invite-copy">Undangan tim tersedia setelah Supabase terhubung dan akun admin pertama disiapkan. Tidak ada kredensial contoh.</p><button className="primary-btn full-btn" onClick={() => setShow(false)}>Mengerti <Check size={15} /></button></div></div>}</> }

function ActivityPage({ t, logs }: any) { return <><div className="page-heading"><div><span className="eyebrow">KEAMANAN · RIWAYAT AKTIVITAS</span><h1>{t('activity')}<span>.</span></h1><p>Catatan tindakan di seluruh ruang kerja.</p></div><button className="date-button"><CalendarDays size={15} />Today<ChevronDown size={14} /></button></div><div className="sample-notice"><ShieldCheck size={15} /><span>Aktivitas demo hanya tersimpan selama sesi. Riwayat audit Supabase tersimpan di database.</span></div><div className="panel activity-panel"><div className="panel-header"><div><span className="eyebrow">2 DESEMBER 2026</span><h2>{t('recentLogs')}<span>.</span></h2></div><span className="activity-count">{logs.length} AKTIVITAS</span></div>{logs.length ? logs.map((line: string, i: number) => <div className="activity-row" key={`${line}-${i}`}><div className={`activity-icon activity-${i % 4}`}>{i % 3 === 0 ? <ShoppingBag size={15} /> : i % 3 === 1 ? <Boxes size={15} /> : <Clock3 size={15} />}</div><div className="activity-copy"><b>{line.split(' · ')[0]}</b><small>Admin Contoh · SELERO COFFEE</small></div><span className="activity-time">{line.split(' · ').at(-1)}</span></div>) : <p className="empty-logs">{t('noLogs')}</p>}</div></> }

