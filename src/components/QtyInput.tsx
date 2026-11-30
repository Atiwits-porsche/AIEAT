import { useState } from 'react'

export const QTY_MAX = 50
/** ปัดจำนวนเป็นขั้นละ 0.25 (ทศนิยมได้แค่ .0 .25 .5 .75) */
export const snapQty = (x: number) => Math.min(QTY_MAX, Math.max(0.25, Math.round(x * 4) / 4))
const FRACS = [0, 0.25, 0.5, 0.75]
const fmt = (x: number) => String(x)

const chip = (on: boolean, disabled = false) =>
  `rounded-full border px-3 py-1 text-sm ${disabled ? 'border-slate-100 text-slate-300' : on ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-600'}`

/**
 * ช่องจำนวน: พิมพ์ตัวเลขได้เลย · −/+ ทีละ 1 · ปุ่มทศนิยม .0 .25 .5 .75
 * onChange ส่ง null เมื่อช่องว่าง/ไม่ถูกต้อง (ให้ปุ่มบันทึกปิดไว้)
 */
export default function QtyInput({ value, onChange, unit, size = 'lg' }: {
  value: number | null
  onChange: (v: number | null) => void
  unit: string
  size?: 'lg' | 'md'
}) {
  const [text, setText] = useState(value === null ? '' : fmt(value))
  const set = (x: number) => {
    const v = snapQty(x)
    setText(fmt(v))
    onChange(v)
  }
  const typed = (raw: string) => {
    const t = raw.replace(',', '.')
    if (!/^\d{0,2}(\.\d{0,2})?$/.test(t)) return
    setText(t)
    const x = Number(t)
    onChange(t !== '' && t !== '.' && x > 0 ? snapQty(x) : null)
  }
  const v = value ?? 0
  const whole = Math.floor(v)
  const frac = Math.round((v - whole) * 100) / 100
  const rounded = value !== null && text !== '' && Number(text) !== value
  const btn = size === 'lg' ? 'h-12 w-12 text-2xl' : 'h-10 w-10 text-xl'

  return (
    <div>
      <div className="flex items-center justify-center gap-3">
        <button onClick={() => set(v - 1 >= 0.25 ? v - 1 : 0.25)} className={`${btn} shrink-0 rounded-full border border-slate-300`} aria-label="ลดจำนวน">−</button>
        <div className="min-w-0 flex-1 text-center">
          <input
            type="text" inputMode="decimal" enterKeyHint="done" aria-label="จำนวน" value={text}
            onChange={(e) => typed(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={() => value !== null && setText(fmt(value))}
            className={`w-full rounded-xl border px-2 py-1.5 text-center font-bold outline-none ${size === 'lg' ? 'text-3xl' : 'text-xl'} ${value === null ? 'border-red-400' : 'border-slate-300 focus:border-emerald-500'}`}
          />
          <div className="mt-0.5 text-sm text-slate-500">
            {unit}
            {rounded && <span className="ml-1 text-xs text-amber-700">→ ปัดเป็น {fmt(value!)}</span>}
          </div>
        </div>
        <button onClick={() => set(v + 1)} className={`${btn} shrink-0 rounded-full border border-slate-300`} aria-label="เพิ่มจำนวน">+</button>
      </div>
      <div className="mt-3 flex items-center justify-center gap-2" role="group" aria-label="ทศนิยม">
        <span className="text-xs text-slate-400">เศษ</span>
        {FRACS.map((f) => {
          const disabled = whole === 0 && f === 0
          const on = value !== null && frac === f
          return (
            <button key={f} disabled={disabled} onClick={() => set(whole + f)} className={chip(on, disabled)} aria-pressed={on}>
              {f === 0 ? '.0' : String(f).replace(/^0/, '')}
            </button>
          )
        })}
      </div>
    </div>
  )
}
