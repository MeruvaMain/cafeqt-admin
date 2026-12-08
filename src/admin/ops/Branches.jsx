import { useCallback, useEffect, useState } from 'react'
import { isLocal, must, supabase } from '../../lib/supabase'
import { Badge, Button, Card, Field, Modal, MoneyInput, NumberInput, Segmented, Spinner, useAction } from '../../components/ui'
import { METRICS } from '../health'

export default function Branches({ branches, reloadBranches }) {
  const [profiles, setProfiles] = useState(null)
  const [extra, setExtra] = useState([])
  const [settings, setSettings] = useState(null)
  const [edit, setEdit] = useState(null)
  const [run, busy] = useAction()

  const load = useCallback(async () => {
    const [p, s, pb] = await Promise.all([
      must(supabase.from('profiles').select('*').neq('role', 'pos').order('created_at')),
      must(supabase.from('app_settings').select('*').single()),
      must(supabase.from('profile_branches').select('*')),
    ])
    setProfiles(p); setExtra(pb); setSettings({ ...s, variance_pct: Number(s.variance_threshold) * 100 })
  }, [])
  useEffect(() => { run(load) }, [load, run])
  if (!profiles || !settings) return <Spinner />

  const updProfile = (id, patch) => run(async () => {
    await must(supabase.from('profiles').update(patch).eq('id', id)); await load()
  }, 'Đã cập nhật tài khoản')

  // Bật/tắt quyền 1 chi nhánh cho nhân viên: chi nhánh đầu tiên = chi nhánh chính, các chi nhánh sau lưu ở profile_branches
  const toggleBranch = (p, bid) => run(async () => {
    const extras = extra.filter((x) => x.profile_id === p.id).map((x) => x.branch_id)
    if (p.branch_id === bid) {
      const next = extras[0] ?? null
      await must(supabase.from('profiles').update({ branch_id: next }).eq('id', p.id))
      if (next) await must(supabase.from('profile_branches').delete().eq('profile_id', p.id).eq('branch_id', next))
    } else if (extras.includes(bid)) {
      await must(supabase.from('profile_branches').delete().eq('profile_id', p.id).eq('branch_id', bid))
    } else if (!p.branch_id) {
      await must(supabase.from('profiles').update({ branch_id: bid }).eq('id', p.id))
    } else {
      await must(supabase.from('profile_branches').insert({ profile_id: p.id, branch_id: bid }))
    }
    await load()
  }, 'Đã cập nhật quyền chi nhánh')

  const saveSettings = () => run(async () => {
    await must(supabase.from('app_settings').update({
      variance_threshold: Number(settings.variance_pct) / 100,
      overdue_hours: Number(settings.overdue_hours),
      cash_tolerance: Number(settings.cash_tolerance),
      health_weights: settings.health_weights,
      updated_at: new Date().toISOString(),
    }).eq('id', 1))
  }, 'Đã lưu cài đặt')

  return (
    <div className="grid xl:grid-cols-2 gap-4 items-start">
      <Card title="Chi nhánh" actions={<Button size="sm" onClick={() => setEdit({ name: '', street: '', address: '', opened_on: '', active: true })}>+ Thêm chi nhánh</Button>}>
        <div className="divide-y">
          {branches.map((b) => (
            <div key={b.id} className="py-2.5 flex items-center gap-3">
              <span className="w-3 h-3 rounded-full" style={{ background: b.color }} />
              <div className="flex-1">
                <div className="font-medium">{b.name} {!b.active && <Badge>Tạm đóng</Badge>}</div>
                <div className="text-sm text-stone-500">{[b.street && `Đường ${b.street}`, b.address, b.opened_on && `mở ${new Date(b.opened_on).toLocaleDateString('vi-VN')}`].filter(Boolean).join(' · ') || 'Chưa có địa chỉ'}</div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setEdit(b)}>Sửa</Button>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Tài khoản & phân quyền" className="xl:col-span-2 xl:order-last">
        <p className="text-sm text-stone-500 mb-3">
          {isLocal
            ? <>Database test chỉ có 1 tài khoản admin. Máy bán hàng tự vào bằng tài khoản ẩn danh nên không cần tạo. Bấm tên chi nhánh để cho phép / bỏ quyền.</>
            : <>Thêm tài khoản ở <b>Supabase → Authentication → Users → Add user</b> (mật khẩu đặt ở đó, app không lưu). Bấm tên chi nhánh để cho phép / bỏ quyền.</>}
        </p>
        <div className="divide-y divide-bean-100">
          {profiles.map((p) => {
            const mine = [p.branch_id, ...extra.filter((x) => x.profile_id === p.id).map((x) => x.branch_id)].filter(Boolean)
            return (
              <div key={p.id} className="py-3">
                <div className="flex items-center gap-2 mb-2">
                  <div className="mr-auto min-w-0">
                    <div className="font-semibold truncate">{p.full_name || p.email}</div>
                    <div className="text-xs text-stone-400 truncate">{p.email}</div>
                  </div>
                  <Segmented value={p.role} onChange={(v) => v !== p.role && (v === 'admin' || confirm(`Hạ ${p.full_name || p.email} xuống Nhân viên? Nếu đây là tài khoản bạn đang dùng, bạn sẽ mất quyền vào trang quản trị.`)) && updProfile(p.id, { role: v })} options={[{ value: 'staff', label: 'Nhân viên' }, { value: 'admin', label: 'Admin' }]} />
                </div>
                {p.role === 'admin' ? <Badge tone="violet">Quản lý tất cả chi nhánh</Badge> : (
                  <div className="flex flex-wrap gap-1.5">
                    {branches.map((b) => {
                      const on = mine.includes(b.id)
                      return (
                        <button key={b.id} disabled={busy} onClick={() => toggleBranch(p, b.id)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${on ? 'text-white border-transparent' : 'border-bean-200 text-stone-500'}`}
                          style={on ? { background: b.color } : undefined}>
                          {on ? '✓ ' : '+ '}{b.name}{p.branch_id === b.id && mine.length > 1 ? ' (chính)' : ''}
                        </button>
                      )
                    })}
                    {!mine.length && <span className="text-xs text-rose-600 self-center">Chưa gán chi nhánh</span>}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </Card>

      <Card title="Cài đặt cảnh báo & điểm sức khỏe">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Field label="Hao hụt cho phép (%)"><NumberInput decimals className="w-full" value={settings.variance_pct} onChange={(v) => setSettings((s) => ({ ...s, variance_pct: v }))} /></Field>
          <Field label="Báo quá hạn nhận hàng sau (giờ)"><NumberInput className="w-full" value={settings.overdue_hours} onChange={(v) => setSettings((s) => ({ ...s, overdue_hours: v }))} /></Field>
          <Field label="Lệch tiền chốt ca cho phép"><MoneyInput value={settings.cash_tolerance} onChange={(v) => setSettings((s) => ({ ...s, cash_tolerance: v }))} /></Field>
        </div>
        <div className="text-sm font-medium text-stone-600 mb-2">Trọng số điểm sức khỏe (%)</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {METRICS.map((m) => (
            <Field key={m.key} label={m.label}>
              <NumberInput className="w-full" value={settings.health_weights[m.key] ?? 0}
                onChange={(v) => setSettings((s) => ({ ...s, health_weights: { ...s.health_weights, [m.key]: Number(v) || 0 } }))} />
            </Field>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Button disabled={busy} onClick={saveSettings}>Lưu cài đặt</Button>
          <span className="text-sm text-stone-500">Tổng trọng số: {Object.values(settings.health_weights).reduce((a, b) => a + Number(b), 0)}%</span>
        </div>
      </Card>

      <BranchModal item={edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await reloadBranches() }} />
    </div>
  )
}

function BranchModal({ item, onClose, onSaved }) {
  const [f, setF] = useState(null)
  const [run, busy] = useAction()
  useEffect(() => setF(item ? { ...item, opened_on: item.opened_on ?? '' } : null), [item])
  if (!item || !f) return null
  const set = (k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })) }
  const save = () => run(async () => {
    if (!f.name.trim()) throw new Error('Nhập tên chi nhánh')
    const row = { name: f.name.trim(), street: f.street || null, address: f.address || null, opened_on: f.opened_on || null, active: !!f.active }
    if (f.id) await must(supabase.from('branches').update(row).eq('id', f.id))
    else await must(supabase.from('branches').insert(row))
    await onSaved()
  }, 'Đã lưu chi nhánh')
  return (
    <Modal open onClose={onClose} title={f.id ? 'Sửa chi nhánh' : 'Thêm chi nhánh'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button disabled={busy} onClick={save}>Lưu</Button></>}>
      <Field label="Tên chi nhánh"><input className="w-full" value={f.name} onChange={set('name')} placeholder="CN Nguyễn Trãi" /></Field>
      <Field label="Tên đường"><input className="w-full" value={f.street ?? ''} onChange={set('street')} /></Field>
      <Field label="Địa chỉ"><input className="w-full" value={f.address ?? ''} onChange={set('address')} /></Field>
      <Field label="Ngày khai trương"><input type="date" className="w-full" value={f.opened_on} onChange={set('opened_on')} /></Field>
      <label className="flex items-center gap-2"><input type="checkbox" className="w-4 h-4" checked={!!f.active} onChange={(e) => { const v = e.target.checked; setF((x) => ({ ...x, active: v })) }} /> Đang hoạt động</label>
    </Modal>
  )
}
