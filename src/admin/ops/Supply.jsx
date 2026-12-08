import { useCallback, useEffect, useState } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { must, rpc, supabase } from '../../lib/supabase'
import { dt, packs, qty } from '../../lib/format'
import { Badge, Button, Card, Chips, Empty, Modal, Spinner, Stepper, useAction } from '../../components/ui'
import { REQ_STATUS } from '../../lib/constants'

// Luồng: chi nhánh gửi phiếu -> admin bấm "Duyệt & giao" (sửa số nếu cần) -> chi nhánh kiểm & bấm "Đã nhận"
export default function Supply({ branches, alertTick, refreshAlerts }) {
  const [data, setData] = useState(null)
  const [shipFor, setShipFor] = useState(null) // { request?, branch_id, items }
  const [showAll, setShowAll] = useState(false)
  const [run] = useAction()

  const load = useCallback(async () => {
    const [ings, reqs, ships, inv, settings] = await Promise.all([
      must(supabase.from('ingredients').select('*').order('name')),
      must(supabase.from('supply_requests').select('*, supply_request_items(*)').order('created_at', { ascending: false }).limit(60)),
      must(supabase.from('shipments').select('*, shipment_items(*)').order('shipped_at', { ascending: false }).limit(60)),
      must(supabase.from('inventory').select('*')),
      must(supabase.from('app_settings').select('overdue_hours').single()),
    ])
    setData({ ings, reqs, ships, inv, hours: settings.overdue_hours })
  }, [])
  useEffect(() => { run(load) }, [load, run, alertTick])

  if (!data) return <Spinner />
  const ing = Object.fromEntries(data.ings.map((i) => [i.id, i]))
  const br = (id) => branches.find((b) => b.id === id)
  const pending = data.reqs.filter((r) => r.status === 'pending')
  const ships = showAll ? data.ships : data.ships.slice(0, 8)

  const reject = (r) => {
    const note = prompt('Lý do từ chối?')
    if (note === null) return
    run(async () => { await rpc('reject_supply_request', { p_request: r.id, p_note: note }); await load(); refreshAlerts() }, 'Đã từ chối phiếu')
  }
  const approve = (r) => setShipFor({ request: r, branch_id: r.branch_id, items: r.supply_request_items.map((it) => ({ ingredient_id: it.ingredient_id, packs: Number(it.quantity) / Number(ing[it.ingredient_id].pack_size) })) })

  return (
    <div className="space-y-4">
      <Card title={`Phiếu chờ duyệt (${pending.length})`}
        actions={<Button size="sm" variant="secondary" icon={Plus} onClick={() => setShipFor({ branch_id: branches[0]?.id, items: [] })}>Giao hàng</Button>}>
        {pending.length === 0 ? <Empty icon={Check}>Không có phiếu chờ duyệt</Empty> : (
          <div className="space-y-3">
            {pending.map((r) => (
              <div key={r.id} className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3">
                <div className="flex items-center gap-2 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: br(r.branch_id)?.color }} />{br(r.branch_id)?.name}
                  <span className="ml-auto text-xs font-normal text-stone-500">{dt(r.created_at)}</span>
                </div>
                <ul className="text-sm mt-2 space-y-0.5">
                  {r.supply_request_items.map((it) => <li key={it.id} className="flex justify-between"><span>{ing[it.ingredient_id]?.name}</span><b>{packs(it.quantity, ing[it.ingredient_id])}</b></li>)}
                </ul>
                {r.note && <div className="text-sm text-stone-500 mt-1">“{r.note}”</div>}
                <div className="grid grid-cols-[auto_1fr] gap-2 mt-3">
                  <Button variant="secondary" icon={X} onClick={() => reject(r)}>Từ chối</Button>
                  <Button icon={Check} onClick={() => approve(r)}>Duyệt & giao</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Phiếu giao gần đây">
        {data.ships.length === 0 ? <Empty /> : (
          <div className="divide-y divide-bean-100">
            {ships.map((s) => {
              const age = (Date.now() - new Date(s.shipped_at)) / 36e5
              const bad = s.shipment_items.some((it) => it.quantity_received !== null && Number(it.quantity_received) !== Number(it.quantity_sent))
              return (
                <details key={s.id} className="py-2.5 group">
                  <summary className="flex items-center gap-2 cursor-pointer list-none">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: br(s.branch_id)?.color }} />
                    <div className="mr-auto min-w-0">
                      <div className="font-semibold text-sm">{br(s.branch_id)?.name} · {s.shipment_items.length} mặt hàng</div>
                      <div className="text-xs text-stone-500">Gửi {dt(s.shipped_at)}{s.received_at ? ` · nhận ${dt(s.received_at)}` : ''}</div>
                    </div>
                    {s.status === 'shipped'
                      ? (age > data.hours ? <Badge tone="red">Quá {data.hours}h</Badge> : <Badge tone="blue">Đang giao</Badge>)
                      : bad ? <Badge tone="red">Nhận lệch</Badge> : <Badge tone={REQ_STATUS[s.status][1]}>{REQ_STATUS[s.status][0]}</Badge>}
                  </summary>
                  <div className="mt-2 ml-4 text-sm space-y-0.5">
                    {s.shipment_items.map((it) => {
                      const g = ing[it.ingredient_id]
                      const diff = it.quantity_received !== null && Number(it.quantity_received) !== Number(it.quantity_sent)
                      return (
                        <div key={it.id} className={`flex justify-between ${diff ? 'text-rose-600 font-medium' : ''}`}>
                          <span>{g?.name}</span>
                          <span>{qty(it.quantity_sent, g?.unit)}{it.quantity_received !== null && diff && <> → nhận {qty(it.quantity_received, g?.unit)}</>}</span>
                        </div>
                      )
                    })}
                    {s.receive_note && <div className="text-stone-500">CN ghi chú: {s.receive_note}</div>}
                  </div>
                </details>
              )
            })}
          </div>
        )}
        {data.ships.length > 8 && !showAll && <button className="mt-2 text-sm font-semibold text-crema" onClick={() => setShowAll(true)}>Xem thêm {data.ships.length - 8} phiếu</button>}
      </Card>

      <ShipModal draft={shipFor} onClose={() => setShipFor(null)} ings={data.ings} inv={data.inv} branches={branches}
        onDone={async () => { setShipFor(null); await load(); refreshAlerts() }} />
    </div>
  )
}

// Phiếu giao: chọn chi nhánh (nút) -> mỗi dòng 1 nguyên liệu với nút - / + -> Gửi
export function ShipModal({ draft, onClose, ings, inv, branches, onDone }) {
  const [branchId, setBranchId] = useState('')
  const [items, setItems] = useState([])
  const [note, setNote] = useState('')
  const [adding, setAdding] = useState(false)
  const [run, busy] = useAction()
  useEffect(() => {
    if (!draft) return
    setBranchId(draft.branch_id ?? ''); setItems(draft.items); setNote(''); setAdding(!draft.items.length)
  }, [draft])
  if (!draft) return null
  const ing = Object.fromEntries(ings.map((i) => [i.id, i]))
  const stock = (id) => Number(inv.find((x) => x.branch_id === branchId && x.ingredient_id === id)?.quantity ?? 0)
  const setPacks = (id, v) => setItems((a) => (v > 0 ? a.map((x) => (x.ingredient_id === id ? { ...x, packs: v } : x)) : a.filter((x) => x.ingredient_id !== id)))
  const add = (id) => { setItems((a) => (a.some((x) => x.ingredient_id === id) ? a : [...a, { ingredient_id: id, packs: 1 }])) }
  const list = items.filter((x) => Number(x.packs) > 0)
  const submit = () => run(async () => {
    if (!list.length) throw new Error('Chưa có mặt hàng nào')
    await rpc('ship_supply', {
      p_branch: branchId, p_request: draft.request?.id ?? null, p_note: note || null,
      p_items: list.map((x) => ({ ingredient_id: x.ingredient_id, quantity: Number(x.packs) * Number(ing[x.ingredient_id].pack_size) })),
    })
    await onDone()
  }, 'Đã gửi phiếu giao – chi nhánh sẽ kiểm và xác nhận')
  const rest = ings.filter((g) => g.active !== false && !items.some((x) => x.ingredient_id === g.id))

  return (
    <Modal open onClose={onClose} title={draft.request ? 'Duyệt & giao hàng' : 'Giao hàng cho chi nhánh'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button disabled={busy || !branchId || !list.length} onClick={submit}>Gửi {list.length} mặt hàng</Button></>}>
      {draft.request
        ? <div className="font-semibold mb-3">Giao tới: {branches.find((b) => b.id === branchId)?.name}</div>
        : <Chips className="mb-4" value={branchId} onChange={setBranchId} options={branches.map((b) => ({ value: b.id, label: b.name, color: b.color }))} />}
      {draft.request?.note && <p className="text-sm text-stone-500 mb-2">Chi nhánh ghi chú: “{draft.request.note}”</p>}

      <div className="divide-y divide-bean-100">
        {items.map((x) => {
          const g = ing[x.ingredient_id]
          return (
            <div key={x.ingredient_id} className="py-2.5 flex items-center gap-2">
              <div className="mr-auto min-w-0">
                <div className="font-semibold truncate">{g?.name}</div>
                <div className="text-xs text-stone-500">CN đang có {qty(stock(g.id), g.unit)} · giao {qty(Number(x.packs) * g.pack_size, g.unit)}</div>
              </div>
              <Stepper value={Number(x.packs)} onChange={(v) => setPacks(x.ingredient_id, v)} unit={g?.pack_name} step={Number(x.packs) % 1 ? 0.5 : 1} />
            </div>
          )
        })}
      </div>

      {adding ? (
        <div className="mt-3">
          <div className="text-sm font-semibold text-bean-800 mb-1.5">Bấm để thêm nguyên liệu</div>
          <div className="flex flex-wrap gap-1.5">
            {rest.map((g) => <button key={g.id} type="button" onClick={() => add(g.id)} className="px-3 py-2 rounded-xl text-sm font-semibold border border-dashed border-bean-300 text-bean-700">+ {g.name}</button>)}
          </div>
        </div>
      ) : <button type="button" className="mt-2 text-sm font-semibold text-crema" onClick={() => setAdding(true)}>+ Thêm nguyên liệu khác</button>}

      <input className="w-full mt-4" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú cho chi nhánh (không bắt buộc)" />
      <p className="text-xs text-stone-400 mt-2">Kho chi nhánh chỉ được cộng khi chi nhánh bấm "Đã nhận".</p>
    </Modal>
  )
}
