import { useState } from 'react'
import { ArrowLeft, Lock, User } from 'lucide-react'
import { supabase, isLocal } from '../lib/supabase'
import { ICON, SPLIT, toLoginEmail } from '../lib/app'
import { Button } from './ui'

export function Login({ title, subtitle }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(email), password })
    if (error) setError(error.message === 'Invalid login credentials' ? 'Sai tên đăng nhập hoặc mật khẩu' : error.message)
    setBusy(false)
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-bean-900 bg-[radial-gradient(ellipse_at_top,_#5a3822,_#2b1a12_60%)]">
      <form onSubmit={submit} className="bg-paper rounded-3xl shadow-lift p-8 w-full max-w-sm animate-pop">
        <img src={ICON} className="w-16 h-16 mx-auto mb-4 rounded-2xl shadow-soft" alt="" />
        <h1 className="text-2xl font-extrabold text-center text-bean-900">{title}</h1>
        <p className="text-center text-stone-500 text-sm mb-6">{subtitle}</p>
        {isLocal && (
          <div className="mb-4 text-xs bg-amber-50 text-amber-800 ring-1 ring-amber-200 rounded-xl px-3 py-2">
            Đang dùng <b>database test trên máy</b>. Tài khoản test xem trong file <code>demo/local-db/tai-khoan-test.json</code>.
            <button type="button" className="mt-2 w-full rounded-lg bg-amber-100 hover:bg-amber-200 font-semibold py-1.5"
              onClick={async () => { const a = await supabase.auth.testAdmin(); if (a) { setEmail(a.email); setPassword(a.password) } }}>
              Điền sẵn tài khoản admin test
            </button>
          </div>
        )}
        <label className="relative block mb-3">
          <User size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-bean-300" />
          <input className="w-full pl-10 py-3" type="text" placeholder="Tên đăng nhập (VD: admin1)" autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="relative block mb-3">
          <Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-bean-300" />
          <input className="w-full pl-10 py-3" type="password" placeholder="Mật khẩu" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <div className="text-rose-600 text-sm mb-3">{error}</div>}
        <Button className="w-full" size="lg" disabled={busy}>{busy ? 'Đang đăng nhập...' : 'Đăng nhập'}</Button>
        {!SPLIT && <a href="/" className="flex items-center justify-center gap-1 text-sm text-stone-400 mt-5 hover:text-stone-600"><ArrowLeft size={15} /> Về trang chủ</a>}
      </form>
    </div>
  )
}

export function NotConfigured() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="bg-white rounded-2xl shadow-lift p-8 max-w-lg">
        <h1 className="text-xl font-bold mb-3">Chưa kết nối database</h1>
        {SPLIT ? (
          <ol className="list-decimal ml-5 space-y-2 text-stone-600">
            <li>Vào repo trên GitHub → <b>Settings → Secrets and variables → Actions</b>.</li>
            <li>Thêm <code className="bg-stone-100 px-1">VITE_SUPABASE_URL</code> và <code className="bg-stone-100 px-1">VITE_SUPABASE_ANON_KEY</code> (Supabase → Project Settings → API) vào mục <b>New repository secret</b>.</li>
            <li>Vào tab <b>Actions</b> → chạy lại <b>Deploy GitHub Pages</b>. Chạy trên máy thì điền 2 dòng đó vào file <code className="bg-stone-100 px-1">.env.local</code>.</li>
          </ol>
        ) : (
        <ol className="list-decimal ml-5 space-y-2 text-stone-600">
          <li>Mở file <code className="bg-stone-100 px-1">demo/.env.local</code>.</li>
          <li>Muốn test trên máy: đặt <code className="bg-stone-100 px-1">VITE_DATA_MODE=local</code>.</li>
          <li>Muốn dùng Supabase thật: điền <b>Project URL</b> và <b>anon / publishable key</b>.</li>
          <li>Tắt và chạy lại <code className="bg-stone-100 px-1">CHAY-DEMO.bat</code>.</li>
        </ol>
        )}
        <p className="text-sm text-stone-400 mt-4">Xem chi tiết trong file {SPLIT ? 'README.md' : 'HUONG-DAN.md'}</p>
      </div>
    </div>
  )
}
