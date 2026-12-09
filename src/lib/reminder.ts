// แจ้งเตือนออกกำลังกาย (ในเครื่อง ไม่มีเซิร์ฟเวอร์ push)
// - หน้าเว็บเขียน "สถานะเป้าของแต่ละวัน" ลง Cache Storage ให้ service worker อ่านได้
// - service worker เป็นคนตัดสินใจแจ้งเตือน (ตอนหน้าเว็บส่งข้อความมาทุกนาที หรือ periodic sync บน Android)
import { useEffect, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Profile } from './db'
import { addDays } from './date'
import { exerciseGoalFor } from './exercise'

export interface ReminderCfg { on: boolean; time: string; repeat: boolean }
const KEY = 'aieat.exReminder'
const DEFAULT: ReminderCfg = { on: false, time: '18:00', repeat: true }
export const REMINDER_CACHE = 'aieat-reminder'
const STATE_URL = './__reminder-state.json'

let cfg: ReminderCfg = (() => {
  try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULT }
})()
const subs = new Set<() => void>()
export const useReminderCfg = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => cfg)
export function setReminderCfg(p: Partial<ReminderCfg>) {
  cfg = { ...cfg, ...p }
  try { localStorage.setItem(KEY, JSON.stringify(cfg)) } catch { /* ignore */ }
  subs.forEach((f) => f())
}

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
/** เวลาเตือน: เวลาที่ตั้ง + เตือนซ้ำอีก 2 ชม. (ไม่เกิน 22:30) */
export function reminderTimes(c: ReminderCfg) {
  const t = [c.time]
  if (c.repeat) { const r = Math.min(toMin(c.time) + 120, 22 * 60 + 30); if (r > toMin(c.time)) t.push(fromMin(r)) }
  return t
}
export const nowMin = (d = new Date()) => d.getHours() * 60 + d.getMinutes()
export const isDue = (c: ReminderCfg, d = new Date()) => nowMin(d) >= toMin(c.time)

export const notifSupported = () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator
export const permission = (): NotificationPermission | 'unsupported' => (notifSupported() ? Notification.permission : 'unsupported')

export async function requestPermission() {
  if (!notifSupported()) return 'unsupported' as const
  if (Notification.permission === 'granted') return 'granted' as const
  return Notification.requestPermission()
}

export async function testNotification() {
  const reg = await navigator.serviceWorker?.getRegistration()
  const opts: NotificationOptions = { body: 'แจ้งเตือนใช้งานได้แล้ว 👍 จะเตือนเมื่อถึงเวลาและยังออกกำลังไม่ครบเป้า', tag: 'aieat-test', icon: './icon-192.png' }
  if (reg) await reg.showNotification('⏰ ทดสอบแจ้งเตือน AIEAT', opts)
  else new Notification('⏰ ทดสอบแจ้งเตือน AIEAT', opts)
}

interface DayState { total: number; done: number; label: string }
async function writeState(state: { cfg: ReminderCfg; times: string[]; days: Record<string, DayState> }) {
  if (!('caches' in window)) return
  const c = await caches.open(REMINDER_CACHE)
  await c.put(STATE_URL, new Response(JSON.stringify(state), { headers: { 'content-type': 'application/json' } }))
}
const ping = () => navigator.serviceWorker?.controller?.postMessage({ type: 'aieat-remind-check' })

/** ติดตั้งครั้งเดียวที่ App: อัปเดตสถานะเป้า 7 วันข้างหน้า และให้ service worker ตรวจทุกนาที */
export function useExerciseReminder(profile: Profile, today: string) {
  const c = useReminderCfg()
  const end = addDays(today, 6)
  const acts = useLiveQuery(() => db.activities.where('date').between(today, end, true, true).toArray(), [today, end])
  useEffect(() => {
    if (!acts) return
    const days: Record<string, DayState> = {}
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, i)
      const g = exerciseGoalFor(profile, d, acts.filter((a) => a.date === d))
      if (g) days[d] = { total: g.total, done: g.done, label: g.label }
    }
    writeState({ cfg: c, times: reminderTimes(c), days }).then(ping).catch(() => {})
  }, [acts, profile, today, c])

  useEffect(() => {
    if (!c.on) return
    const iv = window.setInterval(ping, 60_000)
    const onVis = () => document.visibilityState === 'visible' && ping()
    document.addEventListener('visibilitychange', onVis)
    // Android (ติดตั้งเป็นแอป): ขอให้เบราว์เซอร์ปลุก service worker เป็นระยะ แม้ปิดแอป (ไม่รับประกันเวลา)
    navigator.serviceWorker?.ready.then(async (reg) => {
      const ps = (reg as ServiceWorkerRegistration & { periodicSync?: { register: (tag: string, o: { minInterval: number }) => Promise<void> } }).periodicSync
      if (!ps) return
      const st = await (navigator.permissions?.query({ name: 'periodic-background-sync' as PermissionName }).catch(() => undefined))
      if (st?.state === 'granted') await ps.register('aieat-reminder', { minInterval: 60 * 60 * 1000 }).catch(() => {})
    }).catch(() => {})
    return () => {
      window.clearInterval(iv)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [c.on])
}

