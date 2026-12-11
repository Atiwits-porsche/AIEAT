import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Profile, type WeightLog } from '../lib/db'
import { fmt1, fmtInt } from '../lib/calc'
import { addDays } from '../lib/date'
import { weekStart } from '../lib/stats'
import { useMeasuredBmr } from '../lib/body'
import { useExerciseBonus } from '../lib/exercise'
import { useCheatsBetween } from '../lib/cheat'
import { useFollowToday, useToday } from '../lib/useToday'
import { gradeOf } from '../lib/quality'
import { headlines, vfGoal, weekReport, type WeekDaySum, type WeekReport } from '../lib/weekly'
import { useCustomIndex } from './Nutrition'
import { MorningEveningChart } from './Charts'

const HISTORY = 12
const DOW = ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา']
const sd = (d: string) => new Date(d + 'T12:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
const range = (r: { start: string; end: string }) => `${sd(r.start)} – ${sd(r.end)}`

export default function WeeklyReport({ profile }: { profile: Profile }) {
  const today = useToday()
  const [ws, setWs] = useFollowToday(today, weekStart)
  const thisWeek = weekStart(today)
  const from = addDays(thisWeek, -7 * HISTORY)
  const weights = useLiveQuery(() => db.weights.toArray(), [])
  const entries = useLiveQuery(() => db.entries.where('date').between(from, today, true, true).toArray(), [from, today])
  const acts = useLiveQuery(() => db.activities.where('date').between(from, today, true, true).toArray(), [from, today])
  const cheats = useCheatsBetween(from, today)
  const measured = useMeasuredBmr(profile)
  const bonus = useExerciseBonus(profile)
  const custom = useCustomIndex()

  const reports = useMemo(() => {
    if (!weights || !entries || !acts || !cheats) return null
    const m = new Map<string, WeekReport>()
    for (let i = 0; i <= HISTORY; i++) {
      const start = addDays(thisWeek, -7 * i)
      m.set(start, weekReport({ profile, weights, entries, acts, cheats, start, today, measured, bonus, custom }))
    }
    return m
  }, [weights, entries, acts, cheats, profile, today, thisWeek, measured, bonus, custom])

  if (!reports) return null
  const r = reports.get(ws) ?? reports.get(thisWeek)!
  const prev = reports.get(addDays(r.start, -7))
  const isThis = r.start === thisWeek
  const oldest = addDays(thisWeek, -7 * HISTORY)
  const lines = headlines(r, prev)
  const g = r.quality ? gradeOf(r.quality.score) : undefined

  return (
    <div className="space-y-3">
      {/* เลือกสัปดาห์ */}
      <div className="flex items-center justify-between rounded-2xl bg-white px-2 py-2 shadow-sm">
        <button onClick={() => setWs(addDays(r.start, -7))} disabled={r.start <= oldest} className="px-3 text-2xl text-slate-500 disabled:opacity-20" aria-label="สัปดาห์ก่อน">‹</button>
        <div className="text-center">
          <div className="font-semibold">{isThis ? 'สัปดาห์นี้' : r.start === addDays(thisWeek, -7) ? 'สัปดาห์ที่แล้ว' : 'สัปดาห์'}</div>
          <div className="text-xs text-slate-500">{range(r)}</div>
        </div>
        <button onClick={() => setWs(addDays(r.start, 7))} disabled={isThis} className="px-3 text-2xl text-slate-500 disabled:opacity-20" aria-label="สัปดาห์ถัดไป">›</button>
      </div>

      {/* สรุปสั้นๆ */}
      <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="สรุปสัปดาห์">
        <h2 className="font-semibold">📝 สรุปสั้นๆ</h2>
        <ul className="mt-2 space-y-1.5">
          {lines.map((l, i) => (
            <li key={i} className={`flex gap-2 rounded-xl px-3 py-2 text-sm ${l.tone === 'good' ? 'bg-emerald-50 text-emerald-900' : l.tone === 'warn' ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-700'}`}>
              <span>{l.icon}</span><span>{l.text}</span>
            </li>
          ))}
        </ul>
        {isThis && <p className="mt-2 text-[11px] text-slate-400">สัปดาห์นี้ยังไม่จบ — ค่าเฉลี่ยไม่นับวันนี้</p>}
      </section>

      {/* ตัวเลขหลัก */}
      <div className="grid grid-cols-2 gap-3">
        <Tile label="แคลเฉลี่ย/วัน" value={r.avgKcal !== undefined ? fmtInt(r.avgKcal) : '–'} unit="kcal" sub={`เป้า ${fmtInt(r.avgTarget)}`}
          tone={r.avgKcal === undefined ? undefined : r.avgKcal <= r.avgTarget ? 'good' : 'warn'} />
        <Tile label="อยู่ในเป้า" value={r.complete ? `${r.onTarget}/${r.complete}` : '–'} unit="วัน"
          sub={r.complete ? (r.net <= 0 ? `รวมต่ำกว่าเป้า ${fmtInt(-r.net)} kcal` : `รวมเกินเป้า ${fmtInt(r.net)} kcal`) : 'วันที่บันทึกครบ'}
          tone={r.complete ? (r.net <= 0 ? 'good' : 'warn') : undefined} />
        <Tile label="น้ำหนักเฉลี่ย" value={r.weight !== undefined ? fmt1(r.weight) : '–'} unit="กก."
          sub={r.weightChange !== undefined ? `${r.weightChange > 0 ? '+' : ''}${fmt1(r.weightChange)} จากสัปดาห์ก่อน` : 'ชั่งเช้าเพื่อดูการเปลี่ยนแปลง'}
          tone={r.weightChange === undefined ? undefined : r.weightChange <= 0 ? 'good' : 'warn'} />
        <Tile label="ออกกำลังกาย" value={String(r.cardioMin)} unit="นาที"
          sub={`คาร์ดิโอ (เป้า 150) · เวท ${r.strengthDays} วัน`} tone={r.cardioMin >= 150 && r.strengthDays >= 2 ? 'good' : 'warn'} />
      </div>

      {weights && <WeightTrend weights={weights} start={r.start} today={today} />}

      {/* 7 วัน */}
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-semibold">📅 รายวัน</h2>
        <div className="mt-2 grid grid-cols-7 gap-1 text-center">
          {r.days.map((d, i) => <DayCell key={d.date} d={d} label={DOW[i]} />)}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />ในเป้า</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-red-400" />เกินเป้า</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-slate-300" />ไม่ได้บันทึก/ไม่ครบ</span>
          {r.cheats > 0 && <span>🍕 cheat meal {r.cheats} มื้อ</span>}
        </div>
        {(r.best || r.worst) && (
          <div className="mt-2 space-y-0.5 text-xs text-slate-600">
            {r.best && <div>👍 {r.best.kcal <= r.best.target ? 'วันที่ดีที่สุด' : 'วันที่เกินน้อยที่สุด'}: {dayName(r.best.date)} ({signed(r.best.kcal - r.best.target)} kcal)</div>}
            {r.worst && r.best && r.worst.kcal > r.worst.target && (r.worst.kcal - r.worst.target) - (r.best.kcal - r.best.target) >= 50 && <div>⚠️ วันที่เกินมากสุด: {dayName(r.worst.date)} ({signed(r.worst.kcal - r.worst.target)} kcal)</div>}
          </div>
        )}
      </section>

      {/* คุณภาพอาหาร */}
      {r.quality && g && (
        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">🥗 คุณภาพอาหาร</h2>
            <span className={`text-sm font-semibold ${g.color}`}>{Math.round(r.quality.score)}/100 · {g.label}</span>
          </div>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            <NutRow icon="🥩" label="โปรตีน" v={r.quality.protein} lim={r.limits.protein} unit="g" goal />
            <NutRow icon="🥦" label="ผักผลไม้" v={r.quality.vf} lim={vfGoal} unit="ส่วน" goal digits={1} />
            <NutRow icon="🍬" label="น้ำตาล" v={r.quality.sugar} lim={r.limits.sugar} unit="g" />
            <NutRow icon="🧈" label="ไขมัน" v={r.quality.fat} lim={r.limits.fat} unit="g" />
            <NutRow icon="🧂" label="โซเดียม" v={r.quality.sodium} lim={r.limits.sodium} unit="มก." />
          </ul>
          <p className="mt-1 text-[11px] text-slate-400">เฉลี่ยต่อวัน จาก {r.complete} วันที่บันทึกครบ</p>
        </section>
      )}

      {r.top.length > 0 && (
        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-semibold">🏆 เมนูที่ให้แคลมากสุดของสัปดาห์</h2>
          <ol className="mt-1 divide-y divide-slate-100 text-sm">
            {r.top.map((f, i) => (
              <li key={f.name} className="flex justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">{i + 1}. {f.name} <span className="text-xs text-slate-400">× {f.times}</span></span>
                <span className="shrink-0 text-slate-600">{fmtInt(f.kcal)} kcal</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* ย้อนหลัง */}
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-semibold">📆 ย้อนหลัง {HISTORY} สัปดาห์</h2>
        <p className="text-[11px] text-slate-400">แตะเพื่อดูสัปดาห์นั้น</p>
        <ul className="mt-1 divide-y divide-slate-100">
          {[...reports.values()].filter((w) => w.complete || w.weight !== undefined || w.cardioMin).map((w) => (
            <li key={w.start}>
              <button onClick={() => { setWs(w.start); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                className={`grid w-full grid-cols-[1fr_auto_auto_auto] items-center gap-2 py-2 text-left text-xs ${w.start === r.start ? 'font-semibold text-emerald-700' : 'text-slate-700'}`}>
                <span>{range(w)}</span>
                <span className="w-16 text-right">{w.avgKcal !== undefined ? `${fmtInt(w.avgKcal)}` : '–'}<span className="text-[10px] text-slate-400"> kcal</span></span>
                <span className="w-9 text-right">{w.complete ? `${w.onTarget}/${w.complete}` : '–'}</span>
                <span className={`w-11 text-right ${w.weightChange === undefined ? 'text-slate-400' : w.weightChange <= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                  {w.weightChange !== undefined ? `${w.weightChange > 0 ? '+' : ''}${fmt1(w.weightChange)}` : '–'}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-[10px] text-slate-400">คอลัมน์: แคลเฉลี่ย/วัน · วันที่อยู่ในเป้า · น้ำหนักเปลี่ยน (กก.)</p>
      </section>
    </div>
  )
}

const SPANS = [1, 4, 0] as const // 0 = ทั้งหมด
const SPAN_KEY = 'aieat.weeklyWeightSpan'

/** น้ำหนักเช้าเทียบเย็น: จุด + เส้นต่อเนื่อง ของสัปดาห์ที่เลือก, 4 สัปดาห์ถึงสัปดาห์นั้น หรือทุกค่าที่เคยบันทึก */
function WeightTrend({ weights, start, today }: { weights: WeightLog[]; start: string; today: string }) {
  const [span, setSpanState] = useState<number>(() => {
    try { const v = Number(localStorage.getItem(SPAN_KEY) ?? 1); return v === 4 || v === 0 ? v : 1 } catch { return 1 }
  })
  const setSpan = (v: number) => { setSpanState(v); try { localStorage.setItem(SPAN_KEY, String(v)) } catch { /* ignore */ } }
  const byDate = new Map(weights.filter((w) => w.morningKg || w.eveningKg).map((w) => [w.date, w]))
  const first = [...byDate.keys()].sort()[0]
  const all = span === 0
  const from = all ? (first ?? today) : addDays(start, -7 * (span - 1))
  const to = all ? today : addDays(start, 6)
  const count = Math.max(1, Math.round((new Date(to + 'T12:00').getTime() - new Date(from + 'T12:00').getTime()) / 864e5) + 1)
  const long = count > 300
  const days = [...Array(count).keys()].map((i) => {
    const date = addDays(from, i)
    const w = date <= today ? byDate.get(date) : undefined
    return { date, morning: w?.morningKg || undefined, evening: w?.eveningKg || undefined }
  })
  const am = days.filter((d) => d.morning !== undefined)
  const pm = days.filter((d) => d.evening !== undefined)
  const both = days.filter((d) => d.morning !== undefined && d.evening !== undefined)
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  const gap = both.length ? mean(both.map((d) => d.evening! - d.morning!)) : undefined
  const amChange = am.length >= 2 ? am[am.length - 1].morning! - am[0].morning! : undefined
  const pmChange = pm.length >= 2 ? pm[pm.length - 1].evening! - pm[0].evening! : undefined
  const ch = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt1(Math.abs(v))}`

  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="น้ำหนักเช้าเทียบเย็น">
      <h2 className="font-semibold">⚖️ น้ำหนักเช้า vs เย็น</h2>
      <div className="mb-2 mt-2 grid grid-cols-3 rounded-lg bg-slate-100 p-0.5 text-xs" role="group" aria-label="ช่วงเวลา">
        {SPANS.map((v) => (
          <button key={v} onClick={() => setSpan(v)} aria-pressed={span === v}
            className={`whitespace-nowrap rounded-md px-2 py-1.5 ${span === v ? 'bg-white font-semibold text-slate-800 shadow-sm' : 'text-slate-500'}`}>
            {v === 1 ? '1 สัปดาห์' : v === 4 ? '4 สัปดาห์' : 'ทั้งหมด'}
          </button>
        ))}
      </div>
      {all && first && <p className="mb-1 text-[11px] text-slate-500">ทุกค่าที่บันทึก: {fullDate(first)} – วันนี้ ({count.toLocaleString('th-TH')} วัน)</p>}
      <MorningEveningChart days={days} label={(d, i) => (span === 1 ? `${DOW[i]} ${Number(d.slice(8))}` : long ? monthYear(d) : sd(d))} />
      {(am.length > 0 || pm.length > 0) && (
        <div className="mt-2 grid grid-cols-2 gap-2 text-center text-xs">
          <div className="rounded-xl bg-orange-50 px-2 py-1.5">
            <div className="text-slate-500">เช้าเฉลี่ย ({am.length} วัน)</div>
            <div className="text-base font-semibold text-orange-700">{am.length ? `${fmt1(mean(am.map((d) => d.morning!)))} กก.` : '–'}</div>
            {amChange !== undefined && <div className={amChange <= 0 ? 'text-emerald-700' : 'text-red-600'}>{ch(amChange)} กก. ต้น→ท้ายช่วง</div>}
          </div>
          <div className="rounded-xl bg-blue-50 px-2 py-1.5">
            <div className="text-slate-500">เย็นเฉลี่ย ({pm.length} วัน)</div>
            <div className="text-base font-semibold text-blue-700">{pm.length ? `${fmt1(mean(pm.map((d) => d.evening!)))} กก.` : '–'}</div>
            {pmChange !== undefined && <div className={pmChange <= 0 ? 'text-emerald-700' : 'text-red-600'}>{ch(pmChange)} กก. ต้น→ท้ายช่วง</div>}
          </div>
        </div>
      )}
      {gap !== undefined && (
        <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          💧 เย็น{gap >= 0 ? 'หนักกว่า' : 'เบากว่า'}เช้าเฉลี่ย <b>{fmt1(Math.abs(gap))} กก.</b> ({both.length} วันที่ชั่งทั้งสองเวลา)
          {gap > 2 ? ' — ห่างมากกว่าปกติ อาจกินเค็ม/ดื่มน้ำมากช่วงเย็น' : gap >= 0 ? ' — ปกติ เป็นน้ำและอาหารในท้อง ไม่ใช่ไขมัน' : ''}
        </p>
      )}
      <p className="mt-1 text-[10px] text-slate-400">ใช้น้ำหนักเช้า (หลังตื่น ก่อนกิน) ดูแนวโน้มจริง · เส้นประเชื่อมเช้า–เย็นของวันเดียวกัน · แตะกราฟเพื่อดูค่า</p>
    </section>
  )
}

const fullDate = (d: string) => new Date(d + 'T12:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })
const monthYear = (d: string) => new Date(d + 'T12:00').toLocaleDateString('th-TH', { month: 'short', year: '2-digit' })

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtInt(Math.abs(n))}`
const dayName = (d: string) => new Date(d + 'T12:00').toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'short' })

function DayCell({ d, label }: { d: WeekDaySum; label: string }) {
  const color = d.state === 'ok' ? 'bg-emerald-500' : d.state === 'over' ? 'bg-red-400' : d.state === 'today' ? 'bg-emerald-300' : 'bg-slate-300'
  const h = d.target ? Math.min(d.kcal / d.target, 1.5) / 1.5 : 0
  const counted = d.state === 'ok' || d.state === 'over'
  return (
    <div className="flex flex-col items-center" aria-label={`${label} ${fmtInt(d.kcal)} kcal`}>
      <span className="h-4 text-[11px] leading-4">{d.cheat ? '🍕' : ''}</span>
      <div className={`relative h-12 w-5 overflow-hidden rounded-md ${d.state === 'future' ? 'border border-dashed border-slate-200' : 'bg-slate-100'}`}>
        {d.state !== 'future' && <div className={`absolute inset-x-0 bottom-0 ${color}`} style={{ height: `${h * 100}%` }} />}
        <div className="absolute inset-x-0 border-t border-slate-500/60" style={{ bottom: `${100 / 1.5}%` }} />
      </div>
      <span className="mt-0.5 text-[11px] text-slate-600">{label}</span>
      <span className={`text-[9px] leading-3 ${counted ? (d.kcal > d.target ? 'text-red-600' : 'text-emerald-700') : 'text-slate-400'}`}>
        {counted ? signed(d.kcal - d.target) : d.state === 'today' ? fmtInt(d.kcal) : d.state === 'incomplete' ? 'ไม่ครบ' : d.state === 'none' ? '–' : ''}
      </span>
    </div>
  )
}

function NutRow({ icon, label, v, lim, unit, goal, digits = 0 }: { icon: string; label: string; v: number; lim: number; unit: string; goal?: boolean; digits?: number }) {
  const ok = goal ? v >= lim * 0.9 : v <= lim * 1.1
  const tag = goal ? (ok ? 'ดี' : 'ขาด') : ok ? 'ดี' : 'เกิน'
  const n = (x: number) => (digits ? x.toFixed(digits) : fmtInt(x))
  return (
    <li className="flex items-center gap-2 py-1.5">
      <span>{icon}</span>
      <span className="flex-1">{label}</span>
      <span className="text-slate-600">{n(v)} <span className="text-xs text-slate-400">/ {goal ? 'เป้า' : 'ไม่เกิน'} {n(lim)} {unit}</span></span>
      <span className={`w-9 rounded-full py-0.5 text-center text-[10px] font-semibold ${ok ? 'bg-emerald-100 text-emerald-700' : goal ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-700'}`}>{tag}</span>
    </li>
  )
}

function Tile({ label, value, unit, sub, tone }: { label: string; value: string; unit: string; sub: string; tone?: 'good' | 'warn' }) {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-0.5 flex items-baseline gap-1">
        <span className={`text-2xl font-bold ${tone === 'good' ? 'text-emerald-700' : tone === 'warn' ? 'text-amber-600' : 'text-slate-800'}`}>{value}</span>
        <span className="text-xs text-slate-500">{unit}</span>
      </div>
      <div className="mt-0.5 text-[11px] text-slate-400">{sub}</div>
    </div>
  )
}
