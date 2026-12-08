import { useEffect, useMemo, useState } from 'react'
import { Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, YAxis } from 'recharts'
import { AlertTriangle, ArrowRight, Calculator, Info } from 'lucide-react'
import { must, rpc, supabase } from '../../lib/supabase'
import { addDays, d, money, num, qty, startOfDay, vnd } from '../../lib/format'
import { Badge, Card, Empty, Segmented, Spinner, Stat, useAction } from '../../components/ui'
import { axisProps, grid, legendStyle, xAxis } from '../../components/charts'

const fmtPct = (v) => v * 100 > 999 ? '>999%' : `${(v * 100).toLocaleString('vi-VN', { maximumFractionDigits: v * 100 >= 10 ? 0 : 1 })}%`

// Hao hụt quy ra tiền & số ly:
//   Vốn nguyên liệu đã dùng  ->  lẽ ra bán được bao nhiêu ly / bao nhiêu tiền  ->  thực tế bán được  ->  hụt bao nhiêu
// "Lẽ ra" tính theo định lượng trung bình / ly THEO ĐÚNG TỈ LỆ MÓN ĐÃ BÁN của chi nhánh, nên sát thực tế nhất.
export default function Wastage({ branches }) {
  const [days, setDays] = useState(30)
  const [bf, setBf] = useState('all')
  const [data, setData] = useState(null)
  const [run] = useAction()

  useEffect(() => {
    setData(null)
    const to = addDays(startOfDay(), 1), from = addDays(to, -days)
    run(async () => {
      const [loss, yieldRows, trend, ings, settings, countMoves, countRows] = await Promise.all([
        rpc('report_wastage', { p_from: from.toISOString(), p_to: to.toISOString() }),
        rpc('report_yield', { p_from: from.toISOString(), p_to: to.toISOString() }),
        rpc('report_wastage_trend', { p_from: addDays(to, -84).toISOString(), p_to: to.toISOString(), p_bucket: 'week' }),
        must(supabase.from('ingredients').select('*')),
        must(supabase.from('app_settings').select('variance_threshold').single()),
        must(supabase.from('stock_movements').select('branch_id,ingredient_id').eq('type', 'count').gte('created_at', from.toISOString())),
        // Bấm "Khớp" (không lệch) không sinh movement, nhưng vẫn là đã kiểm kê
        must(supabase.from('stock_counts').select('branch_id,ingredient_id').gte('created_at', from.toISOString())),
      ])
      const counts = [...countMoves, ...countRows]
      setData({ loss, yieldRows, trend, ings, counts, thr: Number(settings.variance_threshold) })
    })
  }, [days, run])

  const rows = useMemo(() => data && buildRows(data, (id) => bf === 'all' || id === bf), [data, bf])
  if (!data) return <Spinner />

  const used = rows.reduce((s, r) => s + r.usedValue, 0)
  const lost = rows.reduce((s, r) => s + r.lossValue, 0)
  const top = [...rows].filter((r) => r.main).sort((a, b) => b.lostRevenue - a.lostRevenue)[0]
  const counted = rows.filter((r) => r.counted).length

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap items-center">
        <Segmented value={days} onChange={setDays} options={[{ value: 7, label: '7 ngày' }, { value: 30, label: '30 ngày' }, { value: 90, label: '90 ngày' }]} />
        <select value={bf} onChange={(e) => setBf(e.target.value)}>
          <option value="all">Mọi chi nhánh</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 [&>*]:min-w-0">
        <Stat label="Vốn nguyên liệu đã dùng" value={money(used)} sub={`${days} ngày qua`} />
        <Stat label="Tiền nguyên liệu bị hụt" value={money(lost)} tone={lost > 0 ? 'bad' : 'good'} sub={used ? `${fmtPct(lost / used)} số vốn đã dùng` : ''} />
        <Stat label="Doanh thu lẽ ra có thêm" value={top ? money(top.lostRevenue) : '–'} tone={top?.lostRevenue > 0 ? 'bad' : undefined}
          sub={top ? `do hụt ${top.name.toLowerCase()} – khoảng ${num(top.lostCups)} ly` : ''} />
        <Stat label="Độ tin cậy số liệu" value={`${counted}/${rows.length}`} tone={counted < rows.length ? undefined : 'good'}
          sub="nguyên liệu đã kiểm kê trong kỳ" />
      </div>

      <div className="grid xl:grid-cols-[1fr_360px] gap-4 items-start">
        <Card title="Bỏ vốn ra bao nhiêu – lẽ ra bán được bao nhiêu – thực tế bán được bao nhiêu">
          {!rows.length ? <Empty>Chưa có dữ liệu bán hàng trong kỳ</Empty> : (
            <div className="divide-y divide-bean-100 -my-2">
              {rows.map((r, i) => (
                <div key={r.id}>
                  {!r.main && rows[i - 1]?.main !== false && <div className="pt-4 pb-1 text-xs font-semibold text-stone-400 uppercase tracking-wide">Nguyên liệu phụ – rẻ, hụt không làm mất ly bán</div>}
                  <YieldRow r={r} thr={data.thr} />
                </div>
              ))}
            </div>
          )}
        </Card>
        <div className="space-y-4 xl:sticky xl:top-6 order-first xl:order-none">
          <Forecast rows={rows} />
          <HowItWorks />
        </div>
      </div>

      {bf === 'all' && <ByBranch data={data} branches={branches} thr={data.thr} />}
      <Trend data={data} branches={branches.filter((b) => bf === 'all' || b.id === bf)} />
    </div>
  )
}

// Gộp số liệu theo nguyên liệu (cộng các chi nhánh được chọn)
function buildRows(data, inBranch) {
  const ing = Object.fromEntries(data.ings.map((i) => [i.id, i]))
  const acc = {}
  const get = (id) => (acc[id] ??= { theo: 0, loss: 0, waste: 0, cpu: 0, cups: 0, revenue: 0, recipeQty: 0, counted: false })
  for (const r of data.loss) {
    if (!inBranch(r.branch_id)) continue
    const a = get(r.ingredient_id)
    a.theo += Number(r.theoretical); a.loss += Number(r.loss); a.waste += Number(r.waste); a.cpu = Number(r.cost_per_unit)
  }
  for (const r of data.yieldRows) {
    if (!inBranch(r.branch_id)) continue
    const a = get(r.ingredient_id)
    a.cups += Number(r.cups); a.revenue += Number(r.revenue); a.recipeQty += Number(r.recipe_qty)
  }
  for (const c of data.counts) if (inBranch(c.branch_id) && acc[c.ingredient_id]) acc[c.ingredient_id].counted = true

  return Object.entries(acc).filter(([id, a]) => a.cups > 0 && ing[id]).map(([id, a]) => {
    const perCup = a.recipeQty / a.cups            // định lượng TB / ly theo tỉ lệ món đã bán
    const price = a.revenue / a.cups               // giá bán TB / ly
    const loss = Math.max(a.loss, 0)
    const usedQty = a.recipeQty + loss
    const expCups = usedQty / perCup
    const lostCups = loss / perCup
    return {
      ...ing[id], ...a, perCup, price, usedQty, loss,
      usedValue: usedQty * a.cpu, lossValue: loss * a.cpu,
      expCups, lostCups, expRevenue: expCups * price, lostRevenue: lostCups * price,
      rate: a.recipeQty ? loss / a.recipeQty : 0, reach: expCups ? a.cups / expCups : 1,
      // nguyên liệu chính: chiếm >= 5% giá bán 1 ly (cà phê, sữa...). Đá, ống hút... hụt không làm mất ly bán
      main: price > 0 && (perCup * a.cpu) / price >= 0.05,
    }
  }).sort((x, y) => y.main - x.main || y.lossValue - x.lossValue)
}

function YieldRow({ r, thr }) {
  const tone = r.rate > thr * 2 ? ['red', '■ Hụt nhiều'] : r.rate > thr ? ['amber', '▲ Vượt định mức'] : ['green', '● Ổn']
  const bar = r.rate > thr * 2 ? 'bg-rose-500' : r.rate > thr ? 'bg-amber-400' : 'bg-emerald-500'
  return (
    <div className="py-4">
      <div className="flex items-center gap-2 mb-2">
        <span className="font-semibold text-bean-900">{r.name}</span>
        <Badge tone={tone[0]}>{tone[1]}</Badge>
        <span className="ml-auto text-xs text-stone-500">hụt {fmtPct(r.rate)}</span>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1.5 text-center">
        <Box label="Vốn đã dùng" main={money(r.usedValue)} sub={qty(r.usedQty, r.unit)} />
        <ArrowRight size={16} className="text-stone-300 hidden sm:block" />
        <Box label="Lẽ ra bán được" main={`${num(r.expCups)} ly`} sub={r.main ? money(r.expRevenue) : ''} />
        <ArrowRight size={16} className="text-stone-300 hidden sm:block" />
        <Box label="Thực tế bán" main={`${num(r.cups)} ly`} sub={money(r.revenue)} strong />
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <div className="flex-1 h-2.5 rounded-full bg-stone-100 overflow-hidden">
          <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min(r.reach, 1) * 100}%` }} />
        </div>
        <span className="text-sm font-semibold num w-12 text-right">{Math.round(r.reach * 100)}%</span>
      </div>
      <div className="text-xs text-stone-500 mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
        {r.lostCups >= 0.5
          ? <span className="text-rose-700 font-semibold">{r.main ? `Hụt khoảng ${num(r.lostCups)} ly = mất ${vnd(r.lostRevenue)} doanh thu (${vnd(r.lossValue)} tiền nguyên liệu)` : `Hụt ${vnd(r.lossValue)} tiền nguyên liệu (đủ pha khoảng ${num(r.lostCups)} ly)`}</span>
          : <span className="text-emerald-700 font-semibold">Bán đúng như dự tính</span>}
        <span>Định lượng TB {num(r.perCup, 1)} {r.unit}/ly</span>
        {r.waste > 0 && <span>trong đó báo hủy {qty(r.waste, r.unit)}</span>}
        {!r.counted && <span className="text-amber-700 inline-flex items-center gap-1"><AlertTriangle size={12} />Chưa kiểm kê trong kỳ – phần hụt có thể chưa lộ ra</span>}
      </div>
    </div>
  )
}

const Box = ({ label, main, sub, strong }) => (
  <div className={`min-w-0 rounded-xl px-1.5 py-2 ${strong ? 'bg-bean-900 text-white' : 'bg-bean-50'}`}>
    <div className={`text-[11px] ${strong ? 'text-bean-200' : 'text-stone-500'}`}>{label}</div>
    <div className="font-bold num leading-tight">{main}</div>
    <div className={`text-[11px] num ${strong ? 'text-bean-100' : 'text-stone-500'}`}>{sub}</div>
  </div>
)

// Máy tính dự tính: bỏ X đồng mua nguyên liệu => bán được bao nhiêu ly, thu về bao nhiêu
function Forecast({ rows }) {
  const [id, setId] = useState(rows[0]?.id)
  const [amount, setAmount] = useState(5000000)
  const r = rows.find((x) => x.id === id) ?? rows[0]
  if (!r || !r.cpu) return null
  const q = amount / r.cpu
  const ideal = q / r.perCup
  const real = q / (r.perCup * (1 + r.rate))     // trừ hao hụt thực tế của kỳ trước
  return (
    <Card title="Dự tính khi nhập hàng" icon={Calculator}>
      <div className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <select value={r.id} onChange={(e) => setId(e.target.value)}>
            {rows.filter((x) => x.cpu).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <input inputMode="numeric" value={num(amount)} onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, '')) || 0)} className="text-right font-semibold" />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {[1e6, 2e6, 5e6, 10e6].map((v) => (
            <button key={v} onClick={() => setAmount(v)} className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${amount === v ? 'bg-bean-900 text-white border-bean-900' : 'border-bean-200 text-bean-700'}`}>{money(v)}</button>
          ))}
        </div>
        <div className="rounded-xl bg-bean-50 p-3 space-y-1.5">
          <div className="flex justify-between"><span className="text-stone-500">Mua được</span><b className="num">{qty(q, r.unit)}</b></div>
          <div className="flex justify-between"><span className="text-stone-500">Nếu pha đúng định lượng</span><b className="num">{num(ideal)} ly · {money(ideal * r.price)}</b></div>
          <div className="flex justify-between text-base pt-1.5 border-t border-bean-100">
            <span className="font-semibold text-bean-900">Dự kiến thực tế</span><b className="num text-bean-900">{num(real)} ly · {money(real * r.price)}</b>
          </div>
          <div className="text-xs text-stone-500">Đã trừ hao hụt {fmtPct(r.rate)} của kỳ này. Giá bán TB {vnd(r.price)}/ly.</div>
        </div>
        <p className="text-xs text-stone-500">Bán hết lô hàng mà số ly thực tế thấp hơn <b>{num(real)} ly</b> là có thất thoát – xem lại ở bảng bên trái.</p>
      </div>
    </Card>
  )
}

function HowItWorks() {
  return (
    <details className="bg-white rounded-2xl border border-bean-100 shadow-soft p-4 text-sm text-stone-600">
      <summary className="font-semibold text-bean-900 cursor-pointer flex items-center gap-2"><Info size={16} className="text-crema" />Vì sao số dự tính sát thực tế?</summary>
      <ul className="list-disc pl-5 mt-2 space-y-1.5">
        <li><b>Tính theo lượng đã dùng thật</b> (bán + hụt khi kiểm kê + báo hủy), không theo lượng mua – vì hàng mua về có thể còn nằm trong kho.</li>
        <li><b>Định lượng / ly theo đúng tỉ lệ món đã bán</b> của từng chi nhánh (VD bán nhiều bạc xỉu thì tốn ít cà phê hơn espresso), không lấy trung bình chung.</li>
        <li><b>Giá bán thực tế</b> từng chi nhánh (đã tính giá riêng), lấy từ bill đã thanh toán.</li>
        <li><b>Dự tính lô sau đã trừ tỉ lệ hụt</b> của kỳ này, nên con số không bị lạc quan quá.</li>
        <li>Càng <b>kiểm kê thường xuyên</b> (ít nhất 1 lần/tuần) thì phần hụt càng lộ ra sớm và đúng. Nguyên liệu chưa kiểm kê trong kỳ có ghi chú màu vàng.</li>
      </ul>
    </details>
  )
}

function ByBranch({ data, branches, thr }) {
  const list = branches.map((b) => {
    const rs = buildRows(data, (id) => id === b.id).sort((x, y) => y.lossValue - x.lossValue)
    const used = rs.reduce((s, r) => s + r.usedValue, 0), lost = rs.reduce((s, r) => s + r.lossValue, 0)
    return { ...b, used, lost, rate: used ? lost / used : 0, top: rs[0] }
  }).sort((a, b) => b.rate - a.rate)
  return (
    <Card title="So sánh chi nhánh">
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {list.map((b) => (
          <div key={b.id} className="rounded-xl border border-bean-100 p-3">
            <div className="flex items-center gap-2 font-semibold text-bean-900"><span className="w-2.5 h-2.5 rounded-full" style={{ background: b.color }} />{b.name}
              <span className={`ml-auto text-sm num ${b.rate > thr ? 'text-rose-600' : 'text-emerald-700'}`}>hụt {fmtPct(b.rate)}</span>
            </div>
            <div className="text-xs text-stone-500 mt-1">Dùng {money(b.used)} nguyên liệu · hụt {money(b.lost)}</div>
            {b.top?.lossValue > 0 && <div className="text-xs text-rose-700 mt-0.5">Hụt nhiều tiền nhất: {b.top.name} ({money(b.top.lossValue)})</div>}
          </div>
        ))}
      </div>
    </Card>
  )
}

function Trend({ data, branches }) {
  const weeks = [...new Set(data.trend.map((t) => t.bucket))].sort()
  const trend = weeks.map((w) => ({
    label: d(w),
    ...Object.fromEntries(branches.map((b) => {
      const t = data.trend.find((x) => x.bucket === w && x.branch_id === b.id)
      return [b.id, t && Number(t.theoretical_value) > 0 ? Number(t.loss_value) / Number(t.theoretical_value) : null]
    })),
  }))
  return (
    <Card title="Tỷ lệ hụt 12 tuần gần đây">
      {trend.length ? (
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={trend}>
            {grid}{xAxis('label')}<YAxis {...axisProps} tickFormatter={fmtPct} width={48} />
            <Tooltip formatter={(v, n) => [v === null ? '–' : fmtPct(v), n]} contentStyle={{ borderRadius: 10, fontSize: 13 }} />
            <ReferenceLine y={data.thr} stroke="#dc2626" strokeDasharray="5 4" label={{ value: `Định mức ${fmtPct(data.thr)}`, position: 'insideTopRight', fontSize: 11, fill: '#dc2626' }} />
            {branches.length > 1 && <Legend wrapperStyle={legendStyle} itemSorter={() => 0} />}
            {branches.map((b) => <Line key={b.id} dataKey={b.id} name={b.name} stroke={b.color} strokeWidth={2} dot={{ r: 4 }} connectNulls />)}
          </LineChart>
        </ResponsiveContainer>
      ) : <Empty />}
    </Card>
  )
}
