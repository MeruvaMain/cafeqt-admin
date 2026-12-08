import { Component, createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Inbox, X } from 'lucide-react'
import { numberToWords } from '../lib/format'

export function Card({ title, icon: Icon, actions, className = '', bodyClass = '', children }) {
  return (
    <div className={`bg-white rounded-2xl shadow-soft border border-bean-100 ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-1">
          {title && (
            <h3 className="font-semibold text-bean-900 flex items-center gap-2">
              {Icon && <Icon size={18} className="text-crema" />}
              {title}
            </h3>
          )}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={`p-5 pt-3 ${bodyClass}`}>{children}</div>
    </div>
  )
}

const variants = {
  primary: 'bg-bean-900 text-white hover:bg-bean-800 shadow-sm',
  accent: 'bg-crema text-white hover:brightness-95 shadow-sm',
  secondary: 'bg-white text-bean-800 hover:bg-bean-50 border border-bean-200',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  'danger-soft': 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
  ghost: 'text-bean-700 hover:bg-bean-100',
}
export function Button({ variant = 'primary', size = 'md', icon: Icon, className = '', children, ...props }) {
  const s = size === 'sm' ? 'px-2.5 py-1.5 text-sm gap-1.5' : size === 'lg' ? 'px-5 py-3.5 text-base gap-2' : 'px-4 py-2 text-sm gap-2'
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center rounded-xl font-semibold transition active:scale-[.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 ${s} ${variants[variant]} ${className}`}
    >
      {Icon && <Icon size={size === 'sm' ? 15 : size === 'lg' ? 20 : 17} />}
      {children}
    </button>
  )
}

export function Stat({ label, value, sub, trend, tone, icon: Icon }) {
  const toneCls = tone === 'bad' ? 'text-rose-600' : tone === 'good' ? 'text-emerald-600' : 'text-bean-900'
  return (
    <div className="bg-white rounded-2xl shadow-soft border border-bean-100 p-4">
      <div className="text-[13px] text-stone-500 flex items-center gap-1.5">
        {Icon && <Icon size={15} className="text-crema" />}
        {label}
      </div>
      <div className={`text-2xl font-bold num mt-1 tracking-tight ${toneCls}`}>{value}</div>
      {(sub || trend !== undefined) && (
        <div className="text-xs mt-1 flex gap-2 items-center text-stone-500">
          {trend !== undefined && trend !== null && (
            <span className={`font-semibold ${trend >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {trend >= 0 ? '▲' : '▼'} {Math.abs(trend * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%
            </span>
          )}
          {sub}
        </div>
      )}
    </div>
  )
}

const badgeTones = {
  gray: 'bg-stone-100 text-stone-600',
  green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  red: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  amber: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  blue: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  violet: 'bg-violet-50 text-violet-700 ring-1 ring-violet-200',
}
export const Badge = ({ tone = 'gray', children }) => (
  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${badgeTones[tone]}`}>{children}</span>
)

// Trên điện thoại hiện dạng "sheet" trượt từ dưới lên
export function Modal({ open, title, onClose, children, footer, wide }) {
  useEffect(() => {
    if (!open) return
    const h = (e) => e.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 bg-bean-900/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-6" onMouseDown={onClose}>
      <div
        className={`bg-white w-full ${wide ? 'sm:max-w-4xl' : 'sm:max-w-lg'} rounded-t-3xl sm:rounded-2xl shadow-lift animate-slideup max-h-[92vh] flex flex-col`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-bean-100">
          <h3 className="font-bold text-lg text-bean-900">{title}</h3>
          <button className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100" onClick={onClose} aria-label="Đóng"><X size={20} /></button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-bean-100 flex justify-end gap-2 pb-[max(.75rem,env(safe-area-inset-bottom))] [&>button]:flex-1 sm:[&>button]:flex-none">{footer}</div>}
      </div>
    </div>
  )
}

export function Tabs({ tabs, value, onChange, className = '' }) {
  return (
    <div className={`flex gap-1 overflow-x-auto no-scrollbar bg-white border border-bean-100 rounded-2xl p-1 shadow-soft ${className}`}>
      {tabs.map((t) => {
        const Icon = t.icon
        return (
          <button
            key={t.key}
            onClick={() => onChange(t.key)}
            className={`px-3.5 py-2 rounded-xl whitespace-nowrap text-sm font-semibold transition flex items-center gap-1.5 ${
              value === t.key ? 'bg-bean-900 text-white shadow-sm' : 'text-bean-700 hover:bg-bean-50'
            }`}
          >
            {Icon && <Icon size={16} />}
            {t.label}
            {t.count ? <span className="ml-0.5 bg-rose-500 text-white rounded-full px-1.5 text-[11px] leading-5">{t.count}</span> : null}
          </button>
        )
      })}
    </div>
  )
}

export const Segmented = ({ options, value, onChange }) => (
  <div className="inline-flex bg-bean-100/70 rounded-xl p-0.5">
    {options.map((o) => (
      <button
        key={o.value}
        onClick={() => onChange(o.value)}
        className={`px-3 py-1.5 text-sm rounded-[10px] transition ${value === o.value ? 'bg-white shadow-sm font-semibold text-bean-900' : 'text-bean-600 hover:text-bean-900'}`}
      >
        {o.label}
      </button>
    ))}
  </div>
)

export const Field = ({ label, children, hint }) => (
  <label className="block mb-3">
    <span className="block text-sm font-semibold text-bean-800 mb-1">{label}</span>
    {children}
    {hint && <span className="block text-xs text-stone-400 mt-1">{hint}</span>}
  </label>
)

export const Spinner = ({ text = 'Đang tải...' }) => (
  <div className="flex items-center justify-center gap-2 py-10 text-stone-500">
    <span className="w-5 h-5 border-2 border-crema border-t-transparent rounded-full animate-spin" />
    {text}
  </div>
)

export const Empty = ({ children = 'Chưa có dữ liệu', icon: Icon = Inbox }) => (
  <div className="flex flex-col items-center text-center text-stone-400 py-8 text-sm gap-2">
    <Icon size={28} className="text-bean-200" />
    {children}
  </div>
)

// ---- Toast ----
const ToastCtx = createContext(() => {})
export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((text, tone = 'ok') => {
    const id = Math.random()
    setItems((x) => [...x, { id, text, tone }])
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), tone === 'error' ? 6000 : 2800)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] space-y-2 w-[min(92vw,24rem)]">
        {items.map((t) => (
          <div key={t.id} className={`animate-pop flex items-start gap-2 px-4 py-3 rounded-2xl shadow-lift text-white text-sm font-medium ${t.tone === 'error' ? 'bg-rose-600' : 'bg-bean-900'}`}>
            {t.tone === 'error' ? <AlertCircle size={18} className="shrink-0" /> : <CheckCircle2 size={18} className="shrink-0 text-emerald-300" />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

// Chạy 1 thao tác async, tự báo lỗi
export function useAction() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const run = useCallback(async (fn, okText) => {
    setBusy(true)
    try {
      const r = await fn()
      if (okText) toast(okText)
      return r
    } catch (e) {
      toast(e.message || String(e), 'error')
      return undefined
    } finally {
      setBusy(false)
    }
  }, [toast])
  return [run, busy]
}

// Bắt lỗi giao diện: hiện thông báo thay vì trang trắng
export class ErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow-lift p-6 max-w-md text-center">
          <AlertCircle size={40} className="mx-auto text-rose-500 mb-2" />
          <h2 className="font-bold text-lg mb-2">Có lỗi xảy ra</h2>
          <p className="text-sm text-stone-500 mb-4 break-words">{String(this.state.error?.message ?? this.state.error)}</p>
          <Button onClick={() => location.reload()}>Tải lại trang</Button>
        </div>
      </div>
    )
  }
}

// Chọn nhanh bằng nút (thay cho ô xổ xuống) – dễ bấm trên điện thoại
export function Chips({ options, value, onChange, className = '' }) {
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button key={o.value} type="button" onClick={() => onChange(o.value)}
            className={`px-3 py-2 rounded-xl text-sm font-semibold border transition flex items-center gap-1.5 ${on ? 'bg-bean-900 text-white border-bean-900' : 'bg-white text-bean-700 border-bean-200'}`}>
            {o.color && <span className="w-2.5 h-2.5 rounded-full" style={{ background: o.color }} />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

// ---------- Ô nhập số có dấu chấm ngăn cách hàng nghìn (1.250.000), dấu phẩy là thập phân (0,5) ----------
const groupInt = (digits) => digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const sigChars = (s, decimals) => s.replace(decimals ? /[^\d,]/g : /\D/g, '')
const parseNum = (t) => (t === '' ? '' : Number(t.replace(/\./g, '').replace(',', '.')))
function fmtNum(v, decimals) {
  if (v === '' || v == null || Number.isNaN(Number(v))) return ''
  const [i, f] = Math.abs(Number(v)).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: decimals ? 6 : 0 }).split('.')
  return groupInt(i) + (f ? ',' + f : '')
}

export function NumberInput({ value, onChange, decimals = false, className = '', ...props }) {
  const ref = useRef(null)
  const caret = useRef(null)
  const [text, setText] = useState(() => fmtNum(value, decimals))
  const last = useRef(text)   // giá trị hiển thị mới nhất (gõ nhanh không bị đọc nhầm bản cũ)
  last.current = text

  // Giá trị đổi từ bên ngoài (bấm nút gợi ý, mở form mới) → hiển thị lại
  useEffect(() => {
    const want = value === '' || value == null ? '' : Number(value)
    setText((t) => (parseNum(t) === want ? t : fmtNum(value, decimals)))
  }, [value, decimals])

  // Giữ con trỏ đúng chỗ sau khi chèn dấu chấm (không nhảy về cuối, không lặp số)
  useLayoutEffect(() => {
    const el = ref.current
    if (caret.current == null || !el || el !== document.activeElement) return
    let c = caret.current, p = 0
    while (p < text.length && c > 0) { if (/[\d,]/.test(text[p])) c--; p++ }
    el.setSelectionRange(p, p)
    caret.current = null
  }, [text])

  const handle = (e) => {
    let raw = e.target.value
    const pos = e.target.selectionStart ?? raw.length
    // Gõ thêm dấu "." (bàn phím điện thoại) ở ô có thập phân = dấu phẩy thập phân
    const typed = e.nativeEvent?.data
    if (decimals && typed && typed.length > 1 && raw.slice(pos - typed.length, pos) === typed) {
      // Dán cả số: "12.5" → 12,5 ; "1.250.000" → 1250000 ; "1.250,5" → 1250,5
      const seg = typed.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(typed) || (typed.match(/\./g) || []).length !== 1 ? typed : typed.replace('.', ',')
      raw = raw.slice(0, pos - typed.length) + seg + raw.slice(pos)
    } else if (decimals && (typed === '.' || typed === ',') && raw[pos - 1] === typed) {
      raw = raw.slice(0, pos - 1).replace(/,/g, '') + ',' + raw.slice(pos).replace(/,/g, '')
    } else if (decimals && !raw.includes(',') && typed == null && (raw.match(/\./g) || []).length > (last.current.match(/\./g) || []).length && raw[pos - 1] === '.') {
      raw = raw.slice(0, pos - 1) + ',' + raw.slice(pos)
    }
    const before = sigChars(raw.slice(0, pos), decimals).length
    const clean = sigChars(raw, decimals)
    const k = decimals ? clean.indexOf(',') : -1
    const intPart = k < 0 ? clean : clean.slice(0, k)
    const frac = k < 0 ? null : clean.slice(k + 1).replace(/,/g, '')
    const next = intPart === '' && frac === null ? '' : groupInt(intPart || '0') + (frac === null ? '' : ',' + frac)
    caret.current = before
    last.current = next
    setText(next)
    onChange(parseNum(next))
  }

  return <input {...props} ref={ref} type="text" autoComplete="off" inputMode={decimals ? 'decimal' : 'numeric'}
    className={className} value={text} onChange={handle} />
}

// Ô nhập tiền: dấu chấm ngăn cách + dòng đọc số thành chữ bên dưới để dễ kiểm tra
export function MoneyInput({ value, onChange, className = '', quick, words = true, ...props }) {
  const n = Number(value) || 0
  return (
    <div>
      <div className="relative">
        <NumberInput {...props} value={value} onChange={onChange} className={`w-full pr-8 text-right font-semibold text-lg ${className}`} />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 text-sm pointer-events-none">đ</span>
      </div>
      {words && n > 0 && <div className="text-xs text-stone-500 italic mt-1 text-right">{numberToWords(n)} đồng</div>}
      {quick && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {quick.map((v) => (
            <button key={v} type="button" onClick={() => onChange(v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${n === v ? 'bg-crema text-white border-crema' : 'border-bean-200 text-bean-700'}`}>
              {v >= 1e6 ? `${(v / 1e6).toLocaleString('vi-VN')}tr` : `${v / 1e3}k`}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Nút - số + (dùng chung)
export function Stepper({ value, onChange, unit, step = 1 }) {
  return (
    <div className="flex items-center gap-1 shrink-0">
      <button type="button" onClick={() => onChange(Math.max(0, +(value - step).toFixed(2)))} disabled={!value} className="w-9 h-9 rounded-xl grid place-items-center bg-bean-100 text-bean-800 disabled:opacity-40 active:scale-95 text-lg font-bold">−</button>
      <div className="w-14 text-center leading-tight">
        <div className="font-bold num">{value}</div>
        {unit && <div className="text-[10px] text-stone-400 truncate">{unit}</div>}
      </div>
      <button type="button" onClick={() => onChange(+(value + step).toFixed(2))} className="w-9 h-9 rounded-xl grid place-items-center bg-bean-900 text-white active:scale-95 text-lg font-bold">+</button>
    </div>
  )
}
