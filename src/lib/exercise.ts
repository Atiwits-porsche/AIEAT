import { useLiveQuery } from 'dexie-react-hooks'
import { db, type ActivityLog, type Profile } from './db'
import { addDays } from './date'

export type ActCat = 'cardio' | 'strength' | 'flex' | 'sport' | 'daily'

export interface ActType { key: string; name: string; icon: string; met: number; cat: ActCat }

/** ค่า MET จาก Compendium of Physical Activities (ค่ากลางของแต่ละกิจกรรม) */
export const ACTIVITY_TYPES: ActType[] = [
  { key: 'walk', name: 'เดิน', icon: '🚶', met: 3.5, cat: 'cardio' },
  { key: 'brisk', name: 'เดินเร็ว', icon: '🚶‍♂️', met: 4.3, cat: 'cardio' },
  { key: 'jog', name: 'วิ่งเหยาะ', icon: '🏃', met: 7, cat: 'cardio' },
  { key: 'run', name: 'วิ่ง (~10 กม./ชม.)', icon: '🏃‍♂️', met: 9.8, cat: 'cardio' },
  { key: 'bike', name: 'ปั่นจักรยาน', icon: '🚴', met: 6.8, cat: 'cardio' },
  { key: 'spin', name: 'ปั่นจักรยานอยู่กับที่', icon: '🚲', met: 6.8, cat: 'cardio' },
  { key: 'elliptical', name: 'เครื่องเดินวงรี', icon: '⚙️', met: 5, cat: 'cardio' },
  { key: 'swim', name: 'ว่ายน้ำ', icon: '🏊', met: 6, cat: 'cardio' },
  { key: 'hiit', name: 'HIIT / เซอร์กิต', icon: '🔥', met: 8, cat: 'cardio' },
  { key: 'aerobic', name: 'แอโรบิก / เต้น', icon: '💃', met: 6.5, cat: 'cardio' },
  { key: 'rope', name: 'กระโดดเชือก', icon: '➰', met: 11, cat: 'cardio' },
  { key: 'stairs', name: 'เดินขึ้นบันได', icon: '🪜', met: 8, cat: 'cardio' },
  { key: 'hike', name: 'เดินป่า / ขึ้นเขา', icon: '🥾', met: 6, cat: 'cardio' },
  { key: 'weights', name: 'เวทเทรนนิ่ง', icon: '🏋️', met: 5, cat: 'strength' },
  { key: 'bodyweight', name: 'บอดี้เวท (วิดพื้น/สควอท)', icon: '🤸', met: 3.8, cat: 'strength' },
  { key: 'yoga', name: 'โยคะ', icon: '🧘', met: 2.5, cat: 'flex' },
  { key: 'pilates', name: 'พิลาทิส', icon: '🧘‍♀️', met: 3, cat: 'flex' },
  { key: 'stretch', name: 'ยืดเหยียด', icon: '🙆', met: 2.3, cat: 'flex' },
  { key: 'badminton', name: 'แบดมินตัน', icon: '🏸', met: 5.5, cat: 'sport' },
  { key: 'football', name: 'ฟุตบอล', icon: '⚽', met: 7, cat: 'sport' },
  { key: 'basketball', name: 'บาสเกตบอล', icon: '🏀', met: 6.5, cat: 'sport' },
  { key: 'tennis', name: 'เทนนิส', icon: '🎾', met: 7.3, cat: 'sport' },
  { key: 'boxing', name: 'มวยไทย / ชกมวย', icon: '🥊', met: 7.8, cat: 'sport' },
  { key: 'golf', name: 'กอล์ฟ (เดิน)', icon: '⛳', met: 4.8, cat: 'sport' },
  { key: 'house', name: 'ทำงานบ้าน', icon: '🧹', met: 3, cat: 'daily' },
  { key: 'garden', name: 'ทำสวน', icon: '🌱', met: 3.8, cat: 'daily' },
]

export const CAT_LABEL: Record<ActCat, string> = {
  cardio: 'คาร์ดิโอ', strength: 'เวท/สร้างกล้าม', flex: 'ยืดหยุ่น', sport: 'กีฬา', daily: 'กิจวัตร',
}

/** kcal = MET × 3.5 × น้ำหนัก(กก.) ÷ 200 × นาที */
export const estimateKcal = (met: number, weightKg: number, minutes: number) => Math.round((met * 3.5 * weightKg / 200) * minutes)

// ---------- วิ่ง/เดิน แบบระยะทาง + pace ----------
// MET ตามความเร็ว (กม./ชม.) จาก Compendium of Physical Activities 2011 — ระหว่างจุดใช้การประมาณเชิงเส้น
const RUN_MET: [number, number][] = [
  [6.4, 6], [8, 8.3], [8.4, 9], [9.7, 9.8], [10.8, 10.5], [11.3, 11], [12.1, 11.5], [12.9, 11.8],
  [13.8, 12.3], [14.5, 12.8], [16.1, 14.5], [17.7, 16], [19.3, 19], [20.9, 19.8], [22.5, 23],
]
const WALK_MET: [number, number][] = [[3.2, 2.8], [4, 3], [4.8, 3.5], [5.6, 4.3], [6.4, 5], [7.2, 7], [8, 8.3]]

export type Gait = 'run' | 'walk'
/** กิจกรรมที่บันทึกเป็นระยะทาง + pace ได้ */
export const DISTANCE_TYPES: Record<string, { gait: Gait; label: string }> = {
  run: { gait: 'run', label: 'วิ่ง' },
  jog: { gait: 'run', label: 'วิ่งเหยาะ' },
  brisk: { gait: 'walk', label: 'เดินเร็ว' },
  walk: { gait: 'walk', label: 'เดิน' },
}

export function metAtSpeed(gait: Gait, kmh: number) {
  const t = gait === 'run' ? RUN_MET : WALK_MET
  if (kmh <= t[0][0]) return t[0][1]
  for (let i = 1; i < t.length; i++) {
    const [x1, y1] = t[i], [x0, y0] = t[i - 1]
    if (kmh <= x1) return Math.round((y0 + ((kmh - x0) / (x1 - x0)) * (y1 - y0)) * 10) / 10
  }
  return t[t.length - 1][1]
}

/** "7:30" → 450 วินาที, "7.5" → 450, "1:05:20" → 3920 */
export function parseClock(s: string): number | undefined {
  const t = s.trim().replace(/[.,](?=\d{2}$)/, ':')
  if (!t) return undefined
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 60)
  const parts = t.split(':').map(Number)
  if (parts.some((n) => !Number.isFinite(n) || n < 0) || parts.length > 3) return undefined
  const [a, b, c] = parts
  if (parts.length === 2) return b < 60 ? a * 60 + b : undefined
  return b < 60 && c < 60 ? a * 3600 + b * 60 + c : undefined
}

export function fmtClock(sec: number) {
  const r = Math.round(sec)
  const h = Math.floor(r / 3600), m = Math.floor((r % 3600) / 60), s = r % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

export type Level = 'beginner' | 'intermediate' | 'advanced'
export interface PlanDay { cat: ActCat | 'rest'; label: string; minutes: number }

export const LEVELS: { key: Level; label: string; desc: string }[] = [
  { key: 'beginner', label: 'เริ่มต้น', desc: 'เพิ่งเริ่ม / ไม่ได้ออกกำลังกายมานาน' },
  { key: 'intermediate', label: 'ปานกลาง', desc: 'ออกกำลังกายสม่ำเสมอ 2–3 ครั้ง/สัปดาห์' },
  { key: 'advanced', label: 'เข้มข้น', desc: 'ออกกำลังกายเป็นประจำ 4+ ครั้ง/สัปดาห์' },
]

/** แผนรายสัปดาห์ (จันทร์–อาทิตย์) ตามคำแนะนำ WHO: คาร์ดิโอ 150–300 นาที + เวท ≥ 2 วัน/สัปดาห์ */
export const WEEK_PLANS: Record<Level, PlanDay[]> = {
  beginner: [
    { cat: 'cardio', label: 'เดินเร็ว', minutes: 30 },
    { cat: 'strength', label: 'บอดี้เวททั้งตัว', minutes: 25 },
    { cat: 'cardio', label: 'เดินเร็ว / ปั่นจักรยาน', minutes: 30 },
    { cat: 'strength', label: 'บอดี้เวททั้งตัว', minutes: 25 },
    { cat: 'cardio', label: 'เดินเร็ว', minutes: 30 },
    { cat: 'cardio', label: 'ปั่นจักรยาน / ว่ายน้ำ / กีฬา', minutes: 45 },
    { cat: 'rest', label: 'พัก / ยืดเหยียดเบาๆ', minutes: 0 },
  ],
  intermediate: [
    { cat: 'cardio', label: 'วิ่งเหยาะ / ปั่นจักรยาน', minutes: 40 },
    { cat: 'strength', label: 'เวทช่วงบน', minutes: 45 },
    { cat: 'cardio', label: 'HIIT', minutes: 20 },
    { cat: 'strength', label: 'เวทช่วงล่าง', minutes: 45 },
    { cat: 'cardio', label: 'วิ่งเหยาะ / ว่ายน้ำ', minutes: 40 },
    { cat: 'cardio', label: 'กีฬา / เดินป่า', minutes: 60 },
    { cat: 'flex', label: 'โยคะ / ยืดเหยียด', minutes: 20 },
  ],
  advanced: [
    { cat: 'strength', label: 'เวทช่วงบน (Push)', minutes: 60 },
    { cat: 'cardio', label: 'วิ่ง / ปั่นจักรยาน', minutes: 45 },
    { cat: 'strength', label: 'เวทช่วงล่าง (Legs)', minutes: 60 },
    { cat: 'cardio', label: 'HIIT', minutes: 25 },
    { cat: 'strength', label: 'เวทช่วงบน (Pull)', minutes: 60 },
    { cat: 'cardio', label: 'คาร์ดิโอยาว / กีฬา', minutes: 60 },
    { cat: 'flex', label: 'โยคะ / ยืดเหยียด / พัก', minutes: 30 },
  ],
}

export const DOW = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสฯ', 'ศุกร์', 'เสาร์', 'อาทิตย์']

export const typeOf = (key: string) => ACTIVITY_TYPES.find((t) => t.key === key)

/** แคลที่เผาผลาญรายวัน (เฉพาะเมื่อเปิดให้นับเพิ่มในงบ) */
/** แคลออกกำลังกายที่นำไปเพิ่มงบของวันนั้น — หักส่วนที่แผนปรับตั้งใจให้เผาเพิ่ม (ไม่กินคืน) */
export function exerciseBonus(profile: Profile, date: string, burned: number) {
  if (!profile.addExercise) return 0
  const planned = profile.adjust && date >= profile.adjust.since ? profile.adjust.burn : 0
  return Math.max(0, burned - planned)
}

export function useExerciseBonus(profile?: Profile | null) {
  const acts = useLiveQuery(() => (profile?.addExercise ? db.activities.toArray() : Promise.resolve([] as ActivityLog[])), [profile?.addExercise])
  const sum = new Map<string, number>()
  for (const a of acts ?? []) sum.set(a.date, (sum.get(a.date) ?? 0) + a.kcal)
  const m = new Map<string, number>()
  if (profile) for (const [d, k] of sum) m.set(d, exerciseBonus(profile, d, k))
  return m
}

/** นาทีคาร์ดิโอ/กีฬา (นับเข้าเป้าเดินเร็วของแผนปรับ) */
export const cardioMinutes = (acts: ActivityLog[]) =>
  acts.filter((a) => ['cardio', 'sport'].includes(typeOf(a.type)?.cat ?? '')).reduce((s, a) => s + a.minutes, 0)

export function weekDates(weekStartDate: string) {
  return [...Array(7).keys()].map((i) => addDays(weekStartDate, i))
}

export interface GoalPart { cat: 'cardio' | 'strength' | 'flex'; label: string; minutes: number; done: number; fromAdjust: boolean }
export interface DayGoal { parts: GoalPart[]; total: number; done: number }

const dowIndex = (date: string) => (new Date(date + 'T12:00').getDay() + 6) % 7 // 0 = จันทร์

/**
 * เป้าออกกำลังกายของวันนั้นเมื่อใช้แผนปรับ (มีเป้าเดินเร็ว):
 * - คาร์ดิโอ = ค่าที่มากกว่าระหว่าง เดินเร็วตามแผนปรับ กับ คาร์ดิโอตามแผนรายสัปดาห์ของวันนั้น
 *   (ส่วนขาดแคลต้องได้ทุกวัน แม้เป็นวันพัก/วันเวท)
 * - วันเวท/ยืดเหยียดตามแผนรายสัปดาห์ บวกเพิ่มแยก
 */
export function dayGoal(profile: Profile, date: string, acts: ActivityLog[]): DayGoal | undefined {
  const adj = profile.adjust
  if (!adj || adj.walkMin <= 0 || date < adj.since) return undefined
  const p = WEEK_PLANS[profile.exerciseLevel ?? 'beginner'][dowIndex(date)]
  const mins = (cats: ActCat[]) => acts.filter((a) => cats.includes(typeOf(a.type)?.cat ?? 'cardio')).reduce((s, a) => s + a.minutes, 0)
  const parts: GoalPart[] = []
  const planCardio = p.cat === 'cardio' ? p.minutes : 0
  parts.push({
    cat: 'cardio',
    label: !planCardio ? 'เดินเร็ว / คาร์ดิโอ' : planCardio >= adj.walkMin || p.label.includes('เดินเร็ว') ? p.label : `${p.label} / เดินเร็ว`,
    minutes: Math.max(adj.walkMin, planCardio),
    done: mins(['cardio', 'sport']),
    fromAdjust: adj.walkMin > planCardio,
  })
  if (p.cat === 'strength' || p.cat === 'flex') parts.push({ cat: p.cat, label: p.label, minutes: p.minutes, done: mins([p.cat]), fromAdjust: false })
  return {
    parts,
    total: parts.reduce((s, x) => s + x.minutes, 0),
    done: parts.reduce((s, x) => s + Math.min(x.done, x.minutes), 0),
  }
}

export interface ExerciseGoal { total: number; done: number; label: string; fromAdjust: boolean }

/** เป้าออกกำลังกายของวันนั้น: แผนปรับ (ถ้ามี) หรือแผนรายสัปดาห์ · วันพัก = ไม่มีเป้า */
export function exerciseGoalFor(profile: Profile, date: string, acts: ActivityLog[]): ExerciseGoal | undefined {
  const g = dayGoal(profile, date, acts)
  if (g) return { total: g.total, done: g.done, label: g.parts.map((p) => `${p.label} ${p.minutes} นาที`).join(' + '), fromAdjust: true }
  const p = WEEK_PLANS[profile.exerciseLevel ?? 'beginner'][dowIndex(date)]
  if (p.cat === 'rest' || !p.minutes) return undefined
  const cats: ActCat[] = p.cat === 'cardio' ? ['cardio', 'sport'] : [p.cat]
  const done = acts.filter((a) => cats.includes(typeOf(a.type)?.cat ?? 'cardio')).reduce((s, a) => s + a.minutes, 0)
  return { total: p.minutes, done: Math.min(done, p.minutes), label: `${p.label} ${p.minutes} นาที`, fromAdjust: false }
}
