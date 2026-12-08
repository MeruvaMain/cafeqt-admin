import { useCallback, useEffect, useState } from 'react'
import { ChevronRight, Plus } from 'lucide-react'
import { must, supabase } from '../../lib/supabase'
import { num, packs, qty, vnd } from '../../lib/format'
import { Badge, Button, Chips, Field, Modal, MoneyInput, NumberInput, Spinner, useAction } from '../../components/ui'

export default function Ingredients() {
  const [data, setData] = useState(null)
  const [edit, setEdit] = useState(null)
  const [run] = useAction()

  const load = useCallback(async () => {
    const [ings, costs] = await Promise.all([
      must(supabase.from('ingredients').select('*').order('name')),
      must(supabase.from('ingredient_costs').select('*')),
    ])
    setData({ ings, costs })
  }, [])
  useEffect(() => { run(load) }, [load, run])
  if (!data) return <Spinner />

  const costOf = (id) => Number(data.costs.find((c) => c.ingredient_id === id)?.cost_per_unit ?? 0)

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <p className="text-sm text-stone-500 mr-auto">Bấm vào nguyên liệu để sửa quy cách, giá nhập, mức báo sắp hết.</p>
        <Button icon={Plus} onClick={() => setEdit({ name: '', unit: 'g', pack_name: 'túi', pack_size: 1000, min_stock: 0, active: true, packPrice: '' })}>Thêm</Button>
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
        {data.ings.map((i) => (
          <button key={i.id} onClick={() => setEdit({ ...i, packPrice: Math.round(costOf(i.id) * i.pack_size) })}
            className={`min-w-0 text-left bg-white rounded-2xl border border-bean-100 shadow-soft p-3.5 flex items-center gap-3 active:scale-[.99] transition ${i.active ? '' : 'opacity-50'}`}>
            <div className="mr-auto min-w-0">
              <div className="font-semibold text-bean-900">{i.name} {!i.active && <Badge>Ngưng dùng</Badge>}</div>
              <div className="text-sm"><b className="num">{vnd(costOf(i.id) * i.pack_size)}</b><span className="text-stone-500"> / {i.pack_name} {num(i.pack_size)}{i.unit}</span></div>
              <div className="text-xs text-stone-400">Báo sắp hết dưới {packs(i.min_stock, i)} ({qty(i.min_stock, i.unit)})</div>
            </div>
            <ChevronRight className="text-stone-300 shrink-0" />
          </button>
        ))}
      </div>
      <IngModal item={edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await load() }} />
    </div>
  )
}

function IngModal({ item, onClose, onSaved }) {
  const [f, setF] = useState(null)
  const [run, busy] = useAction()
  useEffect(() => setF(item), [item])
  if (!item || !f) return null
  const set = (k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })) }
  const size = Number(f.pack_size) || 0
  const pn = f.pack_name || 'túi'
  const save = () => run(async () => {
    if (!f.name.trim()) throw new Error('Nhập tên nguyên liệu')
    if (!(size > 0)) throw new Error('Quy cách phải lớn hơn 0')
    const row = { name: f.name.trim(), unit: f.unit, pack_name: pn, pack_size: size, min_stock: Number(f.min_stock) || 0, active: !!f.active }
    let id = f.id
    if (id) await must(supabase.from('ingredients').update(row).eq('id', id))
    else id = (await must(supabase.from('ingredients').insert(row).select('id').single())).id
    await must(supabase.from('ingredient_costs').upsert({ ingredient_id: id, cost_per_unit: (Number(f.packPrice) || 0) / size, updated_at: new Date().toISOString() }))
    await onSaved()
  }, 'Đã lưu nguyên liệu')
  return (
    <Modal open onClose={onClose} title={f.id ? 'Sửa nguyên liệu' : 'Thêm nguyên liệu'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button disabled={busy} onClick={save}>Lưu</Button></>}>
      <Field label="Tên"><input className="w-full" value={f.name} onChange={set('name')} placeholder="VD: Cà phê bột" /></Field>
      <div className="text-sm font-semibold text-bean-800 mb-1.5">Đơn vị đo khi pha</div>
      <Chips className="mb-3" value={f.unit} onChange={(v) => setF((x) => ({ ...x, unit: v }))} options={[{ value: 'g', label: 'gam (g)' }, { value: 'ml', label: 'ml' }, { value: 'cái', label: 'cái' }]} />
      <div className="text-sm font-semibold text-bean-800 mb-1.5">Quy cách khi mua</div>
      <div className="flex items-center gap-2 mb-3">
        <span>1</span>
        <input className="w-24" value={f.pack_name} onChange={set('pack_name')} placeholder="túi" />
        <span>=</span>
        <NumberInput decimals className="w-24 text-right" value={f.pack_size} onChange={(v) => setF((x) => ({ ...x, pack_size: v }))} />
        <span className="text-stone-500">{f.unit}</span>
      </div>
      <Field label={`Giá nhập 1 ${pn}`} hint={size > 0 && f.packPrice ? `= ${num(Number(f.packPrice) / size, 2)}đ / ${f.unit}` : ''}>
        <MoneyInput value={f.packPrice} onChange={(v) => setF((x) => ({ ...x, packPrice: v }))} />
      </Field>
      <Field label={`Báo sắp hết khi mỗi chi nhánh còn dưới (${pn})`} hint={`= ${num(Number(f.min_stock) || 0)} ${f.unit}`}>
        <NumberInput decimals className="w-32 text-right" value={size > 0 ? +((Number(f.min_stock) || 0) / size).toFixed(2) : 0}
          onChange={(v) => { const n = Number(v) || 0; setF((x) => ({ ...x, min_stock: n * (Number(x.pack_size) || 1) })) }} />
      </Field>
      <label className="flex items-center gap-2"><input type="checkbox" className="w-5 h-5" checked={!!f.active} onChange={(e) => { const v = e.target.checked; setF((x) => ({ ...x, active: v })) }} /> Đang sử dụng</label>
    </Modal>
  )
}
