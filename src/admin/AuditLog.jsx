import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, Lock, Minus, Pencil, Plus, Search } from 'lucide-react'
import { must, supabase } from '../lib/supabase'
import { addDays, startOfDay, vnd } from '../lib/format'
import { Button, Card, Chips, Empty, Spinner, useAction } from '../components/ui'

const PAGE = 100

// Nhóm thao tác => các bảng trong database
const GROUPS = {
  all: { label: 'Tất cả' },
  bill: { label: 'Bill', tables: ['orders'] },
  menu: { label: 'Menu & nguyên liệu', tables: ['menu_items', 'recipes', 'categories', 'branch_menu', 'ingredients', 'ingredient_costs'] },
  stock: { label: 'Kho & đặt hàng', tables: ['stock_counts', 'stock_movements', 'supply_requests', 'shipments'] },
  money: { label: 'Thu chi & chốt ca', tables: ['cash_transactions', 'shift_closings'] },
  account: { label: 'Chi nhánh, tài khoản, cài đặt', tables: ['branches', 'profiles', 'profile_branches', 'app_settings', 'alerts'] },
}
const RANGES = { today: 'Hôm nay', d7: '7 ngày', d30: '30 ngày', all: 'Tất cả' }

// Tên cột => tiếng Việt (cột kỹ thuật không hiển thị)
const FIELD = {
  name: 'Tên', full_name: 'Tên', email: 'Email', role: 'Quyền', price: 'Giá', category_id: 'Nhóm món', description: 'Mô tả',
  is_new: 'Món mới', active: 'Đang dùng', available: 'Đang bán', unit: 'Đơn vị', pack_name: 'Quy cách', pack_size: 'Số đơn vị / quy cách',
  min_stock: 'Tồn tối thiểu', cost_per_unit: 'Giá vốn / đơn vị', quantity: 'Định lượng', branch_id: 'Chi nhánh', street: 'Đường',
  address: 'Địa chỉ', opened_on: 'Ngày mở', status: 'Trạng thái', payment_method: 'Thanh toán', paid_at: 'Giờ thanh toán', bill_no: 'Số bill',
  cancel_status: 'Hủy bill', cancel_reason: 'Lý do hủy', cancel_admin_note: 'Ghi chú admin', kind: 'Loại', category: 'Hạng mục',
  amount: 'Số tiền', occurred_on: 'Ngày', note: 'Ghi chú', admin_note: 'Ghi chú admin', receive_note: 'Ghi chú nhận hàng',
  resolution_note: 'Ghi chú xử lý', title: 'Cảnh báo', system_qty: 'Tồn hệ thống', counted_qty: 'Đếm thực tế', diff: 'Chênh lệch',
  change: 'Thay đổi', type: 'Loại', actual_cash: 'Tiền mặt thực tế', system_cash: 'Tiền mặt hệ thống', system_transfer: 'Chuyển khoản',
  order_count: 'Số bill', variance_threshold: 'Hao hụt cho phép', overdue_hours: 'Cảnh báo chưa nhận hàng sau (giờ)',
  cash_tolerance: 'Lệch tiền cho phép', health_weights: 'Trọng số điểm sức khỏe', sort: 'Thứ tự',
}
const MONEY = new Set(['price', 'amount', 'actual_cash', 'system_cash', 'system_transfer', 'cash_tolerance', 'cost_per_unit'])
const WORDS = {
  cash: 'Tiền mặt', transfer: 'Chuyển khoản', paid: 'Đã thanh toán', open: 'Chưa thanh toán', cancelled: 'Đã hủy',
  requested: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối', admin: 'Admin', staff: 'Nhân viên', pos: 'Máy bán hàng',
  expense: 'Chi', income: 'Thu', investment: 'Vốn đầu tư', resolved: 'Đã xử lý', in_progress: 'Đang xử lý', new: 'Mới',
  pending: 'Chờ xử lý', shipped: 'Đã giao', received: 'Đã nhận', received_discrepancy: 'Nhận có chênh lệch', waste: 'Hao hụt', adjust: 'Điều chỉnh',
}
const ACTION = {
  insert: { icon: Plus, tone: 'bg-emerald-100 text-emerald-700' },
  update: { icon: Pencil, tone: 'bg-sky-100 text-sky-700' },
  delete: { icon: Minus, tone: 'bg-rose-100 text-rose-700' },
}

const timeOf = (s) => new Date(s).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dayOf = (s) => new Date(s).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })

export default function AuditLog({ branches }) {
  const [rows, setRows] = useState(null)
  const [more, setMore] = useState(false)
  const [group, setGroup] = useState('all')
  const [range, setRange] = useState('d7')
  const [actor, setActor] = useState('all')
  const [branch, setBranch] = useState('all')
  const [q, setQ] = useState('')
  const [people, setPeople] = useState([])
  const [run, busy] = useAction()
  const bName = useMemo(() => Object.fromEntries(branches.map((b) => [b.id, b.name])), [branches])

  useEffect(() => {
    supabase.from('profiles').select('id,full_name,email,role').in('role', ['admin', 'staff']).order('full_name')
      .then(({ data }) => setPeople(data ?? []))
  }, [])

  const query = useCallback((beforeId) => {
    let s = supabase.from('audit_log').select('*')
    if (range !== 'all') s = s.gte('at', (range === 'today' ? startOfDay() : addDays(startOfDay(), range === 'd7' ? -6 : -29)).toISOString())
    if (group !== 'all') s = s.in('table_name', GROUPS[group].tables)
    if (actor === 'pos' || actor === 'system') s = s.eq('actor_role', actor)
    else if (actor !== 'all') s = s.eq('actor_id', actor)
    if (branch !== 'all') s = s.eq('branch_id', branch)
    if (beforeId) s = s.lt('id', beforeId)
    return must(s.order('id', { ascending: false }).limit(PAGE))
  }, [range, group, actor, branch])

  useEffect(() => {
    setRows(null)
    run(async () => { const r = await query(); setRows(r); setMore(r.length === PAGE) })
  }, [query, run])

  const loadMore = () => run(async () => {
    const r = await query(rows[rows.length - 1].id)
    setRows((x) => [...x, ...r]); setMore(r.length === PAGE)
  })

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase()
    return (rows ?? []).filter((r) => !k || `${r.summary} ${r.actor_name} ${r.branch_name ?? ''}`.toLowerCase().includes(k))
  }, [rows, q])
  const days = useMemo(() => {
    const m = new Map()
    for (const r of shown) { const k = dayOf(r.at); if (!m.has(k)) m.set(k, []); m.get(k).push(r) }
    return [...m]
  }, [shown])

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 bg-bean-900 text-bean-50 rounded-2xl px-4 py-3 text-sm">
        <Lock size={18} className="shrink-0 mt-0.5 text-crema" />
        <div>Database <b>tự ghi</b> mọi thêm / sửa / xóa: ai làm, lúc nào (giờ máy chủ), đổi từ gì sang gì.
          <b> Không ai – kể cả admin – sửa hay xóa được</b> lịch sử này.</div>
      </div>

      <Card bodyClass="space-y-3">
        <div className="flex flex-wrap gap-2 items-center">
          <Chips options={Object.entries(RANGES).map(([value, label]) => ({ value, label }))} value={range} onChange={setRange} />
          <label className="relative ml-auto w-full sm:w-64">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-bean-300" />
            <input className="w-full pl-9" placeholder="Tìm trong kết quả..." value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        <Chips options={Object.entries(GROUPS).map(([value, g]) => ({ value, label: g.label }))} value={group} onChange={setGroup} />
        <div className="grid sm:grid-cols-2 gap-2">
          <select value={actor} onChange={(e) => setActor(e.target.value)}>
            <option value="all">Mọi người thao tác</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}{p.role === 'admin' ? ' (admin)' : ''}</option>)}
            <option value="pos">Máy bán hàng (nhân viên)</option>
            <option value="system">Hệ thống tự động</option>
          </select>
          <select value={branch} onChange={(e) => setBranch(e.target.value)}>
            <option value="all">Mọi chi nhánh</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
      </Card>

      {!rows ? <Spinner /> : !shown.length ? <Card><Empty>Không có thao tác nào trong khoảng này</Empty></Card> : (
        <div className="space-y-4">
          {days.map(([day, list]) => (
            <Card key={day} title={<span className="capitalize">{day}</span>} actions={<span className="text-xs text-stone-500">{list.length} thao tác</span>} bodyClass="!pt-1 !px-2 sm:!px-3">
              <ul className="divide-y divide-bean-50">{list.map((r) => <Row key={r.id} r={r} bName={bName} />)}</ul>
            </Card>
          ))}
          {more && <div className="text-center"><Button variant="secondary" disabled={busy} onClick={loadMore}>Xem thêm thao tác cũ hơn</Button></div>}
        </div>
      )}
    </div>
  )
}

function Row({ r, bName }) {
  const [open, setOpen] = useState(false)
  const a = ACTION[r.action] ?? ACTION.update
  const fields = details(r, bName)
  return (
    <li>
      <button onClick={() => fields.length && setOpen((x) => !x)} className={`w-full text-left flex items-start gap-3 px-2 py-2.5 rounded-xl ${fields.length ? 'hover:bg-bean-50' : 'cursor-default'}`}>
        <span className="text-xs font-mono text-stone-500 w-16 shrink-0 pt-1">{timeOf(r.at)}</span>
        <span className={`w-6 h-6 rounded-full grid place-items-center shrink-0 ${a.tone}`}><a.icon size={13} /></span>
        <div className="mr-auto min-w-0">
          <div className="text-sm text-bean-900 break-words">{r.summary}</div>
          <div className="text-xs text-stone-500 mt-0.5">
            <b className={r.actor_role === 'admin' ? 'text-crema' : 'text-stone-600'}>{r.actor_name}</b>
            {r.branch_name && <> · {r.branch_name}</>}
          </div>
        </div>
        {fields.length > 0 && <ChevronDown size={16} className={`shrink-0 mt-1 text-stone-400 transition ${open ? 'rotate-180' : ''}`} />}
      </button>
      {open && (
        <div className="ml-[5.5rem] mr-2 mb-3 rounded-xl bg-stone-50 border border-stone-200 p-3 text-xs space-y-1.5">
          {fields.map(([label, from, to]) => (
            <div key={label} className="flex flex-wrap gap-x-2">
              <span className="text-stone-500 min-w-28">{label}:</span>
              {r.action === 'update'
                ? <span><span className="line-through text-rose-600/80">{from}</span> → <b className="text-emerald-700">{to}</b></span>
                : <b className={r.action === 'delete' ? 'text-rose-700' : 'text-stone-800'}>{to}</b>}
            </div>
          ))}
        </div>
      )}
    </li>
  )
}

// Danh sách [nhãn, giá trị cũ, giá trị mới] để hiển thị
function details(r, bName) {
  const c = r.changes ?? {}
  const show = (k, v) => {
    if (v === null || v === undefined || v === '') return '(trống)'
    if (typeof v === 'boolean') return v ? 'Có' : 'Không'
    if (k === 'branch_id') return bName[v] ?? 'chi nhánh đã xóa'
    if (MONEY.has(k)) return vnd(v)
    if (k.endsWith('_at')) return new Date(v).toLocaleString('vi-VN')
    if (typeof v === 'object') return Object.entries(v).map(([a, b]) => `${a}: ${b}`).join(', ')
    if (typeof v === 'string' && WORDS[v]) return WORDS[v]
    return typeof v === 'number' ? v.toLocaleString('vi-VN') : String(v)
  }
  return Object.entries(c)
    .filter(([k]) => FIELD[k] && !(k === 'branch_id' && r.table_name === 'branches'))
    .map(([k, v]) => (r.action === 'update' ? [FIELD[k], show(k, v[0]), show(k, v[1])] : [FIELD[k], null, show(k, v)]))
}
