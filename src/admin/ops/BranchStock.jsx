import { useCallback, useEffect, useMemo, useState } from 'react'
import { Columns3, Truck } from 'lucide-react'
import { must, supabase } from '../../lib/supabase'
import { num, qty } from '../../lib/format'
import { Button, Spinner, useAction } from '../../components/ui'
import { STOCK, StockLine, stockRows, stockStatus } from '../../components/stock'
import { ShipModal } from './Supply'

// Kho chi nhánh: chọn 1 chi nhánh => thấy ngay mục nào hết / sắp hết, giao hàng bằng 1 nút.
// "So sánh" => bảng tồn kho tất cả chi nhánh cạnh nhau.
export default function BranchStock({ branches, alertTick, refreshAlerts }) {
  const [data, setData] = useState(null)
  const [sel, setSel] = useState(branches[0]?.id)
  const [ship, setShip] = useState(null)
  const [run] = useAction()

  const load = useCallback(async () => {
    const [ings, inv, recipes, ships] = await Promise.all([
      must(supabase.from('ingredients').select('*').eq('active', true).order('name')),
      must(supabase.from('inventory').select('*')),
      must(supabase.from('recipes').select('ingredient_id,quantity')),
      must(supabase.from('shipments').select('id,branch_id').eq('status', 'shipped')),
    ])
    setData({ ings, inv, recipes, ships })
  }, [])
  useEffect(() => { run(load) }, [load, run, alertTick])

  const byBranch = useMemo(() => data && Object.fromEntries(branches.map((b) => [b.id, stockRows(data.ings, data.inv.filter((x) => x.branch_id === b.id), data.recipes)])), [data, branches])
  if (!data) return <Spinner />

  const rows = byBranch[sel]
  const branch = branches.find((b) => b.id === sel)
  const count = (rs, s) => rs.filter((r) => r.status === s).length
  const need = rows?.filter((r) => r.status !== 'ok') ?? []
  const shipping = data.ships.filter((s) => s.branch_id === sel).length

  return (
    <div className="space-y-4">
      {/* Chọn chi nhánh */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {branches.map((b) => {
          const bad = count(byBranch[b.id], 'out') + count(byBranch[b.id], 'low')
          return (
            <button key={b.id} onClick={() => setSel(b.id)}
              className={`shrink-0 rounded-2xl px-4 py-2.5 border text-left transition ${sel === b.id ? 'bg-bean-900 text-white border-bean-900 shadow-lift' : 'bg-white border-bean-100 text-bean-900'}`}>
              <div className="font-semibold flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: b.color }} />{b.name}</div>
              <div className={`text-xs ${sel === b.id ? 'text-bean-200' : bad ? 'text-rose-600 font-semibold' : 'text-emerald-700'}`}>{bad ? `${bad} mục cần giao` : 'Đủ hàng'}</div>
            </button>
          )
        })}
        <button onClick={() => setSel('compare')}
          className={`shrink-0 rounded-2xl px-4 py-2.5 border flex items-center gap-2 font-semibold ${sel === 'compare' ? 'bg-bean-900 text-white border-bean-900' : 'bg-white border-bean-100 text-bean-700'}`}>
          <Columns3 size={18} /> So sánh
        </button>
      </div>

      {sel === 'compare' ? <Compare branches={branches} data={data} /> : rows && (
        <div className="grid lg:grid-cols-[1fr_280px] gap-4 items-start">
          <div className="bg-white rounded-2xl border border-bean-100 shadow-soft px-4 divide-y divide-bean-100">
            {rows.map((r) => <StockLine key={r.id} r={r} />)}
          </div>
          <div className="space-y-3 lg:sticky lg:top-6">
            <div className="grid grid-cols-3 lg:grid-cols-1 gap-2">
              {['out', 'low', 'ok'].map((s) => {
                const t = STOCK[s]
                return (
                  <div key={s} className={`rounded-2xl p-3 flex items-center gap-2 ${t.pill}`}>
                    <t.icon size={20} /><span className="text-sm font-semibold mr-auto">{t.label}</span><b className="text-xl">{count(rows, s)}</b>
                  </div>
                )
              })}
            </div>
            <Button className="w-full" size="lg" icon={Truck}
              onClick={() => setShip({ branch_id: sel, items: need.map((r) => ({ ingredient_id: r.id, packs: r.suggestPacks })) })}>
              {need.length ? `Giao ${need.length} mục cần thiết` : 'Tạo phiếu giao'}
            </Button>
            {shipping > 0 && <p className="text-sm text-sky-700 text-center">{shipping} phiếu đang giao tới {branch.name}, chờ chi nhánh nhận.</p>}
            <p className="text-xs text-stone-400">Vạch đen trên thanh = mức tối thiểu. Đổi mức tối thiểu ở <b>Menu & Nguyên liệu</b>.</p>
          </div>
        </div>
      )}

      <ShipModal draft={ship} onClose={() => setShip(null)} ings={data.ings} inv={data.inv} branches={branches}
        onDone={async () => { setShip(null); await load(); refreshAlerts() }} />
    </div>
  )
}

function Compare({ branches, data }) {
  return (
    <div className="bg-white rounded-2xl border border-bean-100 shadow-soft overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-stone-500 text-xs">
            <th className="py-3 px-4">Nguyên liệu</th>
            {branches.map((b) => <th key={b.id} className="px-3 text-right whitespace-nowrap"><span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: b.color }} />{b.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.ings.map((i) => (
            <tr key={i.id} className="border-t border-bean-100">
              <td className="py-2.5 px-4 font-medium">{i.name}<div className="text-xs text-stone-400">tối thiểu {qty(i.min_stock, i.unit)}</div></td>
              {branches.map((b) => {
                const q = Number(data.inv.find((x) => x.branch_id === b.id && x.ingredient_id === i.id)?.quantity ?? 0)
                const s = stockStatus(q, i.min_stock)
                return (
                  <td key={b.id} className="px-3 text-right">
                    <span className={`inline-block rounded-lg px-2 py-0.5 num font-semibold ${s === 'ok' ? 'text-stone-700' : STOCK[s].pill}`}>{num(Math.max(q, 0) / i.pack_size, 1)} {i.pack_name}</span>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
