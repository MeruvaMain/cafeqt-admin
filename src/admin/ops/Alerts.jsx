import { useCallback, useEffect, useState } from 'react'
import { must, supabase } from '../../lib/supabase'
import { dt } from '../../lib/format'
import { Badge, Button, Card, Empty, Modal, Segmented, Spinner, useAction } from '../../components/ui'

export const SEVERITY = { critical: ['■ Nghiêm trọng', 'red'], warning: ['▲ Chú ý', 'amber'], info: ['● Thông tin', 'blue'] }
export const ALERT_TYPES = {
  supply_request: 'Yêu cầu nguyên liệu',
  shipment_overdue: 'Giao quá hạn chưa nhận',
  receive_mismatch: 'Lệch số nhận hàng',
  recipe_variance: 'Hao hụt định lượng',
  stock_mismatch: 'Lệch tồn kho',
  negative_stock: 'Tồn âm',
  low_stock: 'Sắp hết hàng',
  cash_mismatch: 'Lệch tiền chốt ca',
  bill_cancel: 'Yêu cầu hủy bill',
}
const STATUS = { new: ['Mới', 'red'], in_progress: ['Đang xử lý', 'amber'], resolved: ['Đã xử lý', 'green'] }

export default function Alerts({ branches, alertTick, refreshAlerts, setTab }) {
  const [status, setStatus] = useState('open')
  const [branch, setBranch] = useState('')
  const [rows, setRows] = useState(null)
  const [resolving, setResolving] = useState(null)
  const [run] = useAction()

  const load = useCallback(async () => {
    let q = supabase.from('alerts').select('*').order('created_at', { ascending: false }).limit(200)
    if (status === 'open') q = q.neq('status', 'resolved'); else q = q.eq('status', 'resolved')
    if (branch) q = q.eq('branch_id', branch)
    setRows(await must(q))
  }, [status, branch])
  useEffect(() => { run(load) }, [load, run, alertTick])

  const setSt = (a, st, note) => run(async () => {
    await must(supabase.from('alerts').update({ status: st, resolution_note: note ?? a.resolution_note, updated_at: new Date().toISOString() }).eq('id', a.id))
    await load(); refreshAlerts()
  }, st === 'resolved' ? 'Đã đánh dấu xử lý xong' : 'Đã cập nhật')

  const bname = (id) => branches.find((b) => b.id === id)?.name ?? 'Toàn chuỗi'
  const counts = rows ? Object.entries(SEVERITY).map(([k, v]) => [v[0], rows.filter((r) => r.severity === k).length]) : []

  return (
    <Card title="Trung tâm cảnh báo" actions={<>
      <Segmented value={status} onChange={setStatus} options={[{ value: 'open', label: 'Chưa xử lý' }, { value: 'resolved', label: 'Đã xử lý' }]} />
      <select value={branch} onChange={(e) => setBranch(e.target.value)}>
        <option value="">Mọi chi nhánh</option>
        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </>}>
      {!rows ? <Spinner /> : rows.length === 0 ? <Empty>Không có cảnh báo</Empty> : (
        <>
          <div className="flex gap-3 flex-wrap text-sm text-stone-500 mb-3">{counts.map(([l, c]) => <span key={l}>{l}: <b>{c}</b></span>)}</div>
          <div className="space-y-2">
            {rows.map((a) => (
              <div key={a.id} className={`border border-bean-100 rounded-2xl p-3 sm:p-4 flex flex-wrap gap-3 items-start ${a.status === 'new' ? 'bg-white shadow-soft' : 'bg-bean-50/60'}`}>
                <div className="flex-1 min-w-56">
                  <div className="flex gap-1.5 mb-1"><Badge tone={SEVERITY[a.severity][1]}>{SEVERITY[a.severity][0]}</Badge>{a.status !== 'new' && <Badge tone={STATUS[a.status][1]}>{STATUS[a.status][0]}</Badge>}</div>
                  <div className="font-medium">{a.title}</div>
                  {a.detail && <div className="text-sm text-stone-600">{a.detail}</div>}
                  <div className="text-xs text-stone-400 mt-1">{ALERT_TYPES[a.type] ?? a.type} · {bname(a.branch_id)} · {dt(a.created_at)}</div>
                  {a.resolution_note && <div className="text-sm text-emerald-700 mt-1">✓ {a.resolution_note}</div>}
                </div>
                <div className="flex gap-2 flex-wrap w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none">
                  {(a.type === 'supply_request' || a.type === 'shipment_overdue' || a.type === 'receive_mismatch') && a.status !== 'resolved' && (
                    <Button size="sm" variant="secondary" onClick={() => setTab('supply')}>Mở phiếu</Button>
                  )}
                  {a.type === 'bill_cancel' && a.status !== 'resolved' && (
                    <Button size="sm" variant="accent" onClick={() => setTab('bills')}>Mở duyệt hủy</Button>
                  )}
                  {a.status !== 'resolved' && <Button size="sm" variant="success" onClick={() => setResolving(a)}>Đã xử lý</Button>}
                  {a.status === 'resolved' && <Button size="sm" variant="ghost" onClick={() => setSt(a, 'new')}>Mở lại</Button>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      <ResolveModal alert={resolving} onClose={() => setResolving(null)} onSave={(note) => { setSt(resolving, 'resolved', note); setResolving(null) }} />
    </Card>
  )
}

function ResolveModal({ alert, onClose, onSave }) {
  const [note, setNote] = useState('')
  useEffect(() => setNote(''), [alert])
  if (!alert) return null
  return (
    <Modal open onClose={onClose} title="Đánh dấu đã xử lý"
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button variant="success" onClick={() => onSave(note || 'Đã xử lý')}>Lưu</Button></>}>
      <div className="font-medium mb-2">{alert.title}</div>
      <textarea className="w-full" rows={3} placeholder="Cách xử lý / nguyên nhân (VD: nhân viên pha dư sữa, đã nhắc nhở)" value={note} onChange={(e) => setNote(e.target.value)} />
    </Modal>
  )
}
