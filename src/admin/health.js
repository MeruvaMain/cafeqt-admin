// Điểm sức khỏe chi nhánh / toàn chuỗi (0–100). Trọng số chỉnh được trong Cài đặt (app_settings.health_weights).
export const METRICS = [
  { key: 'growth', label: 'Tăng trưởng', desc: 'Doanh thu so với kỳ trước. +20% trở lên = 100 điểm, −20% trở xuống = 0 điểm.' },
  { key: 'margin', label: 'Biên lợi nhuận', desc: '(Thu − Chi) / Doanh thu. Từ 25% = 100 điểm, lỗ = 0 điểm.' },
  { key: 'cashflow', label: 'Dòng tiền', desc: 'Tỷ lệ số tuần/tháng có dòng tiền ròng dương trong kỳ.' },
  { key: 'payback', label: 'Hoàn vốn', desc: 'Lợi nhuận lũy kế / Vốn đầu tư. Hoàn vốn 100% = 100 điểm.' },
  { key: 'wastage', label: 'Hao hụt', desc: 'Giá trị hao hụt / giá trị dùng theo định lượng. 0% = 100 điểm, từ 10% = 0 điểm.' },
  { key: 'ops', label: 'Vận hành', desc: 'Cảnh báo chưa xử lý: mỗi cảnh báo nghiêm trọng −20, chú ý −8.' },
]

const clamp = (v) => Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0))

// m: { sales, prevSales, net, buckets, positiveBuckets, investment, cumNet, theoValue, lossValue, critical, warning }
export function scoreParts(m) {
  const growth = m.prevSales > 0 ? (m.sales - m.prevSales) / m.prevSales : 0
  return {
    growth: m.prevSales > 0 ? clamp(50 + growth * 250) : 50,
    margin: m.sales > 0 ? clamp((m.net / m.sales / 0.25) * 100) : 0,
    cashflow: m.buckets ? clamp((m.positiveBuckets / m.buckets) * 100) : 50,
    payback: m.investment > 0 ? clamp((m.cumNet / m.investment) * 100) : 50,
    wastage: m.theoValue > 0 ? clamp(100 - (m.lossValue / m.theoValue / 0.1) * 100) : 100,
    ops: clamp(100 - m.critical * 20 - m.warning * 8),
  }
}

export function totalScore(parts, weights) {
  let s = 0, w = 0
  for (const { key } of METRICS) {
    const wk = Number(weights?.[key] ?? 0)
    s += wk * parts[key]; w += wk
  }
  return w ? s / w : 0
}

// Màu trạng thái dành riêng (không dùng cho chuỗi dữ liệu), luôn kèm chữ
export const level = (s) =>
  s >= 70 ? { label: 'Tốt', tone: 'green', color: '#008a17', icon: '●' }
  : s >= 50 ? { label: 'Cần chú ý', tone: 'amber', color: '#d97706', icon: '▲' }
  : { label: 'Nguy hiểm', tone: 'red', color: '#dc2626', icon: '■' }
