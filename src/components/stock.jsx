import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import { num, qty } from '../lib/format'

// Hiển thị tồn kho dễ nhìn – dùng chung cho trang bán hàng và quản trị
export const STOCK = {
  out: { label: 'Hết', icon: XCircle, bar: 'bg-rose-500', text: 'text-rose-700', pill: 'bg-rose-100 text-rose-700', order: 0 },
  low: { label: 'Sắp hết', icon: AlertTriangle, bar: 'bg-amber-400', text: 'text-amber-800', pill: 'bg-amber-100 text-amber-800', order: 1 },
  ok: { label: 'Đủ', icon: CheckCircle2, bar: 'bg-emerald-500', text: 'text-emerald-700', pill: 'bg-emerald-50 text-emerald-700', order: 2 },
}
export const stockStatus = (q, min) => (q <= 0 ? 'out' : q < Number(min) ? 'low' : 'ok')

// Tính dòng tồn kho cho 1 chi nhánh
export function stockRows(ings, inv, recipes) {
  return ings.map((i) => {
    const q = Number(inv.find((x) => x.ingredient_id === i.id)?.quantity ?? 0)
    const uses = recipes.filter((r) => r.ingredient_id === i.id).map((r) => Number(r.quantity))
    const perCup = uses.length ? uses.reduce((a, b) => a + b, 0) / uses.length : null
    const status = stockStatus(q, i.min_stock)
    const need = Math.max(Number(i.min_stock) * 2 - q, 0)
    return { ...i, q, cups: perCup ? Math.floor(Math.max(q, 0) / perCup) : null, status, suggestPacks: Math.max(1, Math.ceil(need / Number(i.pack_size))) }
  }).sort((a, b) => STOCK[a.status].order - STOCK[b.status].order || a.name.localeCompare(b.name))
}

export function StatusPill({ s }) {
  const t = STOCK[s]
  return <span className={`inline-flex items-center gap-1 text-xs font-semibold rounded-full px-2 py-0.5 ${t.pill}`}><t.icon size={12} />{t.label}</span>
}

// Thanh tồn kho: vạch đen = mức tối thiểu
export function StockBar({ q, min }) {
  const max = Math.max(Number(min) * 3, q, 1)
  const s = stockStatus(q, min)
  return (
    <div className="relative h-2.5 rounded-full bg-stone-100 overflow-hidden">
      <div className={`h-full rounded-full ${STOCK[s].bar}`} style={{ width: `${Math.max(q > 0 ? 3 : 0, (q / max) * 100)}%` }} />
      {Number(min) > 0 && <div className="absolute inset-y-0 w-0.5 bg-bean-900/60" style={{ left: `${(Number(min) / max) * 100}%` }} title="Mức tối thiểu" />}
    </div>
  )
}

// 1 dòng nguyên liệu: tên + trạng thái + thanh + "còn bao nhiêu, đủ bao nhiêu ly"
export function StockLine({ r, right }) {
  return (
    <div className="py-3 flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="font-semibold text-bean-900 truncate">{r.name}</span>
          <StatusPill s={r.status} />
        </div>
        <StockBar q={r.q} min={r.min_stock} />
        <div className="text-xs text-stone-500 mt-1">
          Còn <b className={STOCK[r.status].text}>{num(Math.max(r.q, 0) / r.pack_size, 1)} {r.pack_name}</b> ({qty(r.q, r.unit)})
          {r.cups !== null && <> · đủ ~{num(r.cups)} ly</>}
        </div>
      </div>
      {right}
    </div>
  )
}
