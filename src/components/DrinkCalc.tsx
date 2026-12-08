import { useState } from 'react'
import { fmtInt } from '../lib/calc'
import { NUT, NUT_KEYS, fmtN, type Nutrients } from '../lib/nutrition'
import { DRINK_BASES, DRINK_DEFAULT, DRINK_GROUPS, drinkSwitch, DRINK_MILKS, DRINK_SIZES, DRINK_SWEET, drinkBase, drinkCalc, drinkName, drinkTops, SUGAR_100, type DrinkInput } from '../lib/drink'

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1 text-sm ${on ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-600'}`

/** สั่งเครื่องดื่มแบบคาเฟ่: เมนู (มัทฉะ/เพียวมัทฉะ/โฮจิฉะ/กาแฟ/โกโก้/ชาไทย) + นม + ความหวาน + ขนาด + ท็อปปิ้ง */
export default function DrinkCalc({ initial, time, setTime, submitLabel, onBack, onSubmit }: {
  initial?: DrinkInput
  time?: string
  setTime?: (t: string) => void
  submitLabel: string
  onBack: () => void
  onSubmit: (v: { name: string; kcal: number; n: Nutrients }) => void
}) {
  const [v, setV] = useState<DrinkInput>(initial ?? DRINK_DEFAULT)
  const res = drinkCalc(v)
  const b = drinkBase(v.base)
  const tops = drinkTops(v.base)
  const f = DRINK_SIZES.find((s) => s.key === v.size)?.f ?? 1
  const toggleTop = (k: string) => setV({ ...v, tops: v.tops.includes(k) ? v.tops.filter((x) => x !== k) : [...v.tops, k] })

  return (
    <div className="space-y-4 overflow-y-auto p-4">
      <button onClick={onBack} className="text-sm text-slate-500">‹ กลับ</button>
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-lg font-semibold">🍵 สั่งเครื่องดื่มแบบคาเฟ่</div>
          <div className="shrink-0 text-sm font-semibold text-emerald-700" aria-live="polite">≈ {fmtInt(res.kcal)} kcal</div>
        </div>
        <div className="text-xs text-slate-500">เลือกเมนู นม ความหวาน ขนาดแก้ว แล้วแอปคิดแคลให้ (เย็น ใส่น้ำแข็ง)</div>
      </div>

      <div className="space-y-2">
        {DRINK_GROUPS.map((g) => (
          <Row key={g.key} label={g.label}>
            {DRINK_BASES.filter((x) => x.group === g.key).map((x) => (
              <button key={x.key} onClick={() => setV(drinkSwitch(v, x.key))}
                className={chip(v.base === x.key)} aria-pressed={v.base === x.key}>{x.label}</button>
            ))}
          </Row>
        ))}
      </div>

      {b.milk ? (
        <Row label="🥛 นม">
          {DRINK_MILKS.map((m) => (
            <button key={m.key} onClick={() => setV({ ...v, milk: m.key })} className={chip(v.milk === m.key)} aria-pressed={v.milk === m.key}>{m.label}</button>
          ))}
        </Row>
      ) : (
        <p className="text-xs text-slate-500">🥛 เมนูนี้ไม่ใส่นม</p>
      )}

      <Row label="🍯 ความหวาน">
        {DRINK_SWEET.map((s) => (
          <button key={s} onClick={() => setV({ ...v, sweet: s })} className={chip(v.sweet === s)} aria-pressed={v.sweet === s}
            aria-label={`หวาน ${s}%`}>
            {s === 0 ? 'ไม่หวาน 0%' : `${s}%`}
          </button>
        ))}
      </Row>
      <p className="-mt-2 text-[11px] text-slate-500">100% ≈ น้ำตาล {fmtInt(SUGAR_100 * f)} g ในแก้ว {v.size} · ทุก 25% ≈ {fmtInt(SUGAR_100 * f)} kcal</p>

      <Row label="🥤 ขนาดแก้ว">
        {DRINK_SIZES.map((s) => (
          <button key={s.key} onClick={() => setV({ ...v, size: s.key })} className={chip(v.size === s.key)} aria-pressed={v.size === s.key}>{s.label}</button>
        ))}
      </Row>

      <Row label="➕ เพิ่ม (เลือกได้หลายอย่าง)">
        {tops.map((t) => (
          <button key={t.key} onClick={() => toggleTop(t.key)} className={chip(v.tops.includes(t.key))} aria-pressed={v.tops.includes(t.key)}>{t.label}</button>
        ))}
      </Row>

      <div className="rounded-xl bg-slate-50 p-3 text-center">
        <div className="text-xs text-slate-500 break-words">{drinkName(v)}</div>
        <div className="text-2xl font-bold">{fmtInt(res.kcal)} kcal</div>
        <div className="mt-1 grid grid-cols-4 gap-1 text-[11px] text-slate-600">
          {NUT_KEYS.map((k) => <div key={k}>{NUT[k].icon} {fmtN(k, res.n[k])}{NUT[k].unit}</div>)}
        </div>
        {res.n.sugar > 25 && <div className="mt-1 text-[11px] text-amber-700">น้ำตาลเกิน 25 g (โควตาน้ำตาลเพิ่มทั้งวัน) ลองลดความหวานลงอีกขั้น</div>}
      </div>

      {setTime && (
        <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
          <span className="text-slate-600">🕘 เวลาที่กิน</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-base" aria-label="เวลาที่กิน" />
        </label>
      )}

      <button onClick={() => onSubmit({ name: drinkName(v), kcal: res.kcal, n: res.n })}
        className="w-full rounded-xl bg-emerald-600 py-3 font-semibold text-white">
        {submitLabel} · {fmtInt(res.kcal)} kcal
      </button>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-sm font-medium text-slate-700">{label}</div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}
