import { useCallback, useEffect, useState } from 'react'
import { Ban, Check, ReceiptText, X } from 'lucide-react'
import { must, rpc, supabase } from '../../lib/supabase'
import { dt, startOfDay, addDays, vnd, ymd } from '../../lib/format'
import { Badge, Button, Card, Empty, Field, Modal, Segmented, Spinner, useAction } from '../../components/ui'

// order_items: chỉ chọn các cột được cấp quyền (giá vốn unit_cost bị ẩn với mọi tài khoản web)
const COLS = 'id,branch_id,bill_no,status,total,payment_method,created_at,paid_at,cancel_status,cancel_reason,cancel_requested_at,cancel_admin_note,cancel_resolved_at,order_items(id,name,unit_price,quantity)'

export default function Bills({ branches, alertTick, refreshAlerts }) {
  const [requests, setRequests] = useState(null)
  const [list, setList] = useState(null)
  const [branch, setBranch] = useState('')
  const [day, setDay] = useState(() => ymd(new Date()))
  const [status, setStatus] = useState('all')
  const [deciding, setDeciding] = useState(null)
  const [run] = useAction()
  const bById = Object.fromEntries(branches.map((b) => [b.id, b]))

  const loadRequests = useCallback(async () => {
    setRequests(await must(supabase.from('orders').select(COLS).eq('cancel_status', 'requested').order('cancel_requested_at')))
  }, [])
  const loadList = useCallback(async () => {
    const from = startOfDay(new Date(day + 'T00:00:00'))
    let q = supabase.from('orders').select(COLS).gte('created_at', from.toISOString()).lt('created_at', addDays(from, 1).toISOString()).order('created_at', { ascending: false }).limit(300)
    if (branch) q = q.eq('branch_id', branch)
    if (status === 'cancel') q = q.in('cancel_status', ['approved', 'rejected', 'requested'])
    else if (status !== 'all') q = q.eq('status', status)
    setList(await must(q))
  }, [branch, day, status])
  useEffect(() => { run(loadRequests) }, [loadRequests, run, alertTick])
  useEffect(() => { run(loadList) }, [loadList, run, alertTick])

  const paid = list?.filter((b) => b.status === 'paid') ?? []

  return (
    <div className="space-y-5">
      <Card title={`Yêu cầu hủy bill chờ duyệt (${requests?.length ?? 0})`} icon={Ban}>
        {!requests ? <Spinner /> : requests.length === 0 ? <Empty icon={Check}>Không có yêu cầu hủy nào đang chờ</Empty> : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {requests.map((b) => (
              <div key={b.id} className="rounded-2xl border border-amber-200 bg-amber-50/40 p-3">
                <MiniReceipt b={b} branch={bById[b.branch_id]} />
                <div className="mt-3 text-sm">
                  <div className="text-xs text-stone-500">Lý do của chi nhánh · {dt(b.cancel_requested_at)}</div>
                  <div className="font-semibold text-bean-900">“{b.cancel_reason}”</div>
                  {b.status === 'paid' && <div className="text-xs text-rose-700 mt-1">Bill đã thu tiền – duyệt hủy sẽ trừ doanh thu và hoàn lại nguyên liệu vào kho.</div>}
                </div>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <Button variant="secondary" icon={X} onClick={() => setDeciding({ b, approve: false })}>Từ chối</Button>
                  <Button variant="danger" icon={Check} onClick={() => setDeciding({ b, approve: true })}>Duyệt hủy</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Tra cứu bill" icon={ReceiptText} actions={<>
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        <select value={branch} onChange={(e) => setBranch(e.target.value)}>
          <option value="">Mọi chi nhánh</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <Segmented value={status} onChange={setStatus} options={[{ value: 'all', label: 'Tất cả' }, { value: 'paid', label: 'Đã TT' }, { value: 'open', label: 'Chưa TT' }, { value: 'cancel', label: 'Hủy' }]} />
      </>}>
        {!list ? <Spinner /> : list.length === 0 ? <Empty>Không có bill</Empty> : (
          <>
            <div className="text-sm text-stone-500 mb-3">{list.length} bill · đã thu <b className="text-bean-900">{vnd(paid.reduce((s, b) => s + Number(b.total), 0))}</b> ({paid.length} bill)</div>
            <div className="divide-y divide-bean-100">
              {list.map((b) => (
                <div key={b.id} className="py-2.5 flex items-center gap-3">
                  <span className="w-1.5 self-stretch rounded-full" style={{ background: bById[b.branch_id]?.color }} />
                  <div className="mr-auto min-w-0">
                    <div className="text-sm"><b>#{b.bill_no}</b> <span className="text-stone-500">· {bById[b.branch_id]?.name} · {dt(b.created_at)}</span></div>
                    <div className="text-xs text-stone-600 truncate">{b.order_items.map((i) => `${i.name} ×${i.quantity}`).join(', ') || <i className="text-stone-400">chưa có món</i>}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num font-semibold text-sm">{vnd(b.total)}</div>
                    <BillBadge b={b} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      <DecideModal d={deciding} onClose={() => setDeciding(null)} onDone={async () => { setDeciding(null); await Promise.all([loadRequests(), loadList()]); refreshAlerts() }} />
    </div>
  )
}

export const BillBadge = ({ b }) =>
  b.cancel_status === 'requested' ? <Badge tone="amber">Chờ duyệt hủy</Badge>
    : b.status === 'cancelled' ? <Badge tone="red">Đã hủy</Badge>
    : b.status === 'paid' ? <Badge tone="green">Đã TT{b.cancel_status === 'rejected' ? ' · từ chối hủy' : ''}</Badge>
    : b.order_items?.length === 0 ? <Badge>Bill trắng</Badge> : <Badge tone="amber">Chưa TT</Badge>

function MiniReceipt({ b, branch }) {
  return (
    <div className="receipt rounded-t-lg px-4 pt-4 pb-3 text-[13px]">
      <div className="flex justify-between items-baseline">
        <b className="text-bean-900">#{String(b.bill_no).padStart(3, '0')}</b>
        <span className="text-xs text-stone-500">{dt(b.created_at)}</span>
      </div>
      <div className="text-xs text-stone-500 flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: branch?.color }} />{branch?.name}</div>
      <div className="dash my-2" />
      {b.order_items.length === 0 ? <div className="text-stone-400 text-xs text-center py-2">Bill trống</div> : b.order_items.map((i) => (
        <div key={i.id} className="flex justify-between"><span>{i.name} ×{i.quantity}</span><span className="num">{vnd(i.unit_price * i.quantity)}</span></div>
      ))}
      <div className="dash my-2" />
      <div className="flex justify-between font-bold"><span>Tổng</span><span className="num">{vnd(b.total)}</span></div>
      <div className="text-xs text-stone-500 mt-1">{b.status === 'paid' ? `Đã thanh toán · ${b.payment_method === 'cash' ? 'tiền mặt' : 'chuyển khoản'}` : 'Chưa thanh toán'}</div>
    </div>
  )
}

function DecideModal({ d, onClose, onDone }) {
  const [note, setNote] = useState('')
  const [run, busy] = useAction()
  useEffect(() => setNote(''), [d])
  if (!d) return null
  const submit = () => run(async () => {
    await rpc('resolve_bill_cancel', { p_bill: d.b.id, p_approve: d.approve, p_note: note || null })
    await onDone()
  }, d.approve ? 'Đã duyệt hủy bill' : 'Đã từ chối yêu cầu hủy')
  return (
    <Modal open onClose={onClose} title={`${d.approve ? 'Duyệt hủy' : 'Từ chối hủy'} bill #${d.b.bill_no}`}
      footer={<><Button variant="secondary" onClick={onClose}>Thôi</Button><Button variant={d.approve ? 'danger' : 'primary'} disabled={busy} onClick={submit}>{d.approve ? 'Duyệt hủy' : 'Từ chối'}</Button></>}>
      <p className="text-sm text-stone-600 mb-3">
        {d.approve
          ? <>Bill chuyển sang <b>Đã hủy</b> (vẫn lưu lại để đối chiếu, không bị xóa).{d.b.status === 'paid' && <> Doanh thu {vnd(d.b.total)} bị trừ và nguyên liệu được cộng lại vào kho.</>}</>
          : <>Bill giữ nguyên. Chi nhánh sẽ thấy ghi chú của bạn.</>}
      </p>
      <Field label="Ghi chú gửi chi nhánh"><textarea className="w-full" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  )
}
