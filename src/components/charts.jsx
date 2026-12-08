// Thành phần biểu đồ dùng chung: trục & lưới nhạt, cột bo góc 4px, tooltip khi rê chuột.
import { CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts'
import { C, money, vnd } from '../lib/format'

export const axisProps = { stroke: C.axis, fontSize: 12, tickLine: false, axisLine: { stroke: C.grid } }
export const grid = <CartesianGrid stroke={C.grid} strokeDasharray="3 3" vertical={false} />
export const xAxis = (key, fmt) => <XAxis dataKey={key} {...axisProps} tickFormatter={fmt} minTickGap={12} />
export const yMoney = <YAxis {...axisProps} tickFormatter={money} width={56} />
export const yNum = (w = 40, fmt) => <YAxis {...axisProps} width={w} tickFormatter={fmt} />
export const moneyTooltip = (labelFmt) => (
  <Tooltip
    formatter={(v, n) => [vnd(v), n]}
    labelFormatter={labelFmt}
    cursor={{ fill: 'rgba(0,0,0,0.04)' }}
    contentStyle={{ borderRadius: 10, border: '1px solid #e7e5e4', fontSize: 13 }}
  />
)
export const plainTooltip = (fmt, labelFmt) => (
  <Tooltip
    formatter={fmt}
    labelFormatter={labelFmt}
    cursor={{ fill: 'rgba(0,0,0,0.04)' }}
    contentStyle={{ borderRadius: 10, border: '1px solid #e7e5e4', fontSize: 13 }}
  />
)
export const barRadius = [4, 4, 0, 0]
export const legendStyle = { fontSize: 12, color: '#57534e' }
