// สรุปการออกกำลังกายตามช่วง (สัปดาห์ / เดือน / ทั้งหมด)
import type { ActivityLog } from './db'
import { addDays } from './date'
import { typeOf, type ActCat } from './exercise'
import { weekStart } from './stats'

export const CATS: ActCat[] = ['cardio', 'sport', 'strength', 'flex', 'daily']
export const CAT_COLOR: Record<ActCat, string> = {
  cardio: '#2a78d6', sport: '#eb6834', strength: '#1baf7a', flex: '#8b5cf6', daily: '#9a9993',
}

export const catOf = (a: ActivityLog): ActCat => typeOf(a.type)?.cat ?? 'daily'
const isAerobic = (a: ActivityLog) => ['cardio', 'sport'].includes(catOf(a))

export interface TypeSum { key: string; name: string; icon: string; cat: ActCat; minutes: number; kcal: number; sessions: number; km: number }

export interface ExSum {
  minutes: number
  kcal: number
  sessions: number
  /** ระยะทางรวม (กม.) จากวิ่ง/เดินที่บันทึกระยะทาง */
  km: number
  activeDays: number
  cardioMin: number
  strengthDays: number
  byCat: Record<ActCat, number>
  byType: TypeSum[]
}

export function sumActs(acts: ActivityLog[]): ExSum {
  const byCat = Object.fromEntries(CATS.map((c) => [c, 0])) as Record<ActCat, number>
  const types = new Map<string, TypeSum>()
  for (const a of acts) {
    const c = catOf(a)
    byCat[c] += a.minutes
    const t = typeOf(a.type)
    const key = t?.key ?? a.name
    const cur = types.get(key) ?? { key, name: (t?.name ?? a.name).replace(/\s*\(~.*\)/, ''), icon: t?.icon ?? '🏃', cat: c, minutes: 0, kcal: 0, sessions: 0, km: 0 }
    cur.minutes += a.minutes
    cur.kcal += a.kcal
    cur.sessions++
    cur.km += a.km ?? 0
    types.set(key, cur)
  }
  return {
    minutes: acts.reduce((s, a) => s + a.minutes, 0),
    kcal: acts.reduce((s, a) => s + a.kcal, 0),
    sessions: acts.length,
    km: acts.reduce((s, a) => s + (a.km ?? 0), 0),
    activeDays: new Set(acts.map((a) => a.date)).size,
    cardioMin: acts.filter(isAerobic).reduce((s, a) => s + a.minutes, 0),
    strengthDays: new Set(acts.filter((a) => catOf(a) === 'strength').map((a) => a.date)).size,
    byCat,
    byType: [...types.values()].sort((a, b) => b.minutes - a.minutes),
  }
}

export const between = (acts: ActivityLog[], from: string, to: string) => acts.filter((a) => a.date >= from && a.date <= to)

/** สัปดาห์นั้นครบเป้า WHO ไหม (คาร์ดิโอ+กีฬา ≥ เป้านาที และเวท ≥ เป้าวัน) */
export function weekMet(acts: ActivityLog[], ws: string, aerobic: number, strength: number) {
  const s = sumActs(between(acts, ws, addDays(ws, 6)))
  return s.cardioMin >= aerobic && s.strengthDays >= strength
}

/** สัปดาห์ (จันทร์) ทั้งหมดที่จบแล้วในช่วง from–to */
export function finishedWeeks(from: string, to: string, today: string) {
  const out: string[] = []
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
    if (w >= from && addDays(w, 6) < today) out.push(w)
  }
  return out
}

/** วันที่ขยับติดต่อกัน: ปัจจุบัน (นับถึงวันนี้หรือเมื่อวาน) และยาวที่สุด */
export function streaks(acts: ActivityLog[], today: string) {
  const days = [...new Set(acts.map((a) => a.date))].sort()
  let longest = 0, run = 0, prev = ''
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1
    longest = Math.max(longest, run)
    prev = d
  }
  const set = new Set(days)
  let cur = 0
  let d = set.has(today) ? today : addDays(today, -1)
  while (set.has(d)) { cur++; d = addDays(d, -1) }
  return { current: cur, longest }
}

export function monthStart(date: string) { return date.slice(0, 8) + '01' }
export function monthEnd(date: string) {
  const [y, m] = date.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return `${date.slice(0, 8)}${String(last).padStart(2, '0')}`
}
export function addMonths(date: string, n: number) {
  const [y, m] = date.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}
