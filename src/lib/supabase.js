import { createClient } from '@supabase/supabase-js'
import { APP } from './app'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// Bản đưa lên mạng: luôn dùng Supabase (không có database test trên máy)
export const isLocal = false

export const configured = Boolean(url && key && !url.includes('xxxxxxxx'))

// Chỉ dùng anon/publishable key ở frontend. Quyền thật sự do RLS trong database quyết định.
export const supabase = configured
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'cafeqt-' + APP } })
  : null

export async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data
}

export async function must(query) {
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data
}
