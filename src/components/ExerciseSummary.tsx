import { useState } from 'react'
import type { ActivityLog, PlanAdjust } from '../lib/db'
import { fmtInt } from '../lib/calc'
import { addDays, formatThaiDate } from '../lib/date'
import { weekStart } from '../lib/stats'
import { CAT_LABEL, DISTANCE_TYPES, fmtClock, type ActCat } from '../lib/exercise'
import { CATS, CAT_COLOR, addMonths, between, catOf, finishedWeeks, monthEnd, monthStart, streaks, sumActs, weekMet, type ExSum } from '../lib/exerciseStats'

type View = 'week' | 'month' | 'all'
const VIEW_KEY = 'aieat.exSummary'
const VIEWS: { key: View; label: string }[] = [
  { key: 'week', label: 'สัปดาห์' }, { key: 'month', label: 'เดือน' }, { key: 'all', label: 'ทั้งหมด' },
]
const DOW_SHORT = ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา']

const days = (from: string, to: string) => Math.round((new Date(to + 'T12:00').getTime() - new Date(from + 'T12:00').getTime()) / 864e5) + 1
const range = (from: string, to: string) => [...Array(Math.max(0, days(from, to))).keys()].map((i) => addDays(from, i))
const monthName = (d: string, year = true) => new Date(d + 'T12:00').toLocaleDateString('th-TH', { month: year ? 'long' : 'short', ...(year ? { year: 'numeric' } : { year: '2-digit' }) })
const short = (d: string) => new Date(d + 'T12:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
export const fmtMin = (m: number) => (m < 60 ? `${m} นาที` : `${Math.floor(m / 60)} ชม.${m % 60 ? ` ${m % 60} นาที` : ''}`)
const fmtKm = (k: number) => (Math.round(k * 10) / 10).toLocaleString('th-TH')
const kmBy = (acts: ActivityLog[], gait: 'run' | 'walk') => acts.filter((a) => a.km && DISTANCE_TYPES[a.type]?.gait === gait).reduce((s, a) => s + a.km!, 0)
const bestPace = (acts: ActivityLog[]) => {
  const ps = acts.filter((a) => a.km && a.paceSec && DISTANCE_TYPES[a.type]?.gait === 'run').map((a) => a.paceSec!)
  return ps.length ? fmtClock(Math.min(...ps)) : undefined
}
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmtInt(Math.abs(n))}`

export default function ExerciseSummary({ acts, today, ws, setWs, aerobicTarget, strengthTarget, baseAerobic, adj }: {
  acts: ActivityLog[]; today: string; ws: string; setWs: (d: string) => void
  aerobicTarget: number; strengthTarget: number; baseAerobic: number; adj?: PlanAdjust
}) {
  const [view, setViewState] = useState<View>(() => {
    try { const v = localStorage.getItem(VIEW_KEY); return v === 'month' || v === 'all' ? v : 'week' } catch { return 'week' }
  })
  const setView = (v: View) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v) } catch { /* ignore */ } }
  const [ms, setMs] = useState(() => monthStart(today))
  const thisWeek = weekStart(today)
  const thisMonth = monthStart(today)

  let from: string, to: string, prevFrom: string | undefined, prevTo: string | undefined
  if (view === 'week') { from = ws; to = addDays(ws, 6); prevFrom = addDays(ws, -7); prevTo = addDays(ws, -1) }
  else if (view === 'month') { from = ms; to = monthEnd(ms); prevFrom = addMonths(ms, -1); prevTo = monthEnd(prevFrom) }
  else { from = acts.reduce((m, a) => (a.date < m ? a.date : m), today); to = today }

  const inRange = between(acts, from, to)
  const s = sumActs(inRange)
  // ช่วงที่ยังไม่จบ: นับเฉพาะวันที่ผ่านมาแล้ว และเทียบกับช่วงเดียวกัน (จำนวนวันเท่ากัน) ของรอบก่อน
  const ongoing = to > today
  const span = days(from, ongoing ? today : to)
  if (prevFrom && ongoing) prevTo = [prevTo!, addDays(prevFrom, span - 1)].sort()[0]
  const prev = prevFrom ? sumActs(between(acts, prevFrom, prevTo!)) : undefined
  const fullSpan = days(from, to)

  // กราฟแท่ง: สัปดาห์ = รายวัน 7 แท่ง, เดือน = รายวัน, ทั้งหมด = รายสัปดาห์ (ยาวเกิน 26 สัปดาห์ → รายเดือน)
  let bars: { key: string; label: string; acts: ActivityLog[]; future?: boolean }[]
  let unitBar = 'วัน'
  if (view !== 'all') {
    bars = range(from, to).map((d, i) => ({
      key: d,
      label: view === 'week' ? DOW_SHORT[i] : Number(d.slice(8)) % 5 === 1 || i === 0 ? String(Number(d.slice(8))) : '',
      acts: inRange.filter((a) => a.date === d),
      future: d > today,
    }))
  } else {
    const weeks: string[] = []
    for (let w = weekStart(from); w <= today; w = addDays(w, 7)) weeks.push(w)
    if (weeks.length > 26) {
      const months: string[] = []
      for (let m = monthStart(from); m <= today; m = addMonths(m, 1)) months.push(m)
      unitBar = 'เดือน'
      bars = months.map((m, i) => ({ key: m, label: i % Math.ceil(months.length / 6) === 0 ? monthName(m, false) : '', acts: between(acts, m, monthEnd(m)) }))
    } else {
      unitBar = 'สัปดาห์'
      bars = weeks.map((w, i) => ({ key: w, label: i % Math.max(1, Math.ceil(weeks.length / 6)) === 0 ? short(w) : '', acts: between(acts, w, addDays(w, 6)) }))
    }
  }

  const fw = view === 'week' ? [] : finishedWeeks(from, view === 'all' ? today : to, today)
  const met = fw.filter((w) => weekMet(acts, w, baseAerobic, strengthTarget)).length
  const st = streaks(acts, today)
  const monthAerobicGoal = Math.round((baseAerobic * fullSpan) / 7 / 10) * 10

  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="สรุปการออกกำลังกาย">
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-sm" role="tablist">
        {VIEWS.map((v) => (
          <button key={v.key} role="tab" aria-selected={view === v.key} onClick={() => setView(v.key)}
            className={`rounded-lg py-1.5 ${view === v.key ? 'bg-white font-semibold text-emerald-700 shadow-sm' : 'text-slate-600'}`}>{v.label}</button>
        ))}
      </div>

      {view === 'all' ? (
        <div className="my-3 text-center">
          <div className="font-semibold">ทั้งหมดที่บันทึก</div>
          <div className="text-xs text-slate-500">{acts.length ? `${formatThaiDate(from)} – วันนี้ (${fmtInt(span)} วัน)` : 'ยังไม่มีบันทึก'}</div>
        </div>
      ) : (
        <div className="my-3 flex items-center justify-between">
          <button onClick={() => (view === 'week' ? setWs(addDays(ws, -7)) : setMs(addMonths(ms, -1)))} className="px-2 text-xl text-slate-500"
            aria-label={view === 'week' ? 'สัปดาห์ก่อน' : 'เดือนก่อน'}>‹</button>
          <div className="text-center">
            {view === 'week' ? (
              <>
                <div className="font-semibold">{ws === thisWeek ? 'สัปดาห์นี้' : 'สัปดาห์'}</div>
                <div className="text-xs text-slate-500">{formatThaiDate(from)} – {formatThaiDate(to)}</div>
              </>
            ) : (
              <>
                <div className="font-semibold">{ms === thisMonth ? 'เดือนนี้' : 'เดือน'}</div>
                <div className="text-xs text-slate-500">{monthName(ms)}</div>
              </>
            )}
          </div>
          <button onClick={() => (view === 'week' ? setWs(addDays(ws, 7)) : setMs(addMonths(ms, 1)))}
            disabled={view === 'week' ? ws >= thisWeek : ms >= thisMonth} className="px-2 text-xl text-slate-500 disabled:opacity-20"
            aria-label={view === 'week' ? 'สัปดาห์ถัดไป' : 'เดือนถัดไป'}>›</button>
        </div>
      )}

      {/* เป้าหมาย */}
      {view === 'week' && (
        <>
          <Progress label="คาร์ดิโอ + กีฬา" value={s.cardioMin} target={aerobicTarget} unit="นาที" />
          {adj && <p className="-mt-1 mb-2 text-[11px] text-sky-700">🧭 รวมแผนปรับ: เดินเร็ว/คาร์ดิโอวันละ {adj.walkMin} นาที (~{fmtInt(adj.burn)} kcal/วัน)</p>}
          <Progress label="เวท / สร้างกล้ามเนื้อ" value={s.strengthDays} target={strengthTarget} unit="วัน" />
        </>
      )}
      {view === 'month' && (
        <>
          <Progress label="คาร์ดิโอ + กีฬา (ทั้งเดือน)" value={s.cardioMin} target={monthAerobicGoal} unit="นาที" />
          {fw.length > 0
            ? <Progress label="สัปดาห์ที่ครบเป้า WHO" value={met} target={fw.length} unit="สัปดาห์" />
            : <p className="mt-2 text-xs text-slate-400">ยังไม่มีสัปดาห์ที่จบในเดือนนี้</p>}
        </>
      )}
      {view === 'all' && acts.length > 0 && (
        <div className="grid grid-cols-3 gap-2 text-center">
          <Tile label="ครบเป้า WHO" value={fw.length ? `${met}/${fw.length}` : '–'} unit={fw.length ? `สัปดาห์ (${Math.round((met / fw.length) * 100)}%)` : 'สัปดาห์'} />
          <Tile label="ขยับติดกันตอนนี้" value={String(st.current)} unit="วัน" />
          <Tile label="ติดกันนานสุด" value={String(st.longest)} unit="วัน" />
        </div>
      )}

      {/* ตัวเลขรวม */}
      <div className="mt-3 grid grid-cols-2 gap-2 text-center">
        <Tile label="เวลารวม" value={fmtInt(s.minutes)} unit={`นาที${s.minutes >= 60 ? ` (${fmtMin(s.minutes)})` : ''}`} />
        <Tile label="เผาผลาญ" value={fmtInt(s.kcal)} unit={`kcal${s.kcal >= 1500 ? ` ≈ ไขมัน ${(s.kcal / 7700).toFixed(1)} กก.` : ''}`} />
        <Tile label="วันที่ขยับ" value={`${s.activeDays}/${span}`} unit={`วัน (${span ? Math.round((s.activeDays / span) * 100) : 0}%)`} />
        <Tile label="จำนวนครั้ง" value={String(s.sessions)} unit={`ครั้ง · เวท ${s.strengthDays} วัน`} />
      </div>
      {s.km > 0 && (
        <p className="mt-2 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-900">
          📏 ระยะวิ่ง/เดินที่บันทึก <b>{fmtKm(s.km)} กม.</b>{kmBy(inRange, 'run') > 0 && kmBy(inRange, 'walk') > 0 ? ` (วิ่ง ${fmtKm(kmBy(inRange, 'run'))} · เดิน ${fmtKm(kmBy(inRange, 'walk'))})` : ''}
          {bestPace(inRange) && ` · pace วิ่งดีสุด ${bestPace(inRange)}/กม.`}
        </p>
      )}
      {prev && (prev.minutes > 0 || s.minutes > 0) && (
        <p className={`mt-2 rounded-xl px-3 py-2 text-xs ${s.minutes >= prev.minutes ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>
          {s.minutes >= prev.minutes ? '📈' : '📉'} เทียบ{ongoing ? 'ช่วงเดียวกันของ' : ''}{view === 'week' ? 'สัปดาห์' : 'เดือน'}ก่อน{ongoing ? ` (${span} วันแรก)` : ''}: เวลา {signed(s.minutes - prev.minutes)} นาที · เผาผลาญ {signed(s.kcal - prev.kcal)} kcal · ขยับ {signed(s.activeDays - prev.activeDays)} วัน
        </p>
      )}
      {view === 'all' && bars.length > 1 && (
        <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          เฉลี่ยต่อสัปดาห์: {fmtInt((s.minutes / span) * 7)} นาที · {fmtInt((s.kcal / span) * 7)} kcal · ขยับ {((s.activeDays / span) * 7).toFixed(1)} วัน
        </p>
      )}

      {s.sessions > 0 && (
        <>
          <Bars bars={bars} unit={unitBar} />
          <CatBreakdown s={s} />
          <TopTypes s={s} limit={view === 'all' ? 8 : 5} />
        </>
      )}
      {s.sessions === 0 && <p className="mt-3 text-center text-sm text-slate-400">ยังไม่มีกิจกรรมในช่วงนี้</p>}
    </section>
  )
}

function Bars({ bars, unit }: { bars: { key: string; label: string; acts: ActivityLog[]; future?: boolean }[]; unit: string }) {
  const [sel, setSel] = useState<string | null>(null)
  const tot = bars.map((b) => b.acts.reduce((s, a) => s + a.minutes, 0))
  const max = Math.max(30, ...tot)
  const few = bars.length <= 8
  const pick = sel ? bars.findIndex((b) => b.key === sel) : -1
  return (
    <div className="mt-4">
      <div className="mb-1 flex items-baseline justify-between text-xs text-slate-500">
        <span>นาทีต่อ{unit}</span>
        {pick >= 0 && <span className="font-medium text-slate-700">{bars[pick].label || short(bars[pick].key)}{unit !== 'วัน' ? ` (${short(bars[pick].key)})` : ''}: {tot[pick]} นาที</span>}
      </div>
      <div className="flex h-28 items-end gap-[2px]" role="img" aria-label={`กราฟนาทีออกกำลังกายต่อ${unit}`}>
        {bars.map((b, i) => {
          const byCat = CATS.map((c) => [c, b.acts.filter((a) => catOf(a) === c).reduce((s, a) => s + a.minutes, 0)] as const)
          return (
            <button key={b.key} onClick={() => setSel(sel === b.key ? null : b.key)} aria-label={`${b.key} ${tot[i]} นาที`}
              className={`relative flex h-full min-w-0 flex-1 flex-col justify-end ${sel === b.key ? 'rounded-sm ring-2 ring-slate-300' : ''}`}>
              {few && tot[i] > 0 && <span className="mb-0.5 text-center text-[9px] leading-none text-slate-500">{tot[i]}</span>}
              <div className={`flex w-full flex-col-reverse overflow-hidden rounded-t ${b.future ? 'border border-dashed border-slate-200' : ''}`}
                style={{ height: `${b.future ? 6 : Math.max(tot[i] ? 4 : 2, (tot[i] / max) * 100)}%`, background: tot[i] ? undefined : '#eef0ee' }}>
                {byCat.map(([c, m]) => (m ? <div key={c} style={{ height: `${(m / tot[i]) * 100}%`, background: CAT_COLOR[c] }} /> : null))}
              </div>
            </button>
          )
        })}
      </div>
      <div className="mt-1 flex gap-[2px] text-[9px] text-slate-400">
        {bars.map((b) => <span key={b.key} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">{b.label}</span>)}
      </div>
    </div>
  )
}

function CatBreakdown({ s }: { s: ExSum }) {
  const cats = CATS.filter((c) => s.byCat[c] > 0)
  return (
    <div className="mt-4">
      <div className="text-xs text-slate-500">แยกตามประเภท</div>
      <div className="mt-1 flex h-3 overflow-hidden rounded-full">
        {cats.map((c) => <div key={c} style={{ width: `${(s.byCat[c] / s.minutes) * 100}%`, background: CAT_COLOR[c] }} />)}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
        {cats.map((c) => (
          <span key={c} className="inline-flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full" style={{ background: CAT_COLOR[c] }} />
            {CAT_LABEL[c as ActCat]} {fmtMin(s.byCat[c])} ({Math.round((s.byCat[c] / s.minutes) * 100)}%)
          </span>
        ))}
      </div>
    </div>
  )
}

function TopTypes({ s, limit }: { s: ExSum; limit: number }) {
  const top = s.byType.slice(0, limit)
  const max = top[0]?.minutes || 1
  return (
    <div className="mt-4">
      <div className="text-xs text-slate-500">กิจกรรมที่ทำมากสุด</div>
      <ul className="mt-1 space-y-1.5">
        {top.map((t) => (
          <li key={t.key} className="text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate">{t.icon} {t.name} <span className="text-xs text-slate-400">× {t.sessions}</span></span>
              <span className="shrink-0 text-xs text-slate-600">{t.km ? `${fmtKm(t.km)} กม. · ` : ''}{fmtMin(t.minutes)} · {fmtInt(t.kcal)} kcal</span>
            </div>
            <div className="mt-0.5 h-1.5 rounded-full bg-slate-100">
              <div className="h-1.5 rounded-full" style={{ width: `${(t.minutes / max) * 100}%`, background: CAT_COLOR[t.cat] }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Progress({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  const pct = Math.min(1, target ? value / target : 0)
  return (
    <div className="mt-2">
      <div className="flex justify-between text-sm">
        <span className="text-slate-600">{label}</span>
        <span><b>{fmtInt(value)}</b> / {fmtInt(target)} {unit} {value >= target && '✅'}</span>
      </div>
      <div className="mt-1 h-2.5 rounded-full bg-slate-100">
        <div className="h-2.5 rounded-full" style={{ width: `${pct * 100}%`, background: value >= target ? '#10b981' : '#2a78d6' }} />
      </div>
    </div>
  )
}

function Tile({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-1 py-2">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="text-lg font-bold leading-tight">{value}</div>
      <div className="text-[10px] text-slate-500">{unit}</div>
    </div>
  )
}
