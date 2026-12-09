// สรุปรายสัปดาห์ (จันทร์–อาทิตย์) แบบอ่านง่าย: แคล น้ำหนัก ออกกำลังกาย คุณภาพอาหาร และเทียบกับสัปดาห์ก่อน
import type { ActivityLog, CheatMeal, MealEntry, Profile, WeightLog } from './db'
import { calorieTarget, latestWeight, type MeasuredBmr } from './calc'
import { addDays } from './date'
import { summarizeDays, topFoods } from './stats'
import { dailyLimits, type CustomIndex, type Limits } from './nutrition'
import { dayQuality, incompleteDays, VF_GOAL } from './quality'
import { typeOf } from './exercise'

export interface WeekDaySum { date: string; kcal: number; target: number; state: 'ok' | 'over' | 'incomplete' | 'none' | 'future' | 'today'; cheat: boolean }

export interface WeekReport {
  start: string
  end: string
  days: WeekDaySum[]
  /** วันที่บันทึกครบ (ไม่นับวันนี้) */
  complete: number
  onTarget: number
  avgKcal?: number
  avgTarget: number
  /** รวมกิน − รวมเป้า ของวันที่บันทึกครบ (+ = เกิน) */
  net: number
  weight?: number
  weightChange?: number
  cardioMin: number
  strengthDays: number
  burned: number
  cheats: number
  quality?: { score: number; protein: number; sugar: number; fat: number; sodium: number; vf: number }
  limits: Limits
  top: { name: string; kcal: number; times: number }[]
  best?: WeekDaySum
  worst?: WeekDaySum
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined)

export function weekReport(args: {
  profile: Profile; weights: WeightLog[]; entries: MealEntry[]; acts: ActivityLog[]; cheats: CheatMeal[]
  start: string; today: string; measured?: MeasuredBmr; bonus?: Map<string, number>; custom?: CustomIndex
}): WeekReport {
  const { profile, weights, entries, acts, cheats, start, today, measured, bonus, custom } = args
  const end = addDays(start, 6)
  const dates = [...Array(7).keys()].map((i) => addDays(start, i))
  const inWeek = entries.filter((e) => e.date >= start && e.date <= end)
  const sums = summarizeDays(profile, weights, inWeek, dates, measured, bonus)
  const inc = incompleteDays(sums, inWeek, today, profile.lowDays)
  const cheatDays = new Set(cheats.filter((c) => c.date >= start && c.date <= end).map((c) => c.date))
  const days: WeekDaySum[] = sums.map((d) => ({
    date: d.date, kcal: d.kcal, target: d.target, cheat: cheatDays.has(d.date),
    state: d.date > today ? 'future' : d.date === today ? 'today' : !d.logged ? 'none' : inc.has(d.date) ? 'incomplete' : d.kcal > d.target ? 'over' : 'ok',
  }))
  const done = days.filter((d) => d.state === 'ok' || d.state === 'over')
  const ws = weights.filter((w) => w.date >= start && w.date <= end && w.morningKg).map((w) => w.morningKg!)
  const prevWs = weights.filter((w) => w.date >= addDays(start, -7) && w.date < start && w.morningKg).map((w) => w.morningKg!)
  const weight = avg(ws)
  const prevWeight = avg(prevWs)
  const wa = acts.filter((a) => a.date >= start && a.date <= end)
  const curW = latestWeight(weights, end) ?? profile.startWeight
  const limits = dailyLimits(profile, curW, calorieTarget(profile, curW, measured, end).target)
  const qs = done.map((d) => dayQuality(inWeek.filter((e) => e.date === d.date), limits, custom))
  const sorted = [...done].sort((a, b) => (a.kcal - a.target) - (b.kcal - b.target))
  return {
    start, end, days,
    complete: done.length,
    onTarget: done.filter((d) => d.state === 'ok').length,
    avgKcal: avg(done.map((d) => d.kcal)),
    avgTarget: avg(done.map((d) => d.target)) ?? avg(days.map((d) => d.target))!,
    net: done.reduce((s, d) => s + d.kcal - d.target, 0),
    weight,
    weightChange: weight !== undefined && prevWeight !== undefined ? weight - prevWeight : undefined,
    cardioMin: wa.filter((a) => ['cardio', 'sport'].includes(typeOf(a.type)?.cat ?? 'cardio')).reduce((s, a) => s + a.minutes, 0),
    strengthDays: new Set(wa.filter((a) => typeOf(a.type)?.cat === 'strength').map((a) => a.date)).size,
    burned: wa.reduce((s, a) => s + a.kcal, 0),
    cheats: cheats.filter((c) => c.date >= start && c.date <= end).length,
    quality: qs.length
      ? {
          score: avg(qs.map((q) => q.score))!,
          protein: avg(qs.map((q) => q.total.protein))!,
          sugar: avg(qs.map((q) => q.total.sugar))!,
          fat: avg(qs.map((q) => q.total.fat))!,
          sodium: avg(qs.map((q) => q.total.sodium))!,
          vf: avg(qs.map((q) => q.vf))!,
        }
      : undefined,
    limits,
    top: topFoods(inWeek.filter((e) => done.some((d) => d.date === e.date)), 3),
    best: sorted[0],
    worst: sorted.length > 1 ? sorted[sorted.length - 1] : undefined,
  }
}

export interface Headline { icon: string; text: string; tone: 'good' | 'warn' | 'info' }

/** สรุปสั้นๆ 2–4 บรรทัดของสัปดาห์ */
export function headlines(r: WeekReport, prev?: WeekReport): Headline[] {
  const out: Headline[] = []
  const f = (n: number) => Math.round(n).toLocaleString('th-TH')
  if (!r.complete) {
    out.push({ icon: '📝', tone: 'info', text: 'ยังไม่มีวันที่บันทึกอาหารครบในสัปดาห์นี้' })
  } else {
    const diff = r.avgKcal! - r.avgTarget
    out.push(diff <= 0
      ? { icon: '🎯', tone: 'good', text: `กินเฉลี่ย ${f(r.avgKcal!)} kcal/วัน ต่ำกว่าเป้า ${f(-diff)} · อยู่ในเป้า ${r.onTarget}/${r.complete} วัน` }
      : { icon: '🍽️', tone: 'warn', text: `กินเฉลี่ย ${f(r.avgKcal!)} kcal/วัน เกินเป้า ${f(diff)} · อยู่ในเป้า ${r.onTarget}/${r.complete} วัน` })
  }
  if (r.weightChange !== undefined) {
    const c = r.weightChange
    out.push({ icon: c <= -0.05 ? '📉' : c >= 0.05 ? '📈' : '➖', tone: c <= 0 ? 'good' : 'warn',
      text: `น้ำหนักเฉลี่ย ${r.weight!.toFixed(1)} กก. (${c > 0 ? '+' : ''}${c.toFixed(1)} จากสัปดาห์ก่อน)` })
  }
  const cardioOk = r.cardioMin >= 150, strOk = r.strengthDays >= 2
  out.push({ icon: '🏃', tone: cardioOk && strOk ? 'good' : 'warn',
    text: `คาร์ดิโอ ${r.cardioMin}/150 นาที · เวท ${r.strengthDays}/2 วัน${r.burned ? ` · เผา ${f(r.burned)} kcal` : ''}` })
  if (prev && prev.avgKcal !== undefined && r.avgKcal !== undefined) {
    const d = r.avgKcal - prev.avgKcal
    if (Math.abs(d) >= 50) out.push({ icon: d < 0 ? '👍' : '🔺', tone: d < 0 ? 'good' : 'warn', text: `กินเฉลี่ย${d < 0 ? 'น้อยลง' : 'มากขึ้น'} ${f(Math.abs(d))} kcal/วัน เทียบสัปดาห์ก่อน` })
  }
  return out
}

export const vfGoal = VF_GOAL
