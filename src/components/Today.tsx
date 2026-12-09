import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, MEALS, type Meal, type MealEntry, type Profile } from '../lib/db'
import { calorieTarget, fmtInt, latestWeight } from '../lib/calc'
import { addDays, formatThaiDate } from '../lib/date'
import { useFollowToday, useToday } from '../lib/useToday'
import Ring from './Ring'
import { useSync } from '../lib/sync'
import { addMonths } from '../lib/plan'
import { useMeasuredBmr } from '../lib/body'
import { dayGoal, exerciseBonus, exerciseGoalFor, type DayGoal } from '../lib/exercise'
import { isDue, useReminderCfg } from '../lib/reminder'
import WeightCard from './WeightCard'
import WeekCard from './WeekCard'
import AddFoodSheet from './AddFoodSheet'
import AddActivitySheet from './AddActivitySheet'
import ActivityList from './ActivityList'
import { EntryNutrients, NutrientsCard, SodiumWaterNote, useCustomIndex } from './Nutrition'
import { dailyLimits, entryNutrients, type CustomIndex } from '../lib/nutrition'
import EditEntrySheet from './EditEntrySheet'
import { entryTime } from '../lib/quality'
import { cheatId, cheatQuota, monthEnd, monthStart, setCheat, useCheatsBetween } from '../lib/cheat'

export default function Today({ profile, onOpenAccount, onOpenStats }: { profile: Profile; onOpenAccount?: () => void; onOpenStats?: () => void }) {
  const today = useToday()
  const [date, setDate] = useFollowToday(today, (t) => t)
  const [adding, setAdding] = useState<Meal | null>(null)
  const [addingAct, setAddingAct] = useState(false)
  const acts = useLiveQuery(() => db.activities.where('date').equals(date).sortBy('createdAt'), [date]) ?? []
  const burned = acts.reduce((s, a) => s + a.kcal, 0)
  const entries = useLiveQuery(() => db.entries.where('date').equals(date).sortBy('createdAt'), [date]) ?? []
  const weights = useLiveQuery(() => db.weights.toArray(), []) ?? []
  const measured = useMeasuredBmr(profile)

  const weight = latestWeight(weights, date) ?? profile.startWeight
  const tgt = calorieTarget(profile, weight, measured, date)
  const base = tgt.target
  const bonusKcal = exerciseBonus(profile, date, burned)
  const target = base + bonusKcal
  const adj = profile.adjust && date >= profile.adjust.since ? profile.adjust : undefined
  const goal = dayGoal(profile, date, acts)
  const exGoal = date === today ? exerciseGoalFor(profile, date, acts) : undefined
  const rcfg = useReminderCfg()
  const now = useNow()
  const showNudge = !!exGoal && exGoal.done < exGoal.total && isDue(rcfg, now)
  const eaten = entries.reduce((s, e) => s + e.kcalPerUnit * e.qty, 0)
  const remaining = target - eaten
  const isToday = date === today
  const limits = dailyLimits(profile, weight, base)
  const custom = useCustomIndex()
  const monthCheats = useCheatsBetween(monthStart(date), monthEnd(date)) ?? []
  const quota = cheatQuota(profile)
  const cheatSet = new Set(monthCheats.map((c) => c.id))

  async function toggleCheat(meal: Meal) {
    const on = !cheatSet.has(cheatId(date, meal))
    if (on && monthCheats.length >= quota &&
      !confirm(`เดือนนี้ใช้ cheat meal ครบ ${quota} มื้อตามแผนแล้ว\nยังจะบันทึกมื้อนี้เป็น cheat ไหม? (จะนับเป็นเกินแผน)`)) return
    await setCheat(date, meal, on)
  }

  return (
    <div className="px-4 pt-4">
      <CloudBanner onOpen={onOpenAccount} />
      {showNudge && (
        <div className="mb-3 flex items-center gap-2 rounded-2xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm" role="status">
          <span className="text-xl">⏰</span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-orange-900">ยังออกกำลังไม่ครบเป้าวันนี้ — เหลืออีก {exGoal!.total - exGoal!.done} นาที</div>
            <div className="truncate text-xs text-orange-800">{exGoal!.label}</div>
          </div>
          <button onClick={() => setAddingAct(true)} className="shrink-0 rounded-lg bg-orange-600 px-2.5 py-1.5 text-xs font-semibold text-white">บันทึก</button>
        </div>
      )}
      {/* ตัวเลือกวันที่ */}
      <div className="flex items-center justify-between">
        <button onClick={() => setDate(addDays(date, -1))} className="rounded-full px-3 py-1 text-2xl text-slate-500" aria-label="วันก่อนหน้า">‹</button>
        <div className="text-center">
          <div className="text-lg font-semibold">{isToday ? 'วันนี้' : formatThaiDate(date)}</div>
          {isToday ? (
            <div className="text-xs text-slate-500">{formatThaiDate(date)}</div>
          ) : (
            <button onClick={() => setDate(today)} className="text-xs text-emerald-700 underline">กลับไปวันนี้</button>
          )}
        </div>
        <button
          onClick={() => setDate(addDays(date, 1))}
          disabled={isToday}
          className="rounded-full px-3 py-1 text-2xl text-slate-500 disabled:opacity-20"
          aria-label="วันถัดไป"
        >›</button>
      </div>

      {/* สรุปแคลอรี่ */}
      <section className="mt-3 flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm">
        <div className="relative">
          <Ring value={eaten} max={target} />
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className={`text-2xl font-bold ${remaining < 0 ? 'text-red-600' : 'text-slate-800'}`}>
              {fmtInt(Math.abs(remaining))}
            </div>
            <div className="text-[11px] text-slate-500">{remaining < 0 ? 'kcal เกินเป้า' : 'kcal เหลือ'}</div>
          </div>
        </div>
        <div className="flex-1 space-y-2 text-sm">
          <Stat label="เป้าหมาย" value={`${fmtInt(target)} kcal`} />
          {bonusKcal > 0 && <Stat label="รวมออกกำลังกาย" value={`+${fmtInt(bonusKcal)}`} />}
          <Stat label="กินไปแล้ว" value={`${fmtInt(eaten)} kcal`} />
          {profile.planMonths && profile.planStartDate && (
            <div className="text-[11px] text-emerald-700">🎯 แผน {profile.planMonths} เดือน · ถึงเป้า {formatThaiDate(addMonths(profile.planStartDate, profile.planMonths))}</div>
          )}
          {adj && (adj.kcal !== 0 || adj.walkMin > 0) && (
            <div className="text-[11px] text-sky-700">
              🧭 แผนปรับ{tgt.adjust !== 0 && ` ${tgt.adjust > 0 ? '+' : '−'}${fmtInt(Math.abs(tgt.adjust))} kcal`}{adj.walkMin > 0 && ` · เดินเร็ว ${adj.walkMin} นาที/วัน`}
            </div>
          )}
          <div className={`text-[11px] ${monthCheats.length > quota ? 'text-red-600' : 'text-orange-700'}`}>
            🍕 Cheat เดือนนี้ {monthCheats.length}/{quota} มื้อ{monthCheats.length > quota && ' (เกินแผน)'}
          </div>
          <div className="space-y-1 pt-1">
            {MEALS.map((m) => {
              const k = entries.filter((e) => e.meal === m.key).reduce((s, e) => s + e.kcalPerUnit * e.qty, 0)
              return (
                <div key={m.key} className="flex justify-between text-xs text-slate-500">
                  <span>{m.icon} {m.label}</span>
                  <span>{fmtInt(k)}</span>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      <WeekCard profile={profile} weights={weights} date={date} today={today} measured={measured} onPick={setDate} />

      <NutrientsCard entries={entries} limits={limits} onOpenStats={onOpenStats} />
      <SodiumWaterNote date={date} weights={weights} limit={limits.sodium} />

      <WeightCard date={date} weights={weights} profile={profile} />

      <section className="mt-3 rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">🏃 ออกกำลังกาย</h2>
          <span className="text-sm text-slate-500">
            {acts.reduce((s, a) => s + a.minutes, 0)} นาที · {fmtInt(burned)} kcal
          </span>
        </div>
        {goal && <ExerciseGoal goal={goal} burn={adj!.burn} eatBack={!!profile.addExercise} isToday={isToday} />}
        <ActivityList items={acts} />
        <button
          onClick={() => setAddingAct(true)}
          className="mt-2 w-full rounded-xl border border-dashed border-orange-300 py-2 text-sm font-medium text-orange-700 active:bg-orange-50"
        >
          + บันทึกกิจกรรม
        </button>
      </section>

      {/* มื้ออาหาร */}
      {MEALS.map((m) => {
        const list = entries.filter((e) => e.meal === m.key)
        const total = list.reduce((s, e) => s + e.kcalPerUnit * e.qty, 0)
        const cheat = cheatSet.has(cheatId(date, m.key))
        const nth = cheat ? [...monthCheats].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt).findIndex((c) => c.id === cheatId(date, m.key)) + 1 : 0
        return (
          <section key={m.key} className={`mt-3 rounded-2xl bg-white p-4 shadow-sm ${cheat ? 'ring-2 ring-orange-300' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{m.icon} {m.label}</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleCheat(m.key)}
                  aria-pressed={cheat}
                  className={`rounded-full border px-2 py-0.5 text-[11px] ${cheat ? 'border-orange-400 bg-orange-100 font-semibold text-orange-800' : 'border-slate-200 text-slate-400'}`}
                >🍕 {cheat ? 'Cheat meal' : 'Cheat?'}</button>
                <span className="text-sm text-slate-500">{fmtInt(total)} kcal</span>
              </div>
            </div>
            {cheat && (
              <p className={`mt-1 text-[11px] ${nth > quota ? 'text-red-600' : 'text-orange-700'}`}>
                Cheat มื้อที่ {nth} จาก {quota} ของเดือนนี้{nth > quota ? ' — เกินแผนแล้ว' : ''} · ยังบันทึกอาหารตามจริงนะ จะได้รู้ว่ากระทบแผนแค่ไหน
              </p>
            )}
            {list.length > 0 && (
              <ul className="mt-2 divide-y divide-slate-100">
                {list.map((e) => <EntryRow key={e.id} entry={e} custom={custom} />)}
              </ul>
            )}
            <button
              onClick={() => setAdding(m.key)}
              className="mt-2 w-full rounded-xl border border-dashed border-emerald-400 py-2 text-sm font-medium text-emerald-700 active:bg-emerald-50"
            >
              + เพิ่มอาหาร
            </button>
          </section>
        )
      })}

      {adding && <AddFoodSheet date={date} meal={adding} onClose={() => setAdding(null)} />}
      {addingAct && <AddActivitySheet date={date} profile={profile} onClose={() => setAddingAct(false)} />}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-slate-500">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  )
}

function EntryRow({ entry: e, custom }: { entry: MealEntry; custom: CustomIndex }) {
  const [editing, setEditing] = useState(false)
  const step = async (d: number) => {
    const qty = Math.round((e.qty + d) * 2) / 2
    if (qty <= 0) return
    await db.entries.update(e.id!, { qty })
  }
  return (
    <li className="flex items-center gap-2 py-2">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <input type="time" value={e.time ?? entryTime(e) ?? ''} onChange={(ev) => db.entries.update(e.id!, { time: ev.target.value || undefined })}
            className="w-[4.6rem] shrink-0 rounded border-0 bg-slate-100 px-1 text-[11px] text-slate-600 [&::-webkit-calendar-picker-indicator]:hidden" aria-label={`เวลาที่กิน ${e.name}`} />
          <button onClick={() => setEditing(true)} className="min-w-0 truncate text-left text-sm" aria-label={`แก้ไข ${e.name}`}>
            {e.name} <span className="text-[11px] text-slate-300">✏️</span>
          </button>
        </div>
        <button onClick={() => setEditing(true)} tabIndex={-1} className="block text-left text-xs leading-snug text-slate-500">
          {fmtInt(e.kcalPerUnit * e.qty)} kcal<EntryNutrients n={entryNutrients(e, custom)} />
        </button>
      </div>
      <div className="flex items-center rounded-lg border border-slate-200 text-sm">
        <button onClick={() => step(-0.5)} className="px-2 py-1 text-slate-500" aria-label="ลดจำนวน">−</button>
        <span className="min-w-14 text-center text-xs">{e.qty} {e.unit}</span>
        <button onClick={() => step(0.5)} className="px-2 py-1 text-slate-500" aria-label="เพิ่มจำนวน">+</button>
      </div>
      <button
        onClick={() => db.entries.delete(e.id!)}
        className="px-1 text-lg text-slate-300 hover:text-red-500"
        aria-label={`ลบ ${e.name}`}
      >×</button>
      {editing && <EditEntrySheet entry={e} custom={custom} onClose={() => setEditing(false)} />}
    </li>
  )
}

const BANNER_KEY = 'aieat.cloudBanner.hidden'
function CloudBanner({ onOpen }: { onOpen?: () => void }) {
  const sync = useSync()
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(BANNER_KEY) === '1' } catch { return false }
  })
  if (hidden || sync.status !== 'signed-out' || !onOpen) return null
  return (
    <div className="mb-3 flex items-center gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm">
      <span className="text-xl">☁️</span>
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className="block font-semibold text-sky-900">สมัคร / เข้าสู่ระบบ เพื่อเก็บข้อมูลบนคลาวด์</span>
        <span className="block text-xs text-sky-800">ไม่หายเมื่อเปลี่ยนมือถือ ใช้ได้หลายเครื่อง ›</span>
      </button>
      <button
        onClick={() => { setHidden(true); try { localStorage.setItem(BANNER_KEY, '1') } catch { /* ignore */ } }}
        className="px-1 text-lg text-sky-400" aria-label="ซ่อน"
      >×</button>
    </div>
  )
}

const PART_ICON = { cardio: '🚶', strength: '🏋️', flex: '🧘' } as const

function ExerciseGoal({ goal, burn, eatBack, isToday }: { goal: DayGoal; burn: number; eatBack: boolean; isToday: boolean }) {
  const left = Math.max(0, goal.total - goal.done)
  const done = left === 0
  return (
    <div className="mt-2 flex items-center gap-3 rounded-xl bg-sky-50 p-3" aria-label="เป้าออกกำลังกายวันนี้">
      <div className="relative">
        <Ring value={goal.done} max={goal.total} size={96} goal />
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className={`text-lg font-bold ${done ? 'text-emerald-700' : 'text-slate-800'}`}>{done ? '✓' : left}</div>
          <div className="text-[10px] text-slate-500">{done ? 'ครบแล้ว' : 'นาทีที่เหลือ'}</div>
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-sky-900">🧭 {isToday ? 'วันนี้' : 'วันนั้น'}ต้องออกกำลัง {goal.total} นาที</div>
        <ul className="mt-1 space-y-1 text-xs">
          {goal.parts.map((p) => (
            <li key={p.cat}>
              <div className="flex justify-between gap-2">
                <span className="truncate text-slate-700">{PART_ICON[p.cat]} {p.label}</span>
                <span className={p.done >= p.minutes ? 'font-semibold text-emerald-700' : 'text-slate-500'}>{Math.min(p.done, 999)}/{p.minutes}{p.done >= p.minutes ? ' ✅' : ''}</span>
              </div>
              <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-white">
                <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.min(1, p.done / p.minutes) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-[10px] leading-tight text-slate-500">
          รวมเดินเร็วตามแผนปรับ (~{fmtInt(burn)} kcal){eatBack ? ' — ไม่นำไปเพิ่มงบกิน' : ''} + แผนรายสัปดาห์ของวันนี้
        </p>
      </div>
    </div>
  )
}

/** เวลาปัจจุบันที่อัปเดตทุกนาที (ใช้ตัดสินว่าเลยเวลาเตือนหรือยัง) */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const iv = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(iv)
  }, [])
  return now
}
