import { ICON } from '../lib/app'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, Coffee, History, LayoutDashboard, Lock, LogOut, Package, Settings, Wallet } from 'lucide-react'
import { supabase, isLocal } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { BRANCH_COLORS } from '../lib/format'
import { Login } from '../components/Login'
import { Button, Spinner, useToast } from '../components/ui'
import FinancePage from './FinancePage'
import OpsPage from './OpsPage'
import AuditLog from './AuditLog'

// 7 mục chính, mục nào nhiều nội dung thì chia tab con (#trang/tab)
const NAV = [
  { key: 'home', label: 'Tổng quan', short: 'Tổng quan', icon: LayoutDashboard },
  { key: 'todo', label: 'Cần xử lý', short: 'Xử lý', icon: Bell, count: 'todo' },
  { key: 'stock', label: 'Kho chi nhánh', short: 'Kho', icon: Package },
  { key: 'finance', label: 'Tài chính', short: 'Tài chính', icon: Wallet },
  { key: 'menu', label: 'Menu & Nguyên liệu', short: 'Menu', icon: Coffee },
  { key: 'settings', label: 'Chi nhánh & Tài khoản', short: 'Cài đặt', icon: Settings },
  { key: 'history', label: 'Lịch sử thao tác', short: 'Lịch sử', icon: History },
]
// tên cũ => vị trí mới (để các nút "Mở ..." cũ vẫn chạy)
const ALIAS = { overview: 'home', ops: 'home', alerts: 'todo/alerts', bills: 'todo/bills', supply: 'todo/supply', ingredients: 'stock', wastage: 'stock/wastage', branches: 'settings' }
const readHash = () => {
  const h = location.hash.slice(1)
  const [page, sub] = (ALIAS[h] ?? h).split('/')
  return NAV.some((n) => n.key === page) ? { page, sub: sub ?? null } : { page: 'home', sub: null }
}

export default function AdminApp() {
  const { session, profile, loading, signOut } = useAuth()
  const [{ page, sub }, setRoute] = useState(readHash)
  const [branches, setBranches] = useState(null)
  const [counts, setCounts] = useState({ alerts: 0, bills: 0, requests: 0 })
  const [alertTick, setAlertTick] = useState(0)
  const lastAlerts = useRef(null)
  const toast = useToast()
  const isAdmin = profile?.role === 'admin'

  useEffect(() => {
    const h = () => setRoute(readHash())
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  const go = (k) => { location.hash = ALIAS[k] ?? k; window.scrollTo({ top: 0 }) }

  const loadBranches = useCallback(async () => {
    const { data } = await supabase.from('branches').select('*').order('opened_on', { nullsFirst: false }).order('name')
    // màu cố định theo chi nhánh (theo thứ tự mở), không đổi khi lọc
    setBranches((data ?? []).map((b, i) => ({ ...b, color: BRANCH_COLORS[i % BRANCH_COLORS.length] })))
  }, [])

  const loadCounts = useCallback(async () => {
    const [a, b, r] = await Promise.all([
      supabase.from('alerts').select('id', { count: 'exact', head: true }).eq('status', 'new'),
      supabase.from('orders').select('id', { count: 'exact', head: true }).eq('cancel_status', 'requested'),
      supabase.from('supply_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    ])
    const next = { alerts: a.count ?? 0, bills: b.count ?? 0, requests: r.count ?? 0 }
    next.todo = next.alerts + next.bills + next.requests
    // Dự phòng khi không có realtime: số cảnh báo tăng => báo + làm mới dữ liệu
    if (lastAlerts.current !== null && next.alerts > lastAlerts.current) { toast('Có cảnh báo mới'); setAlertTick((x) => x + 1) }
    lastAlerts.current = next.alerts
    setCounts(next)
  }, [toast])

  useEffect(() => {
    if (!isAdmin) return
    loadBranches()
    supabase.rpc('check_overdue_shipments').then(loadCounts)
    const poll = setInterval(loadCounts, isLocal ? 15000 : 60000)
    const overdue = setInterval(() => supabase.rpc('check_overdue_shipments'), 10 * 60 * 1000)
    // Realtime (Supabase): có cảnh báo / phiếu order mới là hiện ngay
    const ch = supabase.channel('admin-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'alerts' }, () => { loadCounts(); setAlertTick((x) => x + 1) })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shipments' }, () => setAlertTick((x) => x + 1))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_requests' }, () => { loadCounts(); setAlertTick((x) => x + 1) })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, () => loadCounts())
      .subscribe()
    // Mở song song với trang bán hàng: tự làm mới số liệu (database test không có realtime) + khi quay lại cửa sổ này
    const bump = () => { loadCounts(); setAlertTick((x) => x + 1) }
    const live = setInterval(() => { if (!document.hidden) bump() }, isLocal ? 10000 : 30000)
    const onFocus = () => bump()
    window.addEventListener('focus', onFocus)
    return () => { clearInterval(poll); clearInterval(overdue); clearInterval(live); window.removeEventListener('focus', onFocus); supabase.removeChannel(ch) }
  }, [isAdmin, loadBranches, loadCounts])

  if (loading) return <Spinner />
  // Phiên "máy bán hàng" (không mật khẩu) không được vào quản trị => bắt đăng nhập admin
  if (!session || profile?.role === 'pos') return <Login title="CafeQT – Quản trị" subtitle="Chỉ dành cho tài khoản admin" />
  if (!isAdmin)
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-lift p-6 text-center max-w-sm">
          <Lock size={36} className="mx-auto text-bean-300 mb-2" />
          <p className="mb-4">Tài khoản <b>{session.user.email}</b> không có quyền quản trị.</p>
          <Button onClick={signOut}>Đăng xuất</Button>
        </div>
      </div>
    )
  if (!branches) return <Spinner />

  const ctx = {
    branches, reloadBranches: loadBranches, alertTick,
    refreshAlerts: () => { loadCounts(); setAlertTick((x) => x + 1) },
    page, sub, setTab: go, counts,
    setSub: (x) => { location.hash = page + '/' + x },
  }
  const current = NAV.find((i) => i.key === page)

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Thanh bên (máy tính) */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 bg-bean-900 text-bean-100 flex-col">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-white/10">
          <img src={ICON} className="w-9 h-9 rounded-xl" alt="" />
          <div>
            <div className="font-extrabold text-white leading-tight">CafeQT</div>
            <div className="text-[11px] text-bean-300">Quản trị chuỗi</div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV.map((it) => <NavItem key={it.key} it={it} active={page === it.key} count={counts[it.count]} onClick={() => go(it.key)} />)}
        </nav>
        <div className="p-3 border-t border-white/10">
          {isLocal && <div className="mb-2 text-[11px] bg-amber-400/15 text-amber-200 rounded-lg px-2.5 py-1.5">Đang dùng database test trên máy</div>}
          <div className="flex items-center gap-2 px-2">
            <div className="w-8 h-8 rounded-full bg-crema text-white grid place-items-center font-bold text-sm">{(profile.full_name || profile.email)[0].toUpperCase()}</div>
            <div className="mr-auto min-w-0 text-sm truncate">{profile.full_name || profile.email}</div>
            <button onClick={signOut} className="p-2 rounded-lg hover:bg-white/10" title="Đăng xuất" aria-label="Đăng xuất"><LogOut size={18} /></button>
          </div>
        </div>
      </aside>

      {/* Thanh trên (điện thoại / máy tính bảng) */}
      <header className="lg:hidden sticky top-0 z-30 bg-bean-900 text-white">
        <div className="h-14 px-3 flex items-center gap-2">
          <img src={ICON} className="w-8 h-8 rounded-lg" alt="" />
          <b className="mr-auto">{current?.label ?? 'CafeQT Admin'}</b>
          <button onClick={signOut} className="p-2 rounded-xl hover:bg-white/10" aria-label="Đăng xuất"><LogOut size={20} /></button>
        </div>
      </header>

      {/* Thanh dưới (điện thoại): bấm bằng ngón cái */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-bean-100 grid grid-cols-7 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,.05)]">
        {NAV.map((it) => (
          <button key={it.key} onClick={() => go(it.key)}
            className={`relative py-2 flex flex-col items-center gap-0.5 text-[10px] sm:text-[11px] font-semibold whitespace-nowrap ${page === it.key ? 'text-bean-900' : 'text-stone-400'}`}>
            <span className={`px-2.5 py-1 rounded-full ${page === it.key ? 'bg-bean-100' : ''}`}><it.icon size={20} /></span>
            {it.short}
            {counts[it.count] > 0 && <span className="absolute top-1 right-[18%] bg-rose-500 text-white rounded-full px-1.5 text-[10px] leading-4">{counts[it.count]}</span>}
          </button>
        ))}
      </nav>

      <main className="p-3 pb-24 lg:pb-6 sm:p-6 sm:pb-24 max-w-[1500px] mx-auto">
        <h1 className="hidden lg:flex items-center gap-2 text-2xl font-extrabold text-bean-900 mb-5">
          {current && <current.icon className="text-crema" />}{current?.label}
        </h1>
        {page === 'finance' ? <FinancePage {...ctx} /> : page === 'history' ? <AuditLog {...ctx} /> : <OpsPage {...ctx} />}
      </main>
    </div>
  )
}

function NavItem({ it, active, count, onClick }) {
  const Icon = it.icon
  return (
    <button onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition ${active ? 'bg-white text-bean-900 shadow-sm' : 'hover:bg-white/10 text-bean-100'}`}>
      <Icon size={18} className={active ? 'text-crema' : 'text-bean-300'} />
      <span className="mr-auto text-left">{it.label}</span>
      {count > 0 && <span className="bg-rose-500 text-white rounded-full px-1.5 text-[11px] leading-5 min-w-5 text-center">{count}</span>}
    </button>
  )
}
