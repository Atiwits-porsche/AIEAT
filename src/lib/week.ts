import { db, type MealEntry, type Profile, type WeightLog } from './db'
import { calorieTarget, latestWeight, minKcal, type MeasuredBmr } from './calc'
import { addDays } from './date'
import { summarizeDays, weekStart } from './stats'
import { incompleteDays } from './quality'

export type WeekDayState = 'logged' | 'incomplete' | 'unlogged' | 'today' | 'future'

export interface WeekDay {
  date: string
  target: number
  tdee: number
  kcal: number
  state: WeekDayState
  /** เหตุผลที่นับว่าบันทึกไม่ครบ */
  reason?: string
  /** ผู้ใช้ยืนยันว่ากินน้อยจริง */
  confirmed?: boolean
}

export interface WeekBudget {
  start: string
  end: string
  days: WeekDay[]
  budget: number
  eaten: number
  /** + = กินต่ำกว่าเป้าสะสม (เก็บไว้ใช้ได้), − = เกินเป้าสะสม — นับเฉพาะวันที่ผ่านไปแล้วและบันทึกครบ */
  balance: number
  /** ส่วนขาดจาก TDEE สะสม (วันที่ผ่านไปแล้วและบันทึกครบ) */
  deficit: number
  /** วันที่เหลือ (รวมวันนี้) */
  remaining: number
  /** แคลที่กินได้เฉลี่ยต่อวันในวันที่เหลือ เพื่อให้จบสัปดาห์ตามงบ */
  perDay?: number
  /** เป้าปกติเฉลี่ยของวันที่เหลือ */
  normal?: number
  /** perDay ถูกดันขึ้นมาที่ขั้นต่ำปลอดภัย — ชดเชยไม่หมดในสัปดาห์นี้ */
  floored: boolean
  floor: number
  /** แคลที่วันนี้ยังกินได้ตามงบสัปดาห์ (ถ้าวันนี้อยู่ในสัปดาห์) */
  todayLeft?: number
  /** วันที่ผ่านไปแล้วแต่ไม่ได้บันทึก / บันทึกไม่ครบ (นับเป็นกินตามเป้า) */
  skipped: number
}

/**
 * งบแคลรายสัปดาห์ (จันทร์–อาทิตย์) ของสัปดาห์ที่มีวันที่ `date`
 * - งบ = ผลรวมเป้ารายวัน (รวมแคลออกกำลังกายถ้าเปิดนับคืน)
 * - วันที่ผ่านไปแล้วและบันทึกครบ: ส่วนต่างจากเป้าสะสมเป็นยอดคงเหลือ
 * - วันที่ไม่ได้บันทึก/บันทึกไม่ครบ: ถือว่ากินตามเป้า (ไม่เอาไปเกลี่ย กันตัวเลขหลอก)
 * - วันที่เหลือ (รวมวันนี้): เกลี่ยยอดคงเหลือให้เท่ากันทุกวัน แต่ไม่ต่ำกว่าขั้นต่ำปลอดภัย
 */
export function weekBudget(
  profile: Profile, weights: WeightLog[], entries: MealEntry[], date: string, today: string,
  measured?: MeasuredBmr, bonus?: Map<string, number>,
): WeekBudget {
  const start = weekStart(date)
  const dates = [...Array(7).keys()].map((i) => addDays(start, i))
  const sums = summarizeDays(profile, weights, entries, dates, measured, bonus)
  const inc = incompleteDays(sums, entries, today, profile.lowDays)
  const days: WeekDay[] = sums.map((d) => {
    const w = latestWeight(weights, d.date) ?? profile.startWeight
    const tdee = calorieTarget(profile, w, measured).tdee + (bonus?.get(d.date) ?? 0)
    const state: WeekDayState = d.date > today ? 'future' : d.date === today ? 'today'
      : !d.logged ? 'unlogged' : inc.has(d.date) ? 'incomplete' : 'logged'
    return { date: d.date, target: d.target, tdee, kcal: d.kcal, state, reason: inc.get(d.date), confirmed: d.logged && profile.lowDays?.includes(d.date) }
  })
  const done = days.filter((d) => d.state === 'logged')
  const balance = done.reduce((s, d) => s + d.target - d.kcal, 0)
  const deficit = done.reduce((s, d) => s + d.tdee - d.kcal, 0)
  const rest = days.filter((d) => d.state === 'today' || d.state === 'future')
  const floor = minKcal(profile.sex)
  let perDay: number | undefined, normal: number | undefined, todayLeft: number | undefined
  let floored = false
  if (rest.length) {
    normal = rest.reduce((s, d) => s + d.target, 0) / rest.length
    const raw = normal + balance / rest.length
    floored = raw < floor
    perDay = Math.max(raw, floor)
    const t = rest.find((d) => d.state === 'today')
    if (t) todayLeft = perDay - t.kcal
  }
  return {
    start, end: dates[6], days,
    budget: days.reduce((s, d) => s + d.target, 0),
    eaten: days.reduce((s, d) => s + d.kcal, 0),
    balance, deficit, remaining: rest.length, perDay, normal, floored, floor, todayLeft,
    skipped: days.filter((d) => d.state === 'unlogged' || d.state === 'incomplete').length,
  }
}

/** ยืนยัน/ยกเลิกว่าวันนั้นกินน้อยจริง (เก็บใน profile เพื่อซิงก์ข้ามเครื่อง · เก็บย้อนหลังไม่เกิน 1 ปี) */
export async function setLowDay(profile: Profile, date: string, on: boolean, today: string) {
  const keep = addDays(today, -366)
  const list = (profile.lowDays ?? []).filter((d) => d !== date && d >= keep)
  await db.profile.update('me', { lowDays: on ? [...list, date].sort() : list })
}
