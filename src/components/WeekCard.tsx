import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Profile, type WeightLog } from '../lib/db'
import { fmtInt, KCAL_PER_KG, type MeasuredBmr } from '../lib/calc'
import { useExerciseBonus } from '../lib/exercise'
import { useCheatsBetween } from '../lib/cheat'
import { weekStart } from '../lib/stats'
import { addDays } from '../lib/date'
import { weekBudget, type WeekDay } from '../lib/week'

const DOW = ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา']
const shortDate = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
}
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtInt(Math.abs(n))}`

export default function WeekCard({ profile, weights, date, today, measured, onPick }: {
  profile: Profile; weights: WeightLog[]; date: string; today: string; measured?: MeasuredBmr; onPick: (d: string) => void
}) {
  const start = weekStart(date)
  const end = addDays(start, 6)
  const entries = useLiveQuery(() => db.entries.where('date').between(start, end, true, true).toArray(), [start, end])
  const bonus = useExerciseBonus(profile)
  const cheats = useCheatsBetween(start, end)
  const w = useMemo(
    () => (entries ? weekBudget(profile, weights, entries, date, today, measured, bonus) : null),
    [entries, profile, weights, date, today, measured, bonus],
  )
  if (!w) return null
  const cheatDays = new Set((cheats ?? []).map((c) => c.date))
  const isThisWeek = start === weekStart(today)
  const pct = w.budget ? Math.min(1, w.eaten / w.budget) : 0
  const over = w.eaten > w.budget

  return (
    <section className="mt-3 rounded-2xl bg-white p-4 shadow-sm" aria-label="งบแคลรายสัปดาห์">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">📅 {isThisWeek ? 'งบแคลสัปดาห์นี้' : 'งบแคลสัปดาห์'}</h2>
        <span className="text-xs text-slate-500">{shortDate(w.start)} – {shortDate(w.end)}</span>
      </div>

      <div className="mt-2 flex items-end justify-between">
        <div>
          <span className={`text-2xl font-bold ${over ? 'text-red-600' : 'text-slate-800'}`}>{fmtInt(w.eaten)}</span>
          <span className="text-sm text-slate-400"> / {fmtInt(w.budget)} kcal</span>
        </div>
        <span className="text-xs text-slate-500">{over ? `เกินงบ ${fmtInt(w.eaten - w.budget)}` : `เหลือ ${fmtInt(w.budget - w.eaten)}`}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${over ? 'bg-red-500' : pct > 0.9 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct * 100}%` }} />
      </div>

      {/* 7 วัน */}
      <div className="mt-3 grid grid-cols-7 gap-1 text-center">
        {w.days.map((d, i) => (
          <DayBar key={d.date} d={d} label={DOW[i]} cheat={cheatDays.has(d.date)} selected={d.date === date}
            plan={d.state === 'future' ? w.perDay : undefined} onPick={d.date <= today ? () => onPick(d.date) : undefined} />
        ))}
      </div>

      {/* ยอดคงเหลือ + คำแนะนำ */}
      <div className="mt-3 space-y-1.5 text-sm">
        {(w.balance !== 0 || w.days.some((d) => d.state === 'logged')) && (
          <p className={`rounded-xl px-3 py-2 ${w.balance >= 0 ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>
            {w.balance >= 0
              ? <>วันที่ผ่านมากินต่ำกว่าเป้ารวม <b>{fmtInt(w.balance)} kcal</b> — เก็บไว้ใช้วันอื่นได้</>
              : <>วันที่ผ่านมากินเกินเป้ารวม <b>{fmtInt(-w.balance)} kcal</b></>}
          </p>
        )}
        {w.perDay !== undefined && w.normal !== undefined && (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-slate-700">
            {w.remaining === 1 ? 'วันนี้' : `อีก ${w.remaining} วัน${w.days.some((d) => d.state === 'today') ? ' (รวมวันนี้)' : ''}`} กินได้
            {w.remaining > 1 && 'เฉลี่ย'}วันละ <b>{fmtInt(w.perDay)} kcal</b>
            <span className="text-xs text-slate-500"> (เป้าปกติ {fmtInt(w.normal)})</span>
            {w.todayLeft !== undefined && (
              <span className="block text-xs text-slate-500">
                {w.todayLeft >= 0 ? `วันนี้เหลืออีก ${fmtInt(w.todayLeft)} kcal ตามงบสัปดาห์` : `วันนี้เกินงบสัปดาห์ไป ${fmtInt(-w.todayLeft)} kcal`}
              </span>
            )}
          </p>
        )}
        {w.floored && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800">
            ชดเชยให้หมดในสัปดาห์นี้ไม่ได้โดยไม่กินต่ำกว่า {fmtInt(w.floor)} kcal/วัน — ไม่ต้องอดชดเชย กินตามขั้นต่ำนี้แล้วเริ่มใหม่สัปดาห์หน้า
          </p>
        )}
        {w.perDay !== undefined && w.normal !== undefined && w.perDay > w.normal + 50 && (
          <p className="text-[11px] text-slate-500">ไม่จำเป็นต้องกินให้ครบ — เหลือไว้ก็ยิ่งลดได้เร็วขึ้น เหมาะเก็บไว้ใช้กับมื้อพิเศษ/cheat meal</p>
        )}
        {w.deficit > 0 && (
          <p className="text-xs text-slate-600">
            🔥 ขาดจากที่ร่างกายใช้ (TDEE) สะสม {fmtInt(w.deficit)} kcal ≈ ไขมัน {(w.deficit / KCAL_PER_KG).toFixed(2)} กก.
          </p>
        )}
        {w.skipped > 0 && (
          <p className="text-[11px] text-slate-400">* {w.skipped} วันที่ไม่ได้บันทึก/บันทึกไม่ครบ คิดว่ากินตามเป้า (ไม่นำมาเกลี่ย)</p>
        )}
      </div>
    </section>
  )
}

function DayBar({ d, label, cheat, selected, plan, onPick }: {
  d: WeekDay; label: string; cheat: boolean; selected: boolean; plan?: number; onPick?: () => void
}) {
  const SCALE = 1.5 // ความสูงเต็ม = 150% ของเป้า, เส้นเป้าอยู่ที่ 2/3
  const ratio = d.target ? d.kcal / d.target : 0
  const h = Math.min(ratio, SCALE) / SCALE
  const counted = d.state === 'logged'
  const color = d.state === 'future' ? '' : !counted && d.state !== 'today' ? 'bg-slate-300'
    : ratio > 1.1 ? 'bg-red-400' : ratio > 1 ? 'bg-amber-400' : d.state === 'today' ? 'bg-emerald-300' : 'bg-emerald-500'
  const diff = d.kcal - d.target
  const sub = d.state === 'future' ? (plan !== undefined ? fmtInt(plan) : '')
    : d.state === 'today' ? fmtInt(d.kcal)
    : counted ? signed(diff)
    : d.state === 'incomplete' ? 'ไม่ครบ' : '–'
  const Tag = onPick ? 'button' : 'div'
  return (
    <Tag onClick={onPick} className={`flex flex-col items-center rounded-lg py-1 ${selected ? 'bg-emerald-50 ring-1 ring-emerald-300' : ''}`}
      aria-label={`${label} ${fmtInt(d.kcal)} จากเป้า ${fmtInt(d.target)} kcal${cheat ? ' cheat meal' : ''}`}>
      <span className="h-4 text-[11px] leading-4">{cheat ? '🍕' : ''}</span>
      <div className={`relative h-14 w-5 overflow-hidden rounded-md ${d.state === 'future' ? 'border border-dashed border-slate-300' : 'bg-slate-100'}`}>
        {d.state !== 'future' && <div className={`absolute inset-x-0 bottom-0 ${color}`} style={{ height: `${h * 100}%` }} />}
        <div className="absolute inset-x-0 border-t border-slate-500/60" style={{ bottom: `${100 / SCALE}%` }} />
      </div>
      <span className={`mt-0.5 text-[11px] ${d.state === 'today' ? 'font-semibold text-emerald-700' : 'text-slate-600'}`}>{label}</span>
      <span className={`text-[9px] leading-3 ${counted ? (diff > 0 ? 'text-red-600' : 'text-emerald-700') : 'text-slate-400'}`}>{sub}</span>
    </Tag>
  )
}
