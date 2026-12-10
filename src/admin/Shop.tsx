import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useStore } from '../lib/store'
import { newId, removeProduct, saveProduct, sellProduct, type PaymentMethod } from '../lib/model'
import { money } from '../lib/format'

const METHODS: PaymentMethod[] = ['Cash', 'Card', 'Online banking', 'Bank transfer', 'DuitNow', 'Complimentary']

/** Front-desk merchandise: a small product catalogue and a quick way to record a sale. */
export function Shop() {
  const { state, apply } = useStore()
  const cur = state.studio.currency
  const products = state.products ?? []
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  return (
    <section>
      <header className="page-head">
        <h1>Merchandise</h1>
        <p className="muted">Sell retail items (water, socks, apparel) at the front desk. Sales show in the Merchandise report.</p>
      </header>
      {msg && <p className={`${msg.ok ? 'ok' : 'error'} banner`} role="status">{msg.text}</p>}

      <SellForm onDone={setMsg} />

      <h2>Products</h2>
      <ProductForm onDone={setMsg} />
      {products.length === 0 ? (
        <p className="empty">No products yet. Add one above.</p>
      ) : (
        <ul className="rows">
          {products.map((p) => (
            <li key={p.id} className="card row">
              <div>
                <strong>{p.name}</strong>
                <p className="muted small">{money(cur, p.price)}{!p.active && ' · hidden'}</p>
              </div>
              <label className="check">
                <input type="checkbox" checked={p.active} onChange={(e) => apply((s) => saveProduct(s, { ...p, active: e.target.checked }))} /> On sale
              </label>
              <button className="btn ghost sm" onClick={() => confirm(`Remove ${p.name}?`) && apply((s) => removeProduct(s, p.id))}>
                <Trash2 size={14} /> Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function SellForm({ onDone }: { onDone: (m: { ok: boolean; text: string }) => void }) {
  const { state, apply } = useStore()
  const cur = state.studio.currency
  const onSale = (state.products ?? []).filter((p) => p.active)
  const members = state.users.filter((u) => u.role === 'member').sort((a, b) => a.name.localeCompare(b.name))
  const [picked, setProductId] = useState('')
  const [qty, setQty] = useState('1')
  const [userId, setUserId] = useState('')
  const [method, setMethod] = useState<PaymentMethod>('Cash')
  const [paid, setPaid] = useState(true)
  // Fall back to the first product on sale, so a newly added product is immediately sellable.
  const productId = onSale.some((p) => p.id === picked) ? picked : onSale[0]?.id ?? ''
  const product = onSale.find((p) => p.id === productId)
  const total = product ? product.price * Math.max(1, +qty || 1) : 0

  if (onSale.length === 0) return <p className="muted small">Add a product below, then you can record sales here.</p>
  return (
    <div className="card form-grid tight sell-form">
      <label className="span2">
        Product
        <select value={productId} onChange={(e) => setProductId(e.target.value)}>
          {onSale.map((p) => <option key={p.id} value={p.id}>{p.name} · {money(cur, p.price)}</option>)}
        </select>
      </label>
      <label>Qty<input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} /></label>
      <label>
        Customer
        <select value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">Walk-in</option>
          {members.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </label>
      <label>
        Payment
        <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
          {METHODS.map((m) => <option key={m}>{m}</option>)}
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Paid now</label>
      <button
        className="btn primary full"
        onClick={() => {
          const err = apply((s) => sellProduct(s, productId, { userId: userId || undefined, method, paid, qty: +qty || 1 }))
          onDone(err ? { ok: false, text: err } : { ok: true, text: `Recorded ${product?.name} sale · ${money(cur, total)}.` })
        }}
      >
        Record sale · {money(cur, total)}
      </button>
    </div>
  )
}

function ProductForm({ onDone }: { onDone: (m: { ok: boolean; text: string }) => void }) {
  const { apply } = useStore()
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  return (
    <form
      className="card form-grid tight"
      onSubmit={(e) => {
        e.preventDefault()
        const err = apply((s) => saveProduct(s, { id: newId(), name: name.trim(), price: +price || 0, active: true }))
        if (!err) { setName(''); setPrice(''); onDone({ ok: true, text: 'Product added.' }) } else onDone({ ok: false, text: err })
      }}
    >
      <label className="span2">Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Grip socks" /></label>
      <label>Price<input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} /></label>
      <div className="actions end"><button className="btn primary"><Plus size={16} /> Add product</button></div>
    </form>
  )
}
