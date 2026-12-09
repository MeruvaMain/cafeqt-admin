import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronRight, Plus, X } from 'lucide-react'
import { must, supabase } from '../../lib/supabase'
import { num, pct, vnd } from '../../lib/format'
import { Badge, Button, Chips, Field, Modal, MoneyInput, NumberInput, Segmented, Spinner, useAction } from '../../components/ui'

// Menu: danh sách món dạng thẻ, bấm vào là sửa. Tab "Theo chi nhánh": chọn chi nhánh -> bật/tắt món, giá riêng.
export default function Menu({ branches }) {
  const [data, setData] = useState(null)
  const [edit, setEdit] = useState(null)
  const [view, setView] = useState('items')
  const [cat, setCat] = useState('all')
  const [run] = useAction()

  const load = useCallback(async () => {
    const [cats, items, recipes, ings, costs, bm] = await Promise.all([
      must(supabase.from('categories').select('*').order('sort')),
      must(supabase.from('menu_items').select('*').order('name')),
      must(supabase.from('recipes').select('*')),
      must(supabase.from('ingredients').select('*').order('name')),
      must(supabase.from('ingredient_costs').select('*')),
      must(supabase.from('branch_menu').select('*')),
    ])
    setData({ cats, items, recipes, ings, costs, bm })
  }, [])
  useEffect(() => { run(load) }, [load, run])

  const enriched = useMemo(() => {
    if (!data) return []
    const cost = Object.fromEntries(data.costs.map((c) => [c.ingredient_id, Number(c.cost_per_unit)]))
    return data.items.map((m) => {
      const rec = data.recipes.filter((r) => r.menu_item_id === m.id)
      const c = rec.reduce((s, r) => s + Number(r.quantity) * (cost[r.ingredient_id] ?? 0), 0)
      return { ...m, recipe: rec, cost: c, margin: m.price ? (m.price - c) / m.price : 0 }
    })
  }, [data])

  if (!data) return <Spinner />
  const addCat = () => {
    const name = prompt('Tên danh mục mới?')
    if (!name) return
    run(async () => { await must(supabase.from('categories').insert({ name, sort: data.cats.length + 1 })); await load() }, 'Đã thêm danh mục')
  }
  const shown = enriched.filter((m) => cat === 'all' || m.category_id === cat)
  const ingName = (id) => data.ings.find((i) => i.id === id)

  return (
    <div className="space-y-3">
      <div className="flex gap-2 items-center">
        <Segmented value={view} onChange={setView} options={[{ value: 'items', label: 'Món' }, { value: 'branches', label: 'Theo chi nhánh' }]} />
        <Button className="ml-auto" icon={Plus} onClick={() => setEdit({ name: '', price: '', category_id: cat !== 'all' ? cat : data.cats[0]?.id ?? null, description: '', is_new: true, active: true, recipe: [] })}>Món mới</Button>
      </div>

      {view === 'items' ? (
        <>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {[{ id: 'all', name: 'Tất cả' }, ...data.cats].map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} className={`shrink-0 px-3.5 py-1.5 rounded-full text-sm font-semibold ${cat === c.id ? 'bg-bean-900 text-white' : 'bg-white border border-bean-100 text-bean-700'}`}>{c.name}</button>
            ))}
            <button onClick={addCat} className="shrink-0 px-3.5 py-1.5 rounded-full text-sm font-semibold border border-dashed border-bean-300 text-bean-600">+ Danh mục</button>
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {shown.map((m) => (
              <button key={m.id} onClick={() => setEdit({ ...m, recipe: m.recipe.map((r) => ({ ingredient_id: r.ingredient_id, quantity: r.quantity })) })}
                className={`min-w-0 text-left bg-white rounded-2xl border border-bean-100 shadow-soft p-3.5 flex items-center gap-3 active:scale-[.99] transition ${m.active ? '' : 'opacity-50'}`}>
                <div className="mr-auto min-w-0">
                  <div className="font-semibold text-bean-900 flex items-center gap-1.5 flex-wrap">{m.name}{m.is_new && <Badge tone="violet">MỚI</Badge>}{!m.active && <Badge>Ngưng bán</Badge>}</div>
                  <div className="text-sm mt-0.5"><b className="num">{vnd(m.price)}</b> <span className="text-stone-500">· vốn {vnd(m.cost)}</span> <span className={`font-semibold ${m.margin < 0.5 ? 'text-rose-600' : 'text-emerald-700'}`}>· lãi {pct(m.margin, 0)}</span></div>
                  <div className="text-xs text-stone-400 truncate">{m.recipe.map((r) => { const g = ingName(r.ingredient_id); return `${g?.name} ${num(r.quantity)}${g?.unit}` }).join(', ') || <span className="text-rose-500">Chưa có công thức</span>}</div>
                </div>
                <ChevronRight className="text-stone-300 shrink-0" />
              </button>
            ))}
          </div>
        </>
      ) : <BranchMenu branches={branches} items={enriched} bm={data.bm} reload={load} />}

      <ItemModal item={edit} data={data} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await load() }} />
    </div>
  )
}

function ItemModal({ item, data, onClose, onSaved }) {
  const [f, setF] = useState(null)
  const [run, busy] = useAction()
  useEffect(() => { setF(item ? { ...item } : null) }, [item])
  if (!item || !f) return null
  const ing = Object.fromEntries(data.ings.map((i) => [i.id, i]))
  const cost = Object.fromEntries(data.costs.map((c) => [c.ingredient_id, Number(c.cost_per_unit)]))
  const lines = f.recipe.filter((r) => r.ingredient_id && Number(r.quantity) > 0)
  const totalCost = lines.reduce((s, r) => s + Number(r.quantity) * (cost[r.ingredient_id] ?? 0), 0)
  const price = Number(f.price) || 0
  const upd = (id, v) => setF((x) => ({ ...x, recipe: x.recipe.map((r) => (r.ingredient_id === id ? { ...r, quantity: v } : r)) }))
  const del = (id) => setF((x) => ({ ...x, recipe: x.recipe.filter((r) => r.ingredient_id !== id) }))
  const add = (id) => setF((x) => ({ ...x, recipe: [...x.recipe, { ingredient_id: id, quantity: '' }] }))
  const rest = data.ings.filter((g) => g.active && !f.recipe.some((r) => r.ingredient_id === g.id))

  const save = () => run(async () => {
    if (!f.name.trim()) throw new Error('Nhập tên món')
    if (!price) throw new Error('Nhập giá bán')
    const row = { name: f.name.trim(), price, category_id: f.category_id || null, description: f.description || null, is_new: !!f.is_new, active: !!f.active }
    let id = f.id
    if (id) await must(supabase.from('menu_items').update(row).eq('id', id))
    else id = (await must(supabase.from('menu_items').insert(row).select('id').single())).id
    // Chỉ xóa dòng bị bỏ + ghi dòng thêm/sửa => lịch sử thao tác không bị ghi thừa khi công thức không đổi
    const old = await must(supabase.from('recipes').select('ingredient_id').eq('menu_item_id', id))
    const removed = old.map((r) => r.ingredient_id).filter((x) => !lines.some((l) => l.ingredient_id === x))
    if (removed.length) await must(supabase.from('recipes').delete().eq('menu_item_id', id).in('ingredient_id', removed))
    if (lines.length) await must(supabase.from('recipes').upsert(lines.map((l) => ({ menu_item_id: id, ingredient_id: l.ingredient_id, quantity: Number(l.quantity) })), { onConflict: 'menu_item_id,ingredient_id' }))
    await onSaved()
  }, 'Đã lưu món')

  return (
    <Modal open onClose={onClose} title={f.id ? 'Sửa món' : 'Món mới'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button disabled={busy} onClick={save}>Lưu</Button></>}>
      <Field label="Tên món"><input className="w-full" value={f.name} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, name: v })) }} placeholder="VD: Bạc xỉu" /></Field>
      <Field label="Giá bán"><MoneyInput value={f.price} onChange={(v) => setF((x) => ({ ...x, price: v }))} quick={[25000, 29000, 32000, 35000, 39000]} /></Field>
      <div className="text-sm font-semibold text-bean-800 mb-1.5">Danh mục</div>
      <Chips className="mb-4" value={f.category_id} onChange={(v) => setF((x) => ({ ...x, category_id: v }))} options={data.cats.map((c) => ({ value: c.id, label: c.name }))} />

      <div className="text-sm font-semibold text-bean-800 mb-1">Công thức cho 1 ly</div>
      <div className="divide-y divide-bean-100">
        {f.recipe.map((r) => {
          const g = ing[r.ingredient_id], q = Number(r.quantity)
          return (
            <div key={r.ingredient_id} className="py-2 flex items-center gap-2">
              <div className="mr-auto min-w-0">
                <div className="font-medium truncate">{g?.name}</div>
                {q > 0 && <div className="text-xs text-stone-500">{vnd(q * (cost[g.id] ?? 0))} · 1 {g.pack_name} pha ~{num(Math.floor(g.pack_size / q))} ly</div>}
              </div>
              <NumberInput decimals className="w-20 py-2 text-right" value={r.quantity} onChange={(v) => upd(r.ingredient_id, v)} placeholder="0" />
              <span className="text-xs text-stone-500 w-6">{g?.unit}</span>
              <button type="button" onClick={() => del(r.ingredient_id)} className="p-2 text-stone-400 hover:text-rose-600" aria-label="Bỏ"><X size={16} /></button>
            </div>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-1.5 mt-2 mb-4">
        {rest.map((g) => <button key={g.id} type="button" onClick={() => add(g.id)} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-dashed border-bean-300 text-bean-700">+ {g.name}</button>)}
      </div>

      <div className="grid grid-cols-3 gap-2 text-center mb-4">
        <div className="bg-bean-50 rounded-xl p-2.5"><div className="text-[11px] text-stone-500">Vốn / ly</div><div className="font-bold num">{vnd(totalCost)}</div></div>
        <div className="bg-bean-50 rounded-xl p-2.5"><div className="text-[11px] text-stone-500">Lãi / ly</div><div className="font-bold num">{vnd(price - totalCost)}</div></div>
        <div className="bg-bean-50 rounded-xl p-2.5"><div className="text-[11px] text-stone-500">Biên lãi</div><div className={`font-bold num ${price && 1 - totalCost / price < 0.5 ? 'text-rose-600' : 'text-emerald-700'}`}>{pct(price ? 1 - totalCost / price : 0, 0)}</div></div>
      </div>
      <div className="flex gap-5 flex-wrap">
        <label className="flex items-center gap-2"><input type="checkbox" className="w-5 h-5" checked={!!f.active} onChange={(e) => { const v = e.target.checked; setF((x) => ({ ...x, active: v })) }} /> Đang bán</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="w-5 h-5" checked={!!f.is_new} onChange={(e) => { const v = e.target.checked; setF((x) => ({ ...x, is_new: v })) }} /> Gắn nhãn MỚI</label>
      </div>
      <p className="text-xs text-stone-400 mt-3">Mỗi ly bán ra, kho chi nhánh tự trừ đúng các lượng trên. Sửa công thức chỉ áp dụng cho bill sau khi lưu.</p>
    </Modal>
  )
}

// Theo chi nhánh: chọn 1 chi nhánh -> mỗi món 1 công tắc + giá riêng
function BranchMenu({ branches, items, bm, reload }) {
  const [bid, setBid] = useState(branches[0]?.id)
  const [run] = useAction()
  const get = (m) => bm.find((x) => x.branch_id === bid && x.menu_item_id === m)
  const toggle = (m) => run(async () => {
    const cur = get(m)
    await must(supabase.from('branch_menu').upsert({ branch_id: bid, menu_item_id: m, available: cur ? !cur.available : false, price: cur?.price ?? null }))
    await reload()
  })
  const [priceFor, setPriceFor] = useState(null)   // { item, price }
  const setPrice = (m) => setPriceFor({ item: m, price: get(m.id)?.price ?? '' })
  const savePrice = (price) => run(async () => {
    const cur = get(priceFor.item.id)
    await must(supabase.from('branch_menu').upsert({ branch_id: bid, menu_item_id: priceFor.item.id, available: cur?.available ?? true, price: price === '' || price == null ? null : Number(price) }))
    await reload()
    setPriceFor(null)
  }, 'Đã cập nhật giá')
  const bname = branches.find((b) => b.id === bid)?.name
  return (
    <div className="space-y-3">
      <Modal open={!!priceFor} onClose={() => setPriceFor(null)} title={`Giá ${priceFor?.item.name ?? ''} ở ${bname ?? ''}`}
        footer={<>
          <Button variant="secondary" onClick={() => savePrice(null)}>Dùng giá chung</Button>
          <Button onClick={() => savePrice(priceFor.price)} disabled={!(Number(priceFor?.price) > 0)}>Lưu giá riêng</Button>
        </>}>
        {priceFor && (
          <Field label={`Giá riêng (giá chung ${vnd(priceFor.item.price)})`}>
            <MoneyInput autoFocus value={priceFor.price} onChange={(v) => setPriceFor((p) => ({ ...p, price: v }))}
              quick={[...new Set([priceFor.item.price - 2000, priceFor.item.price, priceFor.item.price + 2000, priceFor.item.price + 5000])].filter((x) => x > 0)} />
          </Field>
        )}
      </Modal>
      <Chips value={bid} onChange={setBid} options={branches.map((b) => ({ value: b.id, label: b.name, color: b.color }))} />
      <div className="bg-white rounded-2xl border border-bean-100 shadow-soft px-4 divide-y divide-bean-100">
        {items.filter((m) => m.active).map((m) => {
          const o = get(m.id)
          const on = o ? o.available : true
          return (
            <div key={m.id} className={`py-3 flex items-center gap-3 ${on ? '' : 'opacity-60'}`}>
              <div className="mr-auto min-w-0">
                <div className="font-semibold truncate">{m.name}</div>
                <button onClick={() => setPrice(m)} className={`text-sm ${o?.price != null ? 'text-amber-800 font-semibold' : 'text-stone-500'}`}>
                  {o?.price != null ? `Giá riêng ${vnd(o.price)}` : `${vnd(m.price)} (giá chung)`} · <span className="text-crema">đổi</span>
                </button>
              </div>
              <button onClick={() => toggle(m.id)} role="switch" aria-checked={on} aria-label={`Bán ${m.name}`}
                className={`relative w-12 h-7 rounded-full transition shrink-0 ${on ? 'bg-emerald-500' : 'bg-stone-300'}`}>
                <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
