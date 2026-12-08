import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, MEALS, type Meal } from '../lib/db'
import { CATEGORIES, FOODS, builtinExact } from '../lib/foods'
import { fmtInt } from '../lib/calc'
import { NUT, NUT_KEYS, fmtN, scaleN, type Nutrients } from '../lib/nutrition'
import { EntryNutrients } from './Nutrition'
import FoodEditor from './FoodEditor'
import { MEAL_TIME } from '../lib/quality'
import { todayStr } from '../lib/date'
import { MALA_DEFAULT, malaParse, type MalaInput } from '../lib/mala'
import MalaCalc from './MalaCalc'
import { DRINK_DEFAULT, DRINK_QUERY, drinkParse, drinkSwitch, type DrinkInput } from '../lib/drink'
import DrinkCalc from './DrinkCalc'
import QtyInput from './QtyInput'

const nowHM = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

interface Pick { name: string; kcal: number; unit: string; tag?: string; n?: Nutrients; k?: string; edited?: boolean }

const keyOf = (p: Pick) => `${p.name}|${p.unit}|${p.kcal}`
// ตัดวรรณยุกต์/ไม้ไต่คู้/การันต์ออก ให้สะกดเพี้ยนเล็กน้อยก็ยังค้นเจอ (ป็อป = ป๊อป)
// และแก้คำที่คนมักสะกดผิด (กระเพรา → กะเพรา)
const normExact = (s: string) => s.toLowerCase().replace(/\s+/g, '').replace(/กระเพรา/g, 'กะเพรา')
const norm = (s: string) => normExact(s).replace(/[\u0E47-\u0E4E]/g, '')

/** เปิดตัวเลือกเครื่องดื่มโดยเดาเมนูจากคำค้น เช่น "โฮจิฉะ" → โฮจิฉะลาเต้, "เพียวมัทฉะ" → เพียวมัทฉะ */
function drinkFromQuery(nq: string): DrinkInput {
  const matcha = /มัทฉะ|มัจฉะ|matcha|ชาเขียว/.test(nq)
  const coffee = /กาแฟ|coffee|อเมริกาโน|americano|เอส|espresso/.test(nq)
  const base = /คาปู|cappuccino/.test(nq) ? 'cappuccino' : /แฟลตไวท|flatwhite/.test(nq) ? 'flatwhite' : /เดอรตี|dirty/.test(nq) ? 'dirty'
    : /มอคคา|mocha/.test(nq) ? 'mocha' : /คาราเมล|caramel/.test(nq) ? 'caramel' : /เอสเยน/.test(nq) ? 'esyen' : /โบราณ/.test(nq) ? 'boran'
    : /โคลดบรู|coldbrew/.test(nq) ? 'coldbrew'
    : /มะพราว|coconut/.test(nq) && !/นมมะพราว|coconutmilk/.test(nq) ? (coffee ? 'cococoffee' : 'coco') : /สม|orange|ยูซุ|yuzu/.test(nq) && (matcha || coffee) ? (coffee ? 'orangecoffee' : 'orange')
    : /เพียว|pure/.test(nq) ? 'pure' : /โฮจิ|hojicha/.test(nq) ? 'hojicha' : /อเมริกาโน|americano|กาแฟดำ/.test(nq) ? 'americano' : /โกโก|cocoa/.test(nq) ? 'cocoa'
    : /ชาไทย|ชาเย็น|ชานม|thaitea/.test(nq) ? 'thaitea' : matcha ? 'matcha' : /ลาเต|latte|กาแฟ|coffee|เอสเปรส|espresso/.test(nq) ? 'latte' : 'matcha'
  const d = drinkSwitch(DRINK_DEFAULT, base)
  const milk = /โอ๊ต|โอต|oat/.test(nq) ? 'oat' : /อัลมอน|almond/.test(nq) ? 'almond' : /ถั่วเหลือง|soy/.test(nq) ? 'soy' : /พรอง|lowfat/.test(nq) ? 'lowfat'
    : /ขาดมัน|skim/.test(nq) ? 'skim' : /นมมะพราว/.test(nq) ? 'coconut' : d.milk
  return { ...d, milk }
}

export interface PickedFood { name: string; unit: string; kcal: number; n?: Nutrients }

/** onPick = โหมดเลือกเมนูอย่างเดียว (ใช้ตอนเปลี่ยนเมนูของรายการที่บันทึกไว้) */
export default function AddFoodSheet({ date, meal, onClose, onPick }: {
  date: string; meal: Meal; onClose: () => void; onPick?: (p: PickedFood) => void
}) {
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Pick | null>(null)
  const [qty, setQty] = useState<number | null>(1)
  const [time, setTime] = useState(() => (date === todayStr() ? nowHM() : MEAL_TIME[meal]))
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [mala, setMala] = useState<MalaInput | null>(null)
  const [drink, setDrink] = useState<DrinkInput | null>(null)

  const customQ = useLiveQuery(() => db.customFoods.toArray(), [])
  const custom = useMemo(() => customQ ?? [], [customQ])
  const loading = customQ === undefined
  const recentEntries = useLiveQuery(() => db.entries.orderBy('createdAt').reverse().limit(300).toArray(), []) ?? []

  // ค่าปัจจุบันของเมนู: ค่าที่แก้เอง/เมนูของฉัน → ฐานข้อมูล
  const byKey = useMemo(() => new Map(custom.map((c) => [`${c.name}|${c.unit}`, c])), [custom])
  const current = useMemo(() => (name: string, unit: string): Pick | undefined => {
    const c = byKey.get(`${name}|${unit}`)
    const b = builtinExact(name, unit)
    if (c) return { name, unit, kcal: c.kcal, n: c.n ?? b?.n, edited: !!b }
    if (b) return { name, unit, kcal: b.kcal, n: b.n }
  }, [byKey])

  const recent = useMemo(() => {
    const seen = new Set<string>()
    const out: Pick[] = []
    for (const e of recentEntries) {
      const p = current(e.name, e.unit) ?? { name: e.name, kcal: e.kcalPerUnit, unit: e.unit, n: e.n }
      const k = keyOf(p)
      if (seen.has(k)) continue
      seen.add(k)
      out.push(p)
      if (out.length >= 12) break
    }
    return out
  }, [recentEntries, current])

  const all: Pick[] = useMemo(
    () => [
      ...custom.filter((c) => !builtinExact(c.name, c.unit)).map((c) => ({ name: c.name, kcal: c.kcal, unit: c.unit, tag: 'เมนูของฉัน', n: c.n })),
      ...FOODS.map((f) => {
        const o = byKey.get(`${f.name}|${f.unit}`)
        return { name: f.name, kcal: o?.kcal ?? f.kcal, unit: f.unit, tag: f.cat, n: o?.n ?? f.n, k: f.k, edited: !!o }
      }),
    ],
    [custom, byKey],
  )

  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean).map(norm)
    if (!words.length) return []
    const seen = new Set<string>()
    // ทุกคำต้องเจอในชื่อ หรือคำค้นของแบรนด์ เช่น "เซเว่น โปรตีน", "bonchon", "coco หมูทอด"
    const hits = [...recent, ...all].filter((p) => {
      const k = keyOf(p)
      const hay = norm(`${p.name} ${p.k ?? ''}`)
      if (seen.has(k) || !words.every((w) => hay.includes(w))) return false
      seen.add(k)
      return true
    })
    // ลำดับ: ชื่อขึ้นต้นด้วยคำค้น → ชื่อตรงทุกตัวอักษร → ชื่อตรงเมื่อไม่สนวรรณยุกต์ → เจอจากคำค้นของร้าน/หมวด
    // (sort แบบ stable: เมนูล่าสุดยังอยู่บนในกลุ่มเดียวกัน)
    const exact = q.toLowerCase().split(/\s+/).filter(Boolean).map(normExact)
    // ชื่อที่ขึ้นต้นด้วยคำค้นมาก่อน ("ยำทะเล" → ยำทะเลรวม ก่อน มาม่าต้มยำทะเล)
    const inName = (p: Pick) => {
      const n = normExact(p.name)
      if (exact.every((w) => n.includes(w))) return n.startsWith(exact[0]) ? 0 : 1
      return words.every((w) => norm(p.name).includes(w)) ? 2 : 3
    }
    return hits.map((p) => [inName(p), p] as const).sort((a, b) => a[0] - b[0]).map(([, p]) => p)
  }, [q, recent, all])

  function choose(p: Pick) {
    if (onPick) {
      onPick({ name: p.name, unit: p.unit, kcal: p.kcal, ...(p.n ? { n: p.n } : {}) })
      onClose()
      return
    }
    setPicked(p)
    setQty(1)
  }

  async function addCalc(v: { name: string; kcal: number; n: Nutrients }, unit: string) {
    if (onPick) {
      onPick({ name: v.name, unit, kcal: v.kcal, n: v.n })
      onClose()
      return
    }
    await db.entries.add({ date, meal, name: v.name, unit, kcalPerUnit: v.kcal, n: v.n, qty: 1, createdAt: Date.now(), ...(time ? { time } : {}) })
    onClose()
  }
  const showMala = /หมาลา|มาลา|mala/.test(norm(q))
  const showDrink = DRINK_QUERY.test(norm(q))

  async function add() {
    if (!picked || !qty) return
    await db.entries.add({
      date,
      meal,
      name: picked.name,
      unit: picked.unit,
      kcalPerUnit: picked.kcal,
      ...(picked.n ? { n: picked.n } : {}),
      qty,
      createdAt: Date.now(),
      ...(time ? { time } : {}),
    })
    onClose()
  }

  const mealLabel = MEALS.find((m) => m.key === meal)!

  return (
    <div className={`fixed inset-0 ${onPick ? 'z-40' : 'z-30'} flex items-end justify-center bg-black/40`} onClick={onClose}>
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="font-semibold">{onPick ? 'เลือกเมนูใหม่' : <>เพิ่มใน{mealLabel.label} {mealLabel.icon}</>}</h2>
          <button onClick={onClose} className="text-2xl leading-none text-slate-400" aria-label="ปิด">×</button>
        </div>

        {mala ? (
          <MalaCalc initial={mala} time={onPick ? undefined : time} setTime={onPick ? undefined : setTime}
            submitLabel={onPick ? 'ใช้ค่านี้' : 'เพิ่ม'} onBack={() => setMala(null)} onSubmit={(v) => addCalc(v, 'ชาม')} />
        ) : drink ? (
          <DrinkCalc initial={drink} time={onPick ? undefined : time} setTime={onPick ? undefined : setTime}
            submitLabel={onPick ? 'ใช้ค่านี้' : 'เพิ่ม'} onBack={() => setDrink(null)} onSubmit={(v) => addCalc(v, 'แก้ว')} />
        ) : picked && editing ? (
          <div className="overflow-y-auto">
            <FoodEditor name={picked.name} unit={picked.unit} kcal={picked.kcal} n={picked.n}
              onCancel={() => setEditing(false)}
              onSaved={(v) => { setPicked({ ...picked, ...v, edited: !!builtinExact(picked.name, picked.unit) }); setEditing(false) }} />
          </div>
        ) : picked ? (
          <QtyPanel key={keyOf(picked)} picked={picked} qty={qty} setQty={setQty} time={time} setTime={setTime} onBack={() => setPicked(null)} onAdd={add} onEdit={() => setEditing(true)}
            onMala={picked.name.startsWith('หม่าล่าตัก') ? () => { setMala(malaParse(picked.name) ?? MALA_DEFAULT); setPicked(null) } : undefined}
            onDrink={drinkParse(picked.name) ? () => { setDrink(drinkParse(picked.name)!); setPicked(null) } : undefined} />
        ) : creating ? (
          <CreateFood
            initialName={q}
            onCancel={() => setCreating(false)}
            onCreated={(p) => { setCreating(false); choose(p) }}
          />
        ) : (
          <>
            <div className="px-4 pt-3">
              <input
                autoFocus
                placeholder="ค้นหา เช่น กะเพรา, ชาเย็น, เซเว่น โปรตีน, bonchon"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-base outline-none focus:border-emerald-500"
              />
              <button onClick={() => setCreating(true)} className="mt-2 text-sm font-medium text-emerald-700">
                + ไม่เจอเมนู? เพิ่มเมนูเอง / ใส่แคลเอง
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-4">
              {showMala && (
                <button onClick={() => setMala(MALA_DEFAULT)} className="mt-3 w-full rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-left">
                  <span className="block text-sm font-semibold text-emerald-800">🧮 หม่าล่าตัก: คำนวณจากน้ำหนัก</span>
                  <span className="block text-xs text-emerald-700">ใส่กี่ขีด/กี่กรัม + สัดส่วนเนื้อ ผัก แป้ง แล้วแอปคิดแคลให้</span>
                </button>
              )}
              {showDrink && (
                <button onClick={() => setDrink(drinkFromQuery(norm(q)))} className="mt-3 w-full rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-left">
                  <span className="block text-sm font-semibold text-emerald-800">🍵 สั่งแบบคาเฟ่: เลือกนม + ความหวาน</span>
                  <span className="block text-xs text-emerald-700">มัทฉะ โฮจิฉะ ลาเต้ คาปูชิโน่ มอคค่า เอสเย็น ฯลฯ · นมสด นมโอ๊ต นมอัลมอนด์ · หวาน 0–120%</span>
                </button>
              )}
              {loading ? null : q ? (
                results.length ? (
                  <List items={results} onPick={(p) => choose(p)} />
                ) : (
                  <p className="py-6 text-center text-sm text-slate-500">ไม่พบ “{q}” ลองเพิ่มเป็นเมนูของคุณเอง</p>
                )
              ) : (
                <>
                  {recent.length > 0 && <Group title="🕒 กินบ่อย/ล่าสุด" items={recent} onPick={(p) => choose(p)} />}
                  {custom.length > 0 && (
                    <Group title="⭐ เมนูของฉัน" items={all.filter((p) => p.tag === 'เมนูของฉัน')} onPick={(p) => choose(p)} />
                  )}
                  {CATEGORIES.map((c) => (
                    <Group key={c} title={c} collapsed items={all.filter((p) => p.tag === c)} onPick={(p) => choose(p)} />
                  ))}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function Group({ title, items, onPick, collapsed }: { title: string; items: Pick[]; onPick: (p: Pick) => void; collapsed?: boolean }) {
  const [open, setOpen] = useState(!collapsed)
  return (
    <div className="mt-3">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between py-1 text-sm font-semibold text-slate-700">
        {title}
        <span className="text-slate-400">{open ? '▾' : '▸'}</span>
      </button>
      {open && <List items={items} onPick={onPick} />}
    </div>
  )
}

function List({ items, onPick }: { items: Pick[]; onPick: (p: Pick) => void }) {
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((p) => (
        <li key={keyOf(p)}>
          <button onClick={() => onPick(p)} className="flex w-full items-center justify-between py-2.5 text-left active:bg-slate-50">
            <span className="min-w-0 text-sm">
              {p.name} <span className="text-xs text-slate-400">/ {p.unit}</span>
              {p.edited && <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] text-amber-700">แก้ค่าแล้ว</span>}
              {p.n && <span className="block leading-tight"><EntryNutrients n={p.n} lead={false} /></span>}
            </span>
            <span className="shrink-0 pl-2 text-sm text-slate-600">{fmtInt(p.kcal)} kcal</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function QtyPanel({ picked, qty, setQty, time, setTime, onBack, onAdd, onEdit, onMala, onDrink }: {
  picked: Pick; qty: number | null; setQty: (n: number | null) => void; time: string; setTime: (t: string) => void; onBack: () => void; onAdd: () => void; onEdit: () => void
  onMala?: () => void
  onDrink?: () => void
}) {
  return (
    <div className="p-4">
      <button onClick={onBack} className="text-sm text-slate-500">‹ กลับ</button>
      <div className="mt-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-lg font-semibold">{picked.name}</div>
          <div className="text-sm text-slate-500">
            {fmtInt(picked.kcal)} kcal ต่อ 1 {picked.unit}
            {picked.edited && <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] text-amber-700">แก้ค่าแล้ว</span>}
          </div>
        </div>
        <button onClick={onEdit} className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-xs text-emerald-700">✏️ แก้ค่า</button>
      </div>
      {onMala && (
        <button onClick={onMala} className="mt-2 w-full rounded-lg border border-emerald-200 bg-emerald-50 py-1.5 text-xs font-medium text-emerald-800">
          🧮 คำนวณจากน้ำหนัก + สัดส่วน เนื้อ/ผัก/แป้ง
        </button>
      )}
      {onDrink && (
        <button onClick={onDrink} className="mt-2 w-full rounded-lg border border-emerald-200 bg-emerald-50 py-1.5 text-xs font-medium text-emerald-800">
          🍵 เปลี่ยนนม / ความหวาน / ขนาด
        </button>
      )}

      <div className="mt-4">
        <QtyInput value={qty} onChange={setQty} unit={picked.unit} />
      </div>

      {picked.n ? (
        <div className="mt-4 grid grid-cols-4 gap-1 rounded-xl bg-slate-50 p-2 text-center">
          {NUT_KEYS.map((k) => (
            <div key={k}>
              <div className="text-[10px] text-slate-500">{NUT[k].icon} {NUT[k].label}</div>
              <div className="text-sm font-semibold">{fmtN(k, scaleN(picked.n!, qty ?? 0)[k])}</div>
              <div className="text-[10px] text-slate-400">{NUT[k].unit}</div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-center text-xs text-slate-400">เมนูนี้ไม่มีข้อมูลสารอาหาร</p>
      )}

      <label className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
        <span className="text-slate-600">🕘 เวลาที่กิน</span>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-base" aria-label="เวลาที่กิน" />
      </label>

      <button onClick={onAdd} disabled={!qty} className="mt-4 w-full rounded-xl bg-emerald-600 py-3 font-semibold text-white disabled:bg-slate-300">
        เพิ่ม · {fmtInt(picked.kcal * (qty ?? 0))} kcal
      </button>
    </div>
  )
}

function CreateFood({ initialName, onCancel, onCreated }: {
  initialName: string; onCancel: () => void; onCreated: (p: Pick) => void
}) {
  const [name, setName] = useState(initialName)
  const [kcal, setKcal] = useState('')
  const [unit, setUnit] = useState('จาน')
  const [save, setSave] = useState(true)
  const [nut, setNut] = useState<Record<keyof Nutrients, string>>({ protein: '', fat: '', sugar: '', sodium: '' })
  const n = Number(kcal)
  const anyNut = NUT_KEYS.some((k) => nut[k] !== '')
  const nutValid = NUT_KEYS.every((k) => nut[k] === '' || (Number(nut[k]) >= 0 && Number(nut[k]) <= (k === 'sodium' ? 20000 : 500)))
  const valid = name.trim() && kcal !== '' && n >= 0 && n <= 5000 && unit.trim() && nutValid
  const input = 'w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-emerald-500'

  async function submit() {
    if (!valid) return
    const nn: Nutrients | undefined = anyNut
      ? { protein: Number(nut.protein) || 0, fat: Number(nut.fat) || 0, sugar: Number(nut.sugar) || 0, sodium: Math.round(Number(nut.sodium) || 0) }
      : undefined
    const p = { name: name.trim(), kcal: Math.round(n), unit: unit.trim(), ...(nn ? { n: nn } : {}) }
    if (save) await db.customFoods.add(p)
    onCreated(p)
  }

  return (
    <div className="space-y-3 p-4">
      <button onClick={onCancel} className="text-sm text-slate-500">‹ กลับ</button>
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">ชื่ออาหาร</span>
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ข้าวกล่องคลีนร้านป้า" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">แคลอรี่ (kcal)</span>
          <input className={input} type="number" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">ต่อ 1 …</span>
          <input className={input} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="จาน / ชิ้น / แก้ว" />
        </label>
      </div>
      <details className="rounded-xl border border-slate-200 px-3 py-2 text-sm" open={anyNut}>
        <summary className="cursor-pointer font-medium text-slate-700">สารอาหารต่อ 1 {unit || 'หน่วย'} (ไม่บังคับ)</summary>
        <p className="mt-1 text-xs text-slate-500">ดูจากฉลากโภชนาการ · ช่องที่เว้นว่างนับเป็น 0 · ถ้าไม่กรอกเลย จะไม่นับในสรุปสารอาหาร</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {NUT_KEYS.map((k) => (
            <label key={k} className="block text-xs">
              <span className="mb-0.5 block text-slate-600">{NUT[k].icon} {NUT[k].label} ({NUT[k].unit})</span>
              <input className={input} type="number" inputMode="decimal" min="0" value={nut[k]}
                onChange={(e) => setNut({ ...nut, [k]: e.target.value })} />
            </label>
          ))}
        </div>
      </details>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
        บันทึกเป็น “เมนูของฉัน” ไว้ใช้ครั้งหน้า
      </label>
      <button onClick={submit} disabled={!valid} className="w-full rounded-xl bg-emerald-600 py-3 font-semibold text-white disabled:bg-slate-300">
        ต่อไป
      </button>
    </div>
  )
}
