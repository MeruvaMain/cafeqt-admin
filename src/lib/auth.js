import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Theo dõi phiên đăng nhập + hồ sơ (role, chi nhánh). Phiên được Supabase lưu lại nên F5 không mất đăng nhập.
export function useAuth() {
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(undefined)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = session?.user?.id
  useEffect(() => {
    if (session === undefined) return
    if (!uid) { setProfile(null); return }
    setProfile(undefined)
    supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
      .then(({ data }) => setProfile(data ?? null))
  }, [uid, session === undefined])

  const loading = session === undefined || (session && profile === undefined)
  return { session, profile, loading, signOut: () => supabase.auth.signOut() }
}
