export const vnd = (n) => `${Math.round(Number(n) || 0).toLocaleString('vi-VN')}đ`

// 1.250.000 -> 1,25tr ; 350.000 -> 350k
export function money(n) {
  const v = Number(n) || 0
  const a = Math.abs(v)
  if (a >= 1e9) return `${(v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ`
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}tr`
  if (a >= 1e3) return `${Math.round(v / 1e3)}k`
  return `${v}`
}

export const num = (n, d = 0) => (Number(n) || 0).toLocaleString('vi-VN', { maximumFractionDigits: d })
export const pct = (n, d = 1) => `${(Number(n) * 100 || 0).toLocaleString('vi-VN', { maximumFractionDigits: d })}%`

// Hiển thị số lượng theo đơn vị gốc, đổi sang L / kg cho dễ đọc
export function qty(q, unit) {
  const v = Number(q) || 0
  if (unit === 'ml' && Math.abs(v) >= 1000) return `${num(v / 1000, 2)} L`
  if (unit === 'g' && Math.abs(v) >= 1000) return `${num(v / 1000, 2)} kg`
  return `${num(v, 1)} ${unit}`
}
export const packs = (q, ing) => `${num((Number(q) || 0) / ing.pack_size, 1)} ${ing.pack_name}`

export const dt = (s) => new Date(s).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
export const d = (s) => new Date(s).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })
export const ymd = (date) => {
  const x = new Date(date)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

// ---- Khoảng thời gian (giờ máy = giờ VN) ----
export const startOfDay = (x = new Date()) => { const r = new Date(x); r.setHours(0, 0, 0, 0); return r }
export const addDays = (x, n) => { const r = new Date(x); r.setDate(r.getDate() + n); return r }
export const startOfWeek = (x = new Date()) => { const r = startOfDay(x); const w = (r.getDay() + 6) % 7; return addDays(r, -w) }
export const startOfMonth = (x = new Date()) => new Date(x.getFullYear(), x.getMonth(), 1)
export const addMonths = (x, n) => new Date(x.getFullYear(), x.getMonth() + n, 1)

// Trả về {from, to, prevFrom, prevTo, bucket, label}
export function period(key) {
  const now = new Date()
  const today = startOfDay(now)
  const tomorrow = addDays(today, 1)
  switch (key) {
    case 'today': return { from: today, to: tomorrow, prevFrom: addDays(today, -1), prevTo: today, bucket: 'day', label: 'Hôm nay' }
    case 'week': { const f = startOfWeek(now); return { from: f, to: tomorrow, prevFrom: addDays(f, -7), prevTo: addDays(tomorrow, -7), bucket: 'day', label: 'Tuần này' } }
    case 'month': {
      const f = startOfMonth(now)
      const days = Math.round((tomorrow - f) / 864e5)
      const pf = addMonths(f, -1)
      const pt = addDays(pf, days) < f ? addDays(pf, days) : f
      return { from: f, to: tomorrow, prevFrom: pf, prevTo: pt, bucket: 'day', label: 'Tháng này' }
    }
    case '30d': return { from: addDays(tomorrow, -30), to: tomorrow, prevFrom: addDays(tomorrow, -60), prevTo: addDays(tomorrow, -30), bucket: 'day', label: '30 ngày' }
    case '90d': return { from: addDays(tomorrow, -90), to: tomorrow, prevFrom: addDays(tomorrow, -180), prevTo: addDays(tomorrow, -90), bucket: 'week', label: '90 ngày' }
    case '6m': { const f = addMonths(startOfMonth(now), -5); return { from: f, to: tomorrow, prevFrom: addMonths(f, -6), prevTo: f, bucket: 'month', label: '6 tháng' } }
    case '12m': { const f = addMonths(startOfMonth(now), -11); return { from: f, to: tomorrow, prevFrom: addMonths(f, -12), prevTo: f, bucket: 'month', label: '12 tháng' } }
    default: throw new Error('period?')
  }
}

// Kỳ trước = 0 thì không có % so sánh (trả null để ẩn), tránh hiện "▲100%" gây hiểu lầm
export const growth = (cur, prev) => (prev ? (cur - prev) / prev : null)

// Bảng màu phân loại (đã kiểm tra mù màu) – màu gắn cố định theo chi nhánh, không đổi theo thứ hạng
export const BRANCH_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
export const C = { in: '#257de0', out: '#f47230', net: '#191919', good: '#008a17', bad: '#ec4647', grid: '#e7e5e4', axis: '#78716c' }

// ---------- Đọc số thành chữ tiếng Việt: 125000 → "Một trăm hai mươi lăm nghìn" ----------
const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín']
const SCALES = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ']

// full = nhóm không đứng đầu → đọc đủ "không trăm", "linh"
function readGroup(n, full) {
  const h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, u = n % 10
  const w = []
  if (full || h > 0) w.push(DIGITS[h], 'trăm')
  if (t > 1) {
    w.push(DIGITS[t], 'mươi')
    if (u === 1) w.push('mốt'); else if (u === 4) w.push('tư'); else if (u === 5) w.push('lăm'); else if (u > 0) w.push(DIGITS[u])
  } else if (t === 1) {
    w.push('mười')
    if (u === 5) w.push('lăm'); else if (u > 0) w.push(DIGITS[u])
  } else if (u > 0) {
    if (full || h > 0) w.push('linh')
    w.push(DIGITS[u])
  }
  return w.join(' ')
}

export function numberToWords(value) {
  let n = Math.round(Math.abs(Number(value) || 0))
  if (n === 0) return 'Không'
  const groups = []
  while (n > 0) { groups.push(n % 1000); n = Math.floor(n / 1000) }
  const parts = []
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] === 0) continue
    parts.push(readGroup(groups[i], i < groups.length - 1), SCALES[i] ?? '')
  }
  const s = (Number(value) < 0 ? 'âm ' : '') + parts.filter(Boolean).join(' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}
