import { useEffect, useState } from 'react'
import { Ban, Bell, ChevronRight, Coffee, Package, TrendingDown, Truck, Warehouse } from 'lucide-react'
import { Bar, BarChart, Legend, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { must, rpc, supabase } from '../lib/supabase'
import { addDays, d, money, num, startOfDay, vnd } from '../lib/format'
import { Card, Empty, Spinner, Stat, Tabs, useAction } from '../components/ui'
import { axisProps, grid, legendStyle, moneyTooltip, plainTooltip, xAxis, yMoney } from '../components/charts'
import Alerts from './ops/Alerts'
import Supply from './ops/Supply'
import Menu from './ops/Menu'
import Ingredients from './ops/Ingredients'
import Wastage from './ops/Wastage'
import Branches from './ops/Branches'
import Bills from './ops/Bills'
import BranchStock from './ops/BranchStock'

// Trang có tab con: chọn tab => #trang/tab
function Sub({ tabs, sub, setSub, ...props }) {
  const cur = tabs.find((t) => t.key === sub) ?? tabs.find((t) => t.count) ?? tabs[0]
  const C = cur.el
  return (
    <div className="space-y-4">
      <Tabs value={cur.key} onChange={setSub} tabs={tabs} className="w-fit max-w-full" />
      <C {...props} />
    </div>
  )
}

export default function OpsPage(props) {
  const { page, counts } = props
  if (page === 'home') return <Overview {...props} />
  if (page === 'todo') return <Sub {...props} tabs={[
    { key: 'supply', label: 'Phiếu đặt hàng', icon: Truck, count: counts.requests, el: Supply },
    { key: 'bills', label: 'Hủy bill', icon: Ban, count: counts.bills, el: Bills },
    { key: 'alerts', label: 'Cảnh báo', icon: Bell, count: counts.alerts, el: Alerts },
  ]} />
  if (page === 'stock') return <Sub {...props} tabs={[
    { key: 'stock', label: 'Tồn kho', icon: Warehouse, el: BranchStock },
    { key: 'wastage', label: 'Hao hụt', icon: TrendingDown, el: Wastage },
  ]} />
  if (page === 'menu') return <Sub {...props} tabs={[
    { key: 'items', label: 'Món & công thức', icon: Coffee, el: Menu },
    { key: 'ings', label: 'Nguyên liệu & giá', icon: Package, el: Ingredients },
  ]} />
  if (page === 'settings') return <Branches {...props} />
  return null
}

function Overview({ branches, setTab, alertTick, counts }) {
  const [data, setData] = useState(null)
  const [run] = useAction()
  useEffect(() => {
    const now = new Date()
    const tomorrow = addDays(startOfDay(now), 1)
    const from30 = addDays(tomorrow, -30)
    run(async () => {
      const [today, yesterday, daily, top, inv, ings] = await Promise.all([
        rpc('report_sales', { p_from: startOfDay(now).toISOString(), p_to: tomorrow.toISOString(), p_bucket: 'day', p_branch: null }),
        rpc('report_sales', { p_from: addDays(startOfDay(now), -1).toISOString(), p_to: addDays(now, -1).toISOString(), p_bucket: 'day', p_branch: null }),
        rpc('report_sales', { p_from: from30.toISOString(), p_to: tomorrow.toISOString(), p_bucket: 'day', p_branch: null }),
        rpc('report_top_items', { p_from: from30.toISOString(), p_to: tomorrow.toISOString(), p_branch: null }),
        must(supabase.from('inventory').select('*')),
        must(supabase.from('ingredients').select('id,min_stock').eq('active', true)),
      ])
      setData({ today, yesterday, daily, top, inv, ings })
    })
  }, [run, alertTick])

  if (!data) return <Spinner />
  const sum = (r, k) => r.reduce((s, x) => s + Number(x[k] || 0), 0)
  const revToday = sum(data.today, 'revenue'), revY = sum(data.yesterday, 'revenue')
  const lowOf = (bid) => data.ings.filter((i) => Number(data.inv.find((x) => x.branch_id === bid && x.ingredient_id === i.id)?.quantity ?? 0) < Number(i.min_stock)).length
  const lowAll = branches.reduce((s, b) => s + lowOf(b.id), 0)

  const days = [...new Set(data.daily.map((r) => r.bucket))].sort()
  const daily = days.map((b) => ({ label: d(b), ...Object.fromEntries(branches.map((br) => [br.id, Number(data.daily.find((r) => r.bucket === b && r.branch_id === br.id)?.revenue ?? 0)])) }))
  const itemNames = [...new Set(data.top.map((t) => t.name))]
  const items = itemNames.map((n) => {
    const row = { name: n, total: 0 }
    for (const b of branches) { const v = Number(data.top.find((t) => t.name === n && t.branch_id === b.id)?.cups ?? 0); row[b.id] = v; row.total += v }
    return row
  }).sort((a, b) => b.total - a.total).slice(0, 8)

  const todo = [
    [counts.requests, 'phiếu đặt nguyên liệu chờ duyệt', 'todo/supply', Truck],
    [counts.bills, 'yêu cầu hủy bill chờ duyệt', 'todo/bills', Ban],
    [counts.alerts, 'cảnh báo mới (lệch kho, giao trễ...)', 'todo/alerts', Bell],
    [lowAll, 'mục nguyên liệu sắp hết ở các chi nhánh', 'stock', Package],
  ].filter(([n]) => n > 0)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat label="Doanh thu hôm nay" value={money(revToday)} trend={revY ? (revToday - revY) / revY : null} sub="so với cùng giờ hôm qua" />
        <Stat label="Bill hôm nay" value={num(sum(data.today, 'order_count'))} sub={`${num(sum(data.today, 'cups'))} ly`} />
        <Stat label="Việc cần xử lý" value={num(counts.todo)} tone={counts.todo ? 'bad' : 'good'} />
        <Stat label="Nguyên liệu sắp hết" value={num(lowAll)} sub="tổng các chi nhánh" tone={lowAll ? 'bad' : 'good'} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Việc cần làm">
          {todo.length === 0 ? <Empty>Không có việc gì cần xử lý</Empty> : (
            <div className="space-y-2">
              {todo.map(([n, label, to, Icon]) => (
                <button key={to} onClick={() => setTab(to)} className="w-full flex items-center gap-3 rounded-xl border border-bean-100 p-3 text-left hover:bg-bean-50">
                  <span className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 grid place-items-center"><Icon size={20} /></span>
                  <span className="mr-auto"><b className="text-lg">{n}</b> {label}</span>
                  <ChevronRight className="text-stone-400" />
                </button>
              ))}
            </div>
          )}
        </Card>
        <Card title="Hôm nay từng chi nhánh">
          <div className="space-y-2">
            {branches.map((b) => {
              const t = data.today.filter((r) => r.branch_id === b.id)
              const low = lowOf(b.id)
              return (
                <div key={b.id} className="flex items-center gap-3 rounded-xl border border-bean-100 p-3">
                  <span className="w-2.5 h-10 rounded-full" style={{ background: b.color }} />
                  <div className="mr-auto">
                    <div className="font-semibold">{b.name}</div>
                    <div className="text-xs text-stone-500">{num(sum(t, 'order_count'))} bill · {num(sum(t, 'cups'))} ly{low ? <span className="text-rose-600 font-semibold"> · {low} mục sắp hết</span> : ''}</div>
                  </div>
                  <b className="num">{vnd(sum(t, 'revenue'))}</b>
                </div>
              )
            })}
          </div>
        </Card>
      </div>

      <div className="grid xl:grid-cols-2 gap-4">
        <Card title="Doanh thu 30 ngày theo chi nhánh">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={daily}>
              {grid}{xAxis('label')}{yMoney}{moneyTooltip()}<Legend wrapperStyle={legendStyle} itemSorter={() => 0} />
              {branches.map((b) => <Line key={b.id} dataKey={b.id} name={b.name} stroke={b.color} strokeWidth={2} dot={false} />)}
            </LineChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Món bán chạy 30 ngày (số ly)">
          {items.length ? (
            <ResponsiveContainer width="100%" height={Math.max(220, items.length * 34)}>
              <BarChart data={items} layout="vertical" margin={{ left: 10 }}>
                {grid}
                <XAxis type="number" {...axisProps} />
                <YAxis type="category" dataKey="name" {...axisProps} width={110} />
                {plainTooltip((v, n) => [`${num(v)} ly`, n])}
                <Legend wrapperStyle={legendStyle} itemSorter={() => 0} />
                {branches.map((b) => <Bar key={b.id} dataKey={b.id} name={b.name} stackId="s" fill={b.color} stroke="#fff" strokeWidth={2} />)}
              </BarChart>
            </ResponsiveContainer>
          ) : <Empty />}
        </Card>
      </div>
    </div>
  )
}
