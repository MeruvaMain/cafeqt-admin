import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bar, BarChart, ComposedChart, Legend, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis,
  Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { must, rpc, supabase } from '../lib/supabase'
import { addDays, addMonths, C, d, money, pct, period, startOfMonth, vnd, ymd } from '../lib/format'
import { Badge, Button, Card, Chips, Empty, Field, Modal, MoneyInput, Segmented, Spinner, Stat, Tabs, useAction } from '../components/ui'
import { BookOpen, HeartPulse, PiggyBank, Plus, Waves, X } from 'lucide-react'
import { axisProps, barRadius, grid, legendStyle, moneyTooltip, xAxis, yMoney } from '../components/charts'
import { level, METRICS, scoreParts, totalScore } from './health'

const KIND = { investment: ['Vốn đầu tư', 'violet'], expense: ['Chi', 'red'], income: ['Thu khác', 'green'] }
const EXPENSE_CATS = ['Nguyên liệu', 'Mặt bằng', 'Lương', 'Điện nước', 'Marketing', 'Sửa chữa', 'Khác']
const sumBy = (rows, k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0)
const monthLabel = (s) => { const x = new Date(s); return `T${x.getMonth() + 1}/${String(x.getFullYear()).slice(2)}` }

const FTABS = [
  { key: 'health', label: 'Sức khỏe chuỗi', icon: HeartPulse },
  { key: 'cash', label: 'Dòng tiền', icon: Waves },
  { key: 'pnl', label: 'Lãi lỗ & vốn', icon: PiggyBank },
  { key: 'book', label: 'Sổ thu chi', icon: BookOpen },
]

export default function FinancePage({ branches, sub, setSub }) {
  const tab = FTABS.some((t) => t.key === sub) ? sub : 'health'
  const [pkey, setPkey] = useState('90d')
  const [bf, setBf] = useState('all')
  const [data, setData] = useState(null)
  const [txOpen, setTxOpen] = useState(false)
  const [run] = useAction()

  const load = useCallback(async () => {
    setData(null)
    const p = period(pkey)
    const toD = ymd(addDays(p.to, -1))
    const bucket = pkey === 'month' || pkey === '90d' ? 'week' : 'month'
    const trendFrom = addMonths(startOfMonth(new Date()), -6)
    const [cf, cfPrev, cfAll, sales, wast, wTrend, alerts, tx, settings] = await Promise.all([
      rpc('report_cashflow', { p_from: ymd(p.from), p_to: toD, p_bucket: bucket }),
      rpc('report_cashflow', { p_from: ymd(p.prevFrom), p_to: ymd(addDays(p.prevTo, -1)), p_bucket: 'month' }),
      rpc('report_cashflow', { p_from: '2000-01-01', p_to: toD, p_bucket: 'month' }),
      rpc('report_sales', { p_from: p.from.toISOString(), p_to: p.to.toISOString(), p_bucket: 'month', p_branch: null }),
      rpc('report_wastage', { p_from: p.from.toISOString(), p_to: p.to.toISOString() }),
      rpc('report_wastage_trend', { p_from: trendFrom.toISOString(), p_to: p.to.toISOString(), p_bucket: 'month' }),
      must(supabase.from('alerts').select('branch_id,severity,status,created_at').neq('severity', 'info').gte('created_at', trendFrom.toISOString())),
      must(supabase.from('cash_transactions').select('*').gte('occurred_on', ymd(p.from)).lte('occurred_on', toD).order('occurred_on', { ascending: false })),
      must(supabase.from('app_settings').select('*').single()),
    ])
    setData({ p, bucket, cf, cfPrev, cfAll, sales, wast, wTrend, alerts, tx, settings, trendFrom })
  }, [pkey])
  useEffect(() => { run(load) }, [load, run])

  const calc = useMemo(() => data && compute(data, branches), [data, branches])

  return (
    <div className="space-y-5">
      <Tabs value={tab} onChange={setSub} tabs={FTABS} className="w-fit max-w-full" />
      <div className="flex flex-wrap gap-2 items-center">
        <Segmented value={pkey} onChange={setPkey} options={[
          { value: 'month', label: 'Tháng này' }, { value: '90d', label: '90 ngày' }, { value: '6m', label: '6 tháng' }, { value: '12m', label: '12 tháng' },
        ]} />
        {tab === 'cash' && (
          <select value={bf} onChange={(e) => setBf(e.target.value)}>
            <option value="all">Toàn chuỗi</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <Button className="ml-auto max-sm:fixed max-sm:bottom-20 max-sm:right-4 max-sm:z-20 max-sm:rounded-full max-sm:shadow-lift max-sm:px-5 max-sm:py-3" variant="accent" icon={Plus} onClick={() => setTxOpen(true)}>Thu / chi</Button>
      </div>

      {!calc ? <Spinner /> : (
        <>
          {tab === 'health' && <HealthSection calc={calc} branches={branches} weights={data.settings.health_weights} />}
          {tab === 'cash' && <CashSection calc={calc} branches={branches} bf={bf} bucket={data.bucket} />}
          {tab === 'pnl' && <><PnLSection calc={calc} branches={branches} /><PaybackSection calc={calc} branches={branches} /></>}
          {tab === 'book' && <TxSection tx={data.tx} branches={branches} onChanged={() => run(load)} />}
        </>
      )}
      <TxModal open={txOpen} onClose={() => setTxOpen(false)} branches={branches} onDone={() => { setTxOpen(false); run(load) }} />
    </div>
  )
}

// ---------------------------------------------------------------------------
function compute(data, branches) {
  const ids = branches.map((b) => b.id)
  const by = (rows, id) => rows.filter((r) => r.branch_id === id)
  const net = (r) => Number(r.sales) + Number(r.other_income) - Number(r.expense)

  const per = {}
  for (const id of ids) {
    const cf = by(data.cf, id)
    const buckets = [...new Set(data.cf.map((r) => r.bucket))]
    const nets = buckets.map((b) => cf.filter((r) => r.bucket === b).reduce((s, r) => s + net(r), 0))
    const all = by(data.cfAll, id)
    const w = by(data.wast, id)
    const open = data.alerts.filter((a) => a.branch_id === id && a.status !== 'resolved')
    const m = {
      sales: sumBy(cf, 'sales'), income: sumBy(cf, 'other_income'), expense: sumBy(cf, 'expense'),
      prevSales: sumBy(by(data.cfPrev, id), 'sales'),
      buckets: buckets.length, positiveBuckets: nets.filter((n) => n > 0).length,
      investment: sumBy(all, 'investment'), cumNet: all.reduce((s, r) => s + net(r), 0),
      theoValue: w.reduce((s, r) => s + Number(r.theoretical) * Number(r.cost_per_unit), 0),
      lossValue: w.reduce((s, r) => s + Number(r.loss) * Number(r.cost_per_unit), 0),
      critical: open.filter((a) => a.severity === 'critical').length,
      warning: open.filter((a) => a.severity === 'warning').length,
      cogs: sumBy(by(data.sales, id), 'cogs'),
    }
    m.net = m.sales + m.income - m.expense
    // lãi trung bình / tháng của 3 tháng gần nhất (để ước tính thời gian hoàn vốn)
    const months = [...new Set(all.map((r) => r.bucket))].sort().slice(-4, -1)
    m.avgMonthlyNet = months.length ? months.reduce((s, mo) => s + all.filter((r) => r.bucket === mo).reduce((x, r) => x + net(r), 0), 0) / months.length : 0
    m.parts = scoreParts(m)
    m.score = totalScore(m.parts, data.settings.health_weights)
    // chi tiết chi phí theo danh mục
    m.expenseByCat = {}
    for (const t of data.tx.filter((t) => t.branch_id === id && t.kind === 'expense')) m.expenseByCat[t.category] = (m.expenseByCat[t.category] || 0) + Number(t.amount)
    per[id] = m
  }

  const shared = data.cf.filter((r) => !r.branch_id)
  const sharedExpense = sumBy(shared, 'expense'), sharedIncome = sumBy(shared, 'other_income')
  const totalSales = ids.reduce((s, id) => s + per[id].sales, 0)
  const chainScore = totalSales > 0
    ? ids.reduce((s, id) => s + per[id].score * per[id].sales, 0) / totalSales
    : ids.reduce((s, id) => s + per[id].score, 0) / (ids.length || 1)

  // Xu hướng điểm sức khỏe theo tháng (6 tháng)
  // bỏ tháng hiện tại nếu mới chạy dưới 15 ngày (chưa đủ dữ liệu, dễ gây hiểu nhầm)
  const curMonth = ymd(startOfMonth(new Date()))
  const monthKeys = [...new Set(data.cfAll.map((r) => r.bucket))].sort()
    .filter((m) => new Date(m) >= data.trendFrom && (m < curMonth || new Date().getDate() >= 15))
  const trend = monthKeys.map((mo) => {
    const row = { label: monthLabel(mo) }
    const prevMo = [...new Set(data.cfAll.map((r) => r.bucket))].sort().filter((x) => x < mo).pop()
    for (const id of ids) {
      const cur = data.cfAll.filter((r) => r.branch_id === id && r.bucket === mo)
      const prev = data.cfAll.filter((r) => r.branch_id === id && r.bucket === prevMo)
      const upto = data.cfAll.filter((r) => r.branch_id === id && r.bucket <= mo)
      const wt = data.wTrend.filter((r) => r.branch_id === id && r.bucket === mo)
      const al = data.alerts.filter((a) => a.branch_id === id && ymd(a.created_at).slice(0, 7) === mo.slice(0, 7))
      const sales = sumBy(cur, 'sales'), n = cur.reduce((s, r) => s + net(r), 0)
      if (!sales && !upto.length) continue
      const parts = scoreParts({
        sales, prevSales: sumBy(prev, 'sales'), net: n, buckets: 1, positiveBuckets: n > 0 ? 1 : 0,
        investment: sumBy(upto, 'investment'), cumNet: upto.reduce((s, r) => s + net(r), 0),
        theoValue: sumBy(wt, 'theoretical_value'), lossValue: sumBy(wt, 'loss_value'),
        critical: al.filter((a) => a.severity === 'critical').length, warning: al.filter((a) => a.severity === 'warning').length,
      })
      row[id] = Math.round(totalScore(parts, data.settings.health_weights))
    }
    return row
  })

  return { per, sharedExpense, sharedIncome, chainScore, trend, cf: data.cf, cfAll: data.cfAll }
}

// ---------------------------------------------------------------------------
function Gauge({ value }) {
  const lv = level(value)
  const a = Math.PI * (1 - value / 100)
  const x = 100 + 80 * Math.cos(a), y = 100 - 80 * Math.sin(a)
  return (
    <svg viewBox="0 0 200 120" className="w-full max-w-64 mx-auto">
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#e7e5e4" strokeWidth="16" strokeLinecap="round" />
      <path d={`M20 100 A80 80 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke={lv.color} strokeWidth="16" strokeLinecap="round" />
      <text x="100" y="92" textAnchor="middle" fontSize="34" fontWeight="700" fill="#1c1917">{Math.round(value)}</text>
      <text x="100" y="114" textAnchor="middle" fontSize="13" fill="#57534e">{lv.icon} {lv.label}</text>
    </svg>
  )
}

function HealthSection({ calc, branches, weights }) {
  const [info, setInfo] = useState(false)
  const sorted = [...branches].filter((b) => calc.per[b.id]).sort((a, b) => calc.per[a.id].score - calc.per[b.id].score)
  const radar = METRICS.map((m) => ({ metric: m.label, ...Object.fromEntries(branches.map((b) => [b.id, Math.round(calc.per[b.id]?.parts[m.key] ?? 0)])) }))
  return (
    <Card title="❤️ Sức khỏe toàn chuỗi" actions={<Button size="sm" variant="ghost" onClick={() => setInfo(true)}>Cách tính điểm?</Button>}>
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-3 flex flex-col justify-center">
          <Gauge value={calc.chainScore} />
          <p className="text-center text-xs text-stone-500 mt-1">Điểm toàn chuỗi (trung bình theo doanh thu)</p>
        </div>
        <div className="lg:col-span-4 space-y-2">
          <div className="text-sm text-stone-500">Xếp hạng chi nhánh (yếu nhất ở trên)</div>
          {sorted.map((b) => {
            const m = calc.per[b.id], lv = level(m.score)
            const weakest = METRICS.reduce((w, x) => (m.parts[x.key] < m.parts[w.key] ? x : w), METRICS[0])
            return (
              <div key={b.id} className="border rounded-xl p-3">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full" style={{ background: b.color }} />
                  <span className="font-medium flex-1">{b.name}</span>
                  <span className="font-bold num">{Math.round(m.score)}</span>
                  <Badge tone={lv.tone}>{lv.icon} {lv.label}</Badge>
                </div>
                <div className="h-2 bg-stone-100 rounded-full mt-2 overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${m.score}%`, background: lv.color }} />
                </div>
                <div className="text-xs text-stone-500 mt-1.5">Điểm yếu nhất: <b>{weakest.label}</b> ({Math.round(m.parts[weakest.key])}) · Lợi nhuận kỳ: <span className={m.net < 0 ? 'text-rose-600' : ''}>{money(m.net)}</span></div>
              </div>
            )
          })}
        </div>
        <div className="lg:col-span-5">
          <div className="text-sm text-stone-500">So sánh 6 chỉ số (0–100)</div>
          <ResponsiveContainer width="100%" height={260}>
            <RadarChart data={radar} outerRadius="72%">
              <PolarGrid stroke={C.grid} />
              <PolarAngleAxis dataKey="metric" fontSize={12} stroke="#57534e" />
              <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
              {branches.map((b) => <Radar key={b.id} dataKey={b.id} name={b.name} stroke={b.color} fill={b.color} fillOpacity={0.12} strokeWidth={2} />)}
              <Legend wrapperStyle={legendStyle} itemSorter={() => 0} />
              <Tooltip contentStyle={{ borderRadius: 10, fontSize: 13 }} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="mt-4">
        <div className="text-sm text-stone-500 mb-1">Xu hướng điểm sức khỏe theo tháng</div>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={calc.trend}>
            {grid}{xAxis('label')}<YAxis {...axisProps} domain={[0, 100]} width={32} />
            <Tooltip contentStyle={{ borderRadius: 10, fontSize: 13 }} />
            <Legend wrapperStyle={legendStyle} itemSorter={() => 0} />
            {branches.map((b) => <Line key={b.id} dataKey={b.id} name={b.name} stroke={b.color} strokeWidth={2} dot={{ r: 4 }} connectNulls />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Modal open={info} onClose={() => setInfo(false)} title="Cách tính điểm sức khỏe">
        <p className="text-sm text-stone-600 mb-3">Mỗi chi nhánh được chấm 6 chỉ số (0–100), nhân trọng số rồi lấy trung bình. Điểm toàn chuỗi = trung bình điểm các chi nhánh, chi nhánh doanh thu lớn có ảnh hưởng nhiều hơn. Trọng số chỉnh trong Vận hành → Chi nhánh & Cài đặt.</p>
        <table className="w-full text-sm">
          <tbody>{METRICS.map((m) => <tr key={m.key} className="border-t"><td className="py-2 font-medium w-32">{m.label}</td><td className="text-stone-600">{m.desc}</td><td className="text-right num">{weights[m.key]}%</td></tr>)}</tbody>
        </table>
        <p className="text-sm text-stone-600 mt-3">≥ 70: <b>Tốt</b> · 50–69: <b>Cần chú ý</b> · &lt; 50: <b>Nguy hiểm</b></p>
      </Modal>
    </Card>
  )
}

function CashSection({ calc, branches, bf, bucket }) {
  const ids = bf === 'all' ? null : [bf]
  const rows = calc.cf.filter((r) => !ids || ids.includes(r.branch_id))
  const inflow = sumBy(rows, 'sales') + sumBy(rows, 'other_income')
  const outflow = sumBy(rows, 'expense')
  const invest = sumBy(rows, 'investment')
  const totalInvest = sumBy(calc.cfAll.filter((r) => !ids || ids.includes(r.branch_id)), 'investment')
  const sel = ids ? ids.map((id) => calc.per[id]) : Object.values(calc.per)
  const sales = sel.reduce((s, m) => s + m.sales, 0), cogs = sel.reduce((s, m) => s + m.cogs, 0)

  const buckets = [...new Set(calc.cf.map((r) => r.bucket))].sort()
  const flow = buckets.map((b) => {
    const r = rows.filter((x) => x.bucket === b)
    const i = sumBy(r, 'sales') + sumBy(r, 'other_income'), o = sumBy(r, 'expense')
    return { label: bucket === 'week' ? d(b) : monthLabel(b), in: i, out: o, net: i - o }
  })
  // Dòng tiền lũy kế từng chi nhánh
  const cum = {}
  const perBranch = buckets.map((b) => {
    const row = { label: bucket === 'week' ? d(b) : monthLabel(b) }
    for (const br of branches) {
      const r = calc.cf.filter((x) => x.bucket === b && x.branch_id === br.id)
      cum[br.id] = (cum[br.id] || 0) + sumBy(r, 'sales') + sumBy(r, 'other_income') - sumBy(r, 'expense')
      row[br.id] = cum[br.id]
    }
    return row
  })

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat label="Tiền vào" value={money(inflow)} sub="bán hàng + thu khác" />
        <Stat label="Tiền ra" value={money(outflow)} sub="tất cả khoản chi" />
        <Stat label="Dòng tiền ròng" value={money(inflow - outflow)} tone={inflow - outflow >= 0 ? 'good' : 'bad'} sub={ids ? 'chưa tính chi phí chung' : ''} />
        <Stat label="Biên gộp (định lượng)" value={pct(sales ? (sales - cogs) / sales : 0)} sub={`giá vốn ${money(cogs)}`} />
        <Stat label="Vốn đầu tư trong kỳ" value={money(invest)} />
        <Stat label="Tổng vốn đã đầu tư" value={money(totalInvest)} />
      </div>
      <div className="grid xl:grid-cols-2 gap-4">
        <Card title={`Dòng tiền vào – ra ${bf === 'all' ? 'toàn chuỗi' : branches.find((b) => b.id === bf)?.name}`}>
          {flow.length ? (
            <ResponsiveContainer width="100%" height={280}>
              <ComposedChart data={flow}>
                {grid}{xAxis('label')}{yMoney}{moneyTooltip()}
                <Legend wrapperStyle={legendStyle} itemSorter={() => 0} />
                <Bar dataKey="in" name="Tiền vào" fill={C.in} radius={barRadius} maxBarSize={22} />
                <Bar dataKey="out" name="Tiền ra" fill={C.out} radius={barRadius} maxBarSize={22} />
                <Line dataKey="net" name="Ròng" stroke={C.net} strokeWidth={2} dot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : <Empty />}
        </Card>
        <Card title="Dòng tiền ròng lũy kế từng chi nhánh">
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={perBranch}>
              {grid}{xAxis('label')}{yMoney}{moneyTooltip()}
              <Legend wrapperStyle={legendStyle} itemSorter={() => 0} />
              {branches.map((b) => <Line key={b.id} dataKey={b.id} name={b.name} stroke={b.color} strokeWidth={2} dot={false} />)}
            </LineChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </>
  )
}

function PaybackSection({ calc, branches }) {
  return (
    <Card title="💼 Vốn đầu tư & tiến độ hoàn vốn">
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {branches.map((b) => {
          const m = calc.per[b.id]; if (!m) return null
          const ratio = m.investment ? m.cumNet / m.investment : 0
          const remain = m.investment - m.cumNet
          const months = remain <= 0 ? 0 : m.avgMonthlyNet > 0 ? Math.ceil(remain / m.avgMonthlyNet) : null
          return (
            <div key={b.id} className="rounded-xl border border-bean-100 p-3">
              <div className="flex items-center gap-2 font-semibold">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: b.color }} />{b.name}
                <span className="ml-auto">{months === 0 ? <Badge tone="green">Đã hoàn vốn</Badge> : months === null ? <Badge tone="red">Đang lỗ</Badge> : <Badge tone="amber">còn ~{months} tháng</Badge>}</span>
              </div>
              <div className="flex items-center gap-2 mt-2">
                <div className="flex-1 h-2.5 bg-stone-100 rounded-full overflow-hidden"><div className="h-full bg-bean-800 rounded-full" style={{ width: `${Math.max(0, Math.min(100, ratio * 100))}%` }} /></div>
                <span className="num text-sm font-semibold w-11 text-right">{pct(ratio, 0)}</span>
              </div>
              <div className="text-xs text-stone-500 mt-1.5">
                Vốn {money(m.investment)} · đã lãi <span className={m.cumNet < 0 ? 'text-rose-600' : ''}>{money(m.cumNet)}</span> · TB <span className={m.avgMonthlyNet < 0 ? 'text-rose-600' : ''}>{money(m.avgMonthlyNet)}</span>/tháng
              </div>
            </div>
          )
        })}
      </div>
      <p className="text-xs text-stone-400 mt-2">Lợi nhuận lũy kế tính từ dữ liệu thu chi đã nhập. Chi phí chung (không gắn chi nhánh) chưa phân bổ.</p>
    </Card>
  )
}

function PnLSection({ calc, branches }) {
  const cats = [...new Set(Object.values(calc.per).flatMap((m) => Object.keys(m.expenseByCat)))].sort((a, b) => EXPENSE_CATS.indexOf(a) - EXPENSE_CATS.indexOf(b))
  const tot = (f) => branches.reduce((s, b) => s + (calc.per[b.id] ? f(calc.per[b.id]) : 0), 0)
  const chainNet = tot((m) => m.net) - calc.sharedExpense + calc.sharedIncome
  const costChart = branches.map((b) => ({ name: b.name, ...calc.per[b.id]?.expenseByCat }))
  return (
    <div className="grid xl:grid-cols-5 gap-4">
      <Card title="📒 Lãi / lỗ theo chi nhánh (kỳ đang chọn)" className="xl:col-span-3">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-stone-500"><tr>
              <th className="text-left py-2">Khoản mục</th>
              {branches.map((b) => <th key={b.id} className="text-right">{b.name.replace('CN ', '')}</th>)}
              <th className="text-right">Chung</th><th className="text-right">Toàn chuỗi</th>
            </tr></thead>
            <tbody>
              <PnLRow label="Doanh thu bán hàng" vals={branches.map((b) => calc.per[b.id]?.sales)} shared={0} bold />
              <PnLRow label="Thu khác" vals={branches.map((b) => calc.per[b.id]?.income)} shared={calc.sharedIncome} />
              {cats.map((c) => <PnLRow key={c} label={`− ${c}`} vals={branches.map((b) => -(calc.per[b.id]?.expenseByCat[c] || 0))} shared={0} muted />)}
              <PnLRow label="− Chi phí chung" vals={branches.map(() => 0)} shared={-calc.sharedExpense} muted />
              <PnLRow label="Lợi nhuận" vals={branches.map((b) => calc.per[b.id]?.net)} shared={calc.sharedIncome - calc.sharedExpense} total={chainNet} bold colored />
              <tr className="border-t text-stone-500"><td className="py-1.5">Biên lợi nhuận</td>
                {branches.map((b) => { const m = calc.per[b.id]; return <td key={b.id} className="text-right num">{m?.sales ? pct(m.net / m.sales) : '–'}</td> })}
                <td /><td className="text-right num">{pct(tot((m) => m.sales) ? chainNet / tot((m) => m.sales) : 0)}</td></tr>
              <tr className="text-stone-400"><td className="py-1.5">(Tham khảo) giá vốn theo định lượng</td>
                {branches.map((b) => <td key={b.id} className="text-right num">{money(calc.per[b.id]?.cogs)}</td>)}
                <td /><td className="text-right num">{money(tot((m) => m.cogs))}</td></tr>
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Cơ cấu chi phí theo chi nhánh" className="xl:col-span-2">
        {cats.length ? (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={costChart} layout="vertical" margin={{ left: 10 }}>
              {grid}
              <XAxis type="number" {...axisProps} tickFormatter={money} />
              <YAxis type="category" dataKey="name" {...axisProps} width={110} />
              {moneyTooltip()}
              <Legend wrapperStyle={legendStyle} itemSorter={() => 0} />
              {cats.map((c, i) => <Bar key={c} dataKey={c} stackId="a" fill={['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'][i % 7]} stroke="#fff" strokeWidth={2} />)}
            </BarChart>
          </ResponsiveContainer>
        ) : <Empty>Chưa có khoản chi trong kỳ</Empty>}
      </Card>
    </div>
  )
}

function PnLRow({ label, vals, shared, total, bold, muted, colored }) {
  const t = total ?? vals.reduce((s, v) => s + Number(v || 0), 0) + Number(shared || 0)
  const cls = (v) => `text-right num ${colored && v < 0 ? 'text-rose-600' : colored && v > 0 ? 'text-emerald-700' : ''}`
  return (
    <tr className={`border-t ${bold ? 'font-semibold' : ''} ${muted ? 'text-stone-500' : ''}`}>
      <td className="py-1.5">{label}</td>
      {vals.map((v, i) => <td key={i} className={cls(v)}>{v ? money(v) : '–'}</td>)}
      <td className={cls(shared)}>{shared ? money(shared) : '–'}</td>
      <td className={cls(t)}>{money(t)}</td>
    </tr>
  )
}

function TxSection({ tx, branches, onChanged }) {
  const [run] = useAction()
  const [kind, setKind] = useState('all')
  const br = (id) => branches.find((b) => b.id === id)
  const list = tx.filter((t) => kind === 'all' || t.kind === kind)
  const del = (t) => {
    if (!confirm(`Xóa khoản "${t.category} – ${vnd(t.amount)}"? Không thể hoàn tác.`)) return
    run(async () => { await must(supabase.from('cash_transactions').delete().eq('id', t.id)); onChanged() }, 'Đã xóa')
  }
  return (
    <Card title="Sổ thu chi trong kỳ" actions={<Segmented value={kind} onChange={setKind} options={[
      { value: 'all', label: 'Tất cả' }, { value: 'expense', label: 'Chi' }, { value: 'income', label: 'Thu' }, { value: 'investment', label: 'Vốn' },
    ]} />}>
      {list.length === 0 ? <Empty>Chưa có giao dịch. Doanh thu bán hàng được tính tự động từ bill.</Empty> : (
        <div className="divide-y divide-bean-100">
          {list.map((t) => (
            <div key={t.id} className="py-2.5 flex items-center gap-3">
              <div className="mr-auto min-w-0">
                <div className="font-semibold text-sm flex items-center gap-1.5">{t.category} <Badge tone={KIND[t.kind][1]}>{KIND[t.kind][0]}</Badge></div>
                <div className="text-xs text-stone-500 truncate">{d(t.occurred_on)} · {br(t.branch_id)?.name ?? 'Chung'}{t.note ? ` · ${t.note}` : ''}</div>
              </div>
              <b className={`num text-sm ${t.kind === 'expense' ? 'text-rose-600' : t.kind === 'income' ? 'text-emerald-700' : ''}`}>{t.kind === 'expense' ? '−' : '+'}{vnd(t.amount)}</b>
              <button onClick={() => del(t)} className="p-1.5 text-stone-300 hover:text-rose-600" aria-label="Xóa"><X size={16} /></button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

const TX_KINDS = [
  { value: 'expense', label: 'Chi', cats: EXPENSE_CATS },
  { value: 'income', label: 'Thu khác', cats: ['Thanh lý', 'Tài trợ', 'Khác'] },
  { value: 'investment', label: 'Vốn đầu tư', cats: ['Setup ban đầu', 'Nâng cấp', 'Máy móc', 'Khác'] },
]
// Nhập 1 khoản: Loại -> Danh mục -> Số tiền -> Chi nhánh (đều là nút bấm), ngày mặc định hôm nay
function TxModal({ open, onClose, branches, onDone }) {
  const blank = { kind: 'expense', category: 'Nguyên liệu', branch_id: '', amount: '', occurred_on: ymd(new Date()), note: '' }
  const [f, setF] = useState(blank)
  const [run, busy] = useAction()
  useEffect(() => { if (open) setF(blank) }, [open]) // eslint-disable-line
  const kind = TX_KINDS.find((k) => k.value === f.kind)
  const submit = () => run(async () => {
    if (!(Number(f.amount) > 0)) throw new Error('Nhập số tiền')
    if (!f.category.trim()) throw new Error('Chọn danh mục')
    await must(supabase.from('cash_transactions').insert({ ...f, amount: Number(f.amount), branch_id: f.branch_id || null, note: f.note || null }))
    onDone()
  }, 'Đã lưu')
  return (
    <Modal open={open} onClose={onClose} title="Thêm thu / chi / vốn"
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button disabled={busy || !f.amount} onClick={submit}>Lưu {f.amount ? vnd(f.amount) : ''}</Button></>}>
      <div className="grid grid-cols-3 gap-1.5 mb-4">
        {TX_KINDS.map((k) => (
          <button key={k.value} type="button" onClick={() => setF((x) => ({ ...x, kind: k.value, category: k.cats[0] }))}
            className={`py-2.5 rounded-xl font-semibold text-sm border-2 ${f.kind === k.value ? (k.value === 'expense' ? 'border-rose-500 bg-rose-50 text-rose-700' : k.value === 'income' ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-violet-500 bg-violet-50 text-violet-700') : 'border-bean-100 text-stone-500'}`}>{k.label}</button>
        ))}
      </div>
      <Field label="Số tiền"><MoneyInput value={f.amount} onChange={(v) => setF((x) => ({ ...x, amount: v }))} autoFocus quick={[100000, 500000, 1000000, 5000000, 10000000]} /></Field>
      <div className="text-sm font-semibold text-bean-800 mb-1.5">Danh mục</div>
      <Chips className="mb-2" value={f.category} onChange={(v) => setF((x) => ({ ...x, category: v }))} options={kind.cats.map((c) => ({ value: c, label: c }))} />
      <div className="text-sm font-semibold text-bean-800 mb-1.5 mt-3">Cho chi nhánh</div>
      <Chips className="mb-4" value={f.branch_id} onChange={(v) => setF((x) => ({ ...x, branch_id: v }))}
        options={[{ value: '', label: 'Chung cả chuỗi' }, ...branches.map((b) => ({ value: b.id, label: b.name.replace('CN ', ''), color: b.color }))]} />
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <input type="date" value={f.occurred_on} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, occurred_on: v })) }} />
        <input value={f.note} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, note: v })) }} placeholder="Ghi chú (không bắt buộc)" />
      </div>
    </Modal>
  )
}
