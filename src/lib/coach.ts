// โค้ชปรับแผน: เทียบแนวโน้มจริงกับแผน แล้วหาสาเหตุ (แคล / ออกกำลังกาย / อาหาร / การนอน) และทางปรับเป็นตัวเลข
import { db, MEALS, type Activity, type ActivityLog, type Meal, type MealEntry, type PlanAdjust, type Profile, type WeightLog } from './db'
import { ACTIVITY, bmr, calorieTarget, KCAL_PER_KG, minKcal, type MeasuredBmr } from './calc'
import { addDays } from './date'
import { dateRange, estimateRealTDEE, mealShare, summarizeDays } from './stats'
import { currentWeight, getPlan, requiredRate } from './plan'
import { dailyLimits, type CustomIndex, type Limits } from './nutrition'
import { dayQuality, incompleteDays, lossRate, overshootPatterns, sleepStats, timing, VF_GOAL, type LossRate } from './quality'
import { typeOf } from './exercise'

export const WINDOW = 28
const BRISK_MET = 4.3
const MAX_RATE = 1 // กก./สัปดาห์

export type Tone = 'bad' | 'warn' | 'good' | 'info'
export type Area = 'data' | 'kcal' | 'exercise' | 'food' | 'life'
export interface CoachItem {
  area: Area
  tone: Tone
  /** เกิน / ขาด / ดี */
  tag?: 'เกิน' | 'ขาด' | 'ดี' | 'สูง' | 'ต่ำ'
  icon: string
  title: string
  detail?: string
  tips?: string[]
}

export type Status = 'reached' | 'insufficient' | 'gaining' | 'behind' | 'on-track' | 'ahead' | 'too-fast'

export interface FixOption {
  key: string; icon: string; title: string; value: string; note?: string; warn?: boolean
  /** แผนปรับที่จะรวมเข้ากับแผนหลัก */
  apply?: Omit<PlanAdjust, 'since'>
  /** ตั้งแผนหลักใหม่ตามแนวโน้มจริง */
  extend?: { months: number; rate: number; kcal: number }
}

export interface Coach {
  status: Status
  current: number
  /** ความเร็วที่แผนต้องการ ณ ตอนนี้ (กก./สัปดาห์) */
  need: number
  rate?: LossRate
  /** ส่วนขาดที่ต้องเพิ่มต่อวัน (+) หรือกินเพิ่มได้ (−) */
  gapKcal?: number
  avgKcal?: number
  avgTarget?: number
  completeDays: number
  windowDays: number
  realTdee?: number
  formulaTdee: number
  planEnd: string
  trendEnd?: string
  options: FixOption[]
  /** ระดับกิจกรรมที่ตรงกับ TDEE จริงมากกว่า (ถ้าต่างจากที่ตั้งไว้) */
  activityFix?: { key: Activity; label: string; target: number }
  items: CoachItem[]
}

const fmt = (n: number) => Math.round(n).toLocaleString('th-TH')
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

export function coach(args: {
  profile: Profile; weights: WeightLog[]; entries: MealEntry[]; acts: ActivityLog[]; today: string
  measured?: MeasuredBmr; bonus?: Map<string, number>; custom?: CustomIndex
}): Coach {
  const { profile, weights, entries, acts, today, measured, bonus, custom } = args
  const yesterday = addDays(today, -1)
  const start0 = addDays(today, -WINDOW)
  const from = profile.createdAt > start0 && profile.createdAt <= yesterday ? profile.createdAt : start0
  const current = currentWeight(profile, weights, today)
  const plan = getPlan(profile, weights)
  const needRaw = requiredRate(plan, current, today) ?? profile.ratePerWeek
  const need = Math.min(needRaw, MAX_RATE, current * 0.01)
  const formula = calorieTarget(profile, current, measured)
  const limits = dailyLimits(profile, current, formula.target)
  const kPerMin = (BRISK_MET * 3.5 * current) / 200

  const inWin = entries.filter((e) => e.date >= from && e.date <= yesterday)
  const days = summarizeDays(profile, weights, inWin, dateRange(from, yesterday), measured, bonus)
  const inc = incompleteDays(days, inWin, today, profile.lowDays)
  const complete = new Set(days.filter((d) => d.logged && !inc.has(d.date)).map((d) => d.date))
  const cDays = days.filter((d) => complete.has(d.date))
  const avgKcal = cDays.length ? avg(cDays.map((d) => d.kcal)) : undefined
  const avgTarget = cDays.length ? avg(cDays.map((d) => d.target)) : formula.target
  const real = estimateRealTDEE(weights, entries.filter((e) => !inc.has(e.date)), today)
  const rate = lossRate(weights, today, current)

  // ---------- สถานะ ----------
  let status: Status
  if (current <= profile.goalWeight) status = 'reached'
  else if (!rate) status = 'insufficient'
  else if (rate.perWeekKg < -0.05) status = 'gaining'
  else if (rate.band === 'fast') status = 'too-fast'
  else if (need - rate.perWeekKg > 0.1 && rate.perWeekKg < need * 0.8) status = 'behind'
  else if (rate.perWeekKg > need * 1.3 && rate.perWeekKg - need > 0.15) status = 'ahead'
  else status = 'on-track'

  const gapKcal = rate ? ((need - rate.perWeekKg) * KCAL_PER_KG) / 7 : undefined
  const trendEnd = rate && rate.perWeekKg > 0.05 ? addDays(today, Math.ceil(((current - profile.goalWeight) / rate.perWeekKg) * 7)) : undefined

  const items: CoachItem[] = []
  const options: FixOption[] = []
  const floor = minKcal(profile.sex)

  // ---------- ข้อมูล ----------
  const span = days.length
  if (span >= 7 && complete.size / span < 0.6) {
    items.push({
      area: 'data', tone: 'warn', tag: 'ขาด', icon: '📝',
      title: `บันทึกอาหารครบแค่ ${complete.size}/${span} วัน`,
      detail: 'ข้อมูลไม่พอจะบอกว่ากินเกินหรือไม่ — วันที่ไม่ได้บันทึกมักเป็นวันที่กินเยอะ ทำให้ดูเหมือนกินตามเป้าแต่น้ำหนักไม่ลด',
      tips: ['บันทึกให้ครบทุกมื้ออย่างน้อย 2 สัปดาห์ รวมเครื่องดื่ม ขนม น้ำจิ้ม', 'ใช้ปุ่ม + ของมื้อเดิมซ้ำ จะเร็วกว่าค้นใหม่'],
    })
  }
  const weighed = weights.filter((w) => w.morningKg && w.date >= from && w.date <= today).length
  if (span >= 7 && weighed < Math.min(10, span * 0.4)) {
    items.push({
      area: 'data', tone: 'info', icon: '⚖️', title: `ชั่งน้ำหนักเช้า ${weighed} ครั้งใน ${span} วัน`,
      detail: 'ชั่งตอนเช้าหลังเข้าห้องน้ำ ก่อนกินอะไร อย่างน้อย 4–5 วัน/สัปดาห์ เส้นแนวโน้มจะแม่นขึ้น',
    })
  }

  // ---------- แคลอรี่ ----------
  const over = avgKcal !== undefined ? avgKcal - avgTarget : undefined
  if (over !== undefined && cDays.length >= 5) {
    if (over > 100) {
      const pat = overshootPatterns(days, inWin, complete, Object.fromEntries(MEALS.map((m) => [m.key, m.label])) as Record<Meal, string>)
      items.push({
        area: 'kcal', tone: 'bad', tag: 'เกิน', icon: '🍽️',
        title: `กินเกินเป้าเฉลี่ย ${fmt(over)} kcal/วัน`,
        detail: `เฉลี่ย ${fmt(avgKcal!)} จากเป้า ${fmt(avgTarget)} kcal (${cDays.length} วันที่บันทึกครบ) — ทำให้ลดช้าลงราว ${((over * 7) / KCAL_PER_KG).toFixed(2)} กก./สัปดาห์`,
        tips: pat.findings.slice(0, 3).map((f) => `${f.icon} ${f.text}`),
      })
    } else if (over < -400) {
      items.push({
        area: 'kcal', tone: 'warn', tag: 'ต่ำ', icon: '🍽️',
        title: `กินต่ำกว่าเป้าเฉลี่ย ${fmt(-over)} kcal/วัน`,
        detail: 'ถ้าบันทึกครบจริง ถือว่ากินน้อยเกินไป เสี่ยงหิวจนหลุดและเสียกล้ามเนื้อ — ถ้าน้ำหนักยังไม่ลด มักแปลว่ามีของที่ลืมบันทึก (น้ำมันผัด เครื่องดื่ม ขนมจุบจิบ)',
      })
    } else {
      items.push({ area: 'kcal', tone: 'good', tag: 'ดี', icon: '🍽️', title: `กินใกล้เป้า (เฉลี่ย ${fmt(avgKcal!)} / ${fmt(avgTarget)} kcal)` })
    }
  }

  // TDEE จริงต่ำ/สูงกว่าสูตร → ระดับกิจกรรมที่ตั้งไว้ไม่ตรง
  let activityFix: Coach['activityFix']
  if (real && Math.abs(real.tdee - formula.tdee) > 150) {
    const b = bmr(profile, current, measured)
    const best = (Object.keys(ACTIVITY) as Activity[]).sort((x, y) => Math.abs(b * ACTIVITY[x].factor - real.tdee) - Math.abs(b * ACTIVITY[y].factor - real.tdee))[0]
    if (best !== profile.activity) {
      activityFix = { key: best, label: ACTIVITY[best].label, target: calorieTarget({ ...profile, activity: best }, current, measured).target }
    }
    const lower = real.tdee < formula.tdee
    items.push({
      area: 'kcal', tone: lower ? 'warn' : 'info', tag: lower ? 'ต่ำ' : 'สูง', icon: '🔥',
      title: `ร่างกายใช้พลังงานจริง ~${fmt(real.tdee)} kcal/วัน ${lower ? 'ต่ำกว่า' : 'สูงกว่า'}สูตร ${fmt(Math.abs(real.tdee - formula.tdee))}`,
      detail: lower
        ? 'เป้าแคลที่คิดจากสูตรจึงสูงเกินไปสำหรับคุณ (หรือมีอาหารที่ไม่ได้บันทึก) — ควรปรับระดับกิจกรรมให้ตรงความจริง'
        : 'คุณเผาผลาญได้มากกว่าที่สูตรคิด กินเพิ่มได้เล็กน้อยโดยยังลดตามแผน',
    })
  }

  if (profile.addExercise && (status === 'behind' || status === 'gaining')) {
    const burned = acts.filter((a) => a.date >= from && a.date <= yesterday).reduce((s, a) => s + a.kcal, 0)
    if (burned / Math.max(1, span) > 100) {
      items.push({
        area: 'kcal', tone: 'warn', icon: '↩️', title: 'เปิด “นับแคลออกกำลังกายคืน” ไว้เต็ม 100%',
        detail: `เฉลี่ยได้แคลคืนวันละ ~${fmt(burned / span)} kcal — สูตร/นาฬิกามักประเมินแคลที่เผาสูงเกินจริง 20–40% ทำให้กินคืนเกิน`,
        tips: ['กินคืนแค่ครึ่งเดียว หรือปิดการนับคืนในหน้า “ออกกำลัง”'],
      })
    }
  }

  // ---------- ทางปรับ (ช้ากว่าแผน / น้ำหนักขึ้น) ----------
  // ส่วนปรับเป้าแคลคิดเทียบกับเป้าจากสูตร "ก่อน" แผนปรับเดิม (แผนใหม่แทนที่แผนเดิม)
  const plain = calorieTarget({ ...profile, adjust: undefined }, current, measured).target
  const toAdj = (newTarget: number) => Math.round((Math.max(newTarget, floor) - plain) / 10) * 10
  const r5 = (m: number) => Math.round(m / 5) * 5
  if ((status === 'behind' || status === 'gaining') && gapKcal !== undefined && gapKcal > 50) {
    const base = avgKcal ?? formula.target
    const eat = base - gapKcal
    const eatFloor = Math.max(eat, floor)
    const walk = r5(gapKcal / kPerMin)
    options.push({
      key: 'eat', icon: '🍽️', title: 'ลดอาหารอย่างเดียว',
      value: `กินวันละ ~${fmt(eatFloor)} kcal`,
      note: `ลดจากที่กินจริงเฉลี่ย ${fmt(base)} ลง ${fmt(gapKcal)} kcal`,
      warn: eat < floor,
      apply: { kind: 'eat', kcal: toAdj(eat), walkMin: 0, burn: 0, gap: Math.round(gapKcal) },
    })
    options.push({
      key: 'move', icon: '🚶', title: 'ออกกำลังเพิ่มอย่างเดียว',
      value: `เดินเร็วเพิ่มวันละ ~${walk} นาที`,
      note: `เผาเพิ่ม ~${fmt(gapKcal)} kcal/วัน (ไม่กินคืน) · กินเท่าเดิม`,
      warn: walk > 90,
      apply: { kind: 'move', kcal: avgKcal !== undefined ? toAdj(base) : 0, walkMin: walk, burn: Math.round(walk * kPerMin), gap: Math.round(gapKcal) },
    })
    const half = gapKcal / 2
    const mixWalk = r5(half / kPerMin)
    options.push({
      key: 'mix', icon: '⚖️', title: 'ผสม (แนะนำ)',
      value: `กิน ~${fmt(Math.max(base - half, floor))} + เดินเร็ว ${mixWalk} นาที`,
      note: 'ทำได้ง่ายกว่า และช่วยรักษากล้ามเนื้อ',
      apply: { kind: 'mix', kcal: toAdj(base - half), walkMin: mixWalk, burn: Math.round(mixWalk * kPerMin), gap: Math.round(gapKcal) },
    })
    if (trendEnd && rate) {
      const months = Math.max(1, Math.ceil((Date.parse(trendEnd) - Date.parse(today)) / 86_400_000 / 30.44))
      const r = Math.min(MAX_RATE, Math.max(0.1, Math.round(rate.perWeekKg * 100) / 100))
      // แนวโน้มจริงเกิดจากที่กินอยู่ตอนนี้ → เป้าแคลของแผนใหม่ = ที่กินจริงเฉลี่ย (สูตรอาจประเมินการเผาผลาญสูงไป)
      const newPlain = calorieTarget({ ...profile, ratePerWeek: r, adjust: undefined }, current, measured).target
      const kcal = avgKcal !== undefined ? Math.round((Math.max(avgKcal, floor) - newPlain) / 10) * 10 : 0
      options.push({
        key: 'extend', icon: '📅', title: 'ขยายเวลาแผน', value: `${months} เดือน ถึงเป้าราว ${thMonth(trendEnd)}`,
        note: `กินเท่าที่กินอยู่ ลดตามแนวโน้มจริง ${r} กก./สัปดาห์`,
        extend: { months, rate: r, kcal },
      })
    }
    if (eat < floor) {
      items.push({
        area: 'kcal', tone: 'warn', icon: '⛔',
        title: `ลดอาหารอย่างเดียวจะต่ำกว่าขั้นต่ำ ${fmt(floor)} kcal`,
        detail: 'ไม่ควรกินต่ำกว่านี้ — ใช้การออกกำลังกายช่วย หรือขยายเวลาแผน',
      })
    }
  }
  if (status === 'too-fast' && rate) {
    const safe = current * 0.0075
    const extra = ((rate.perWeekKg - safe) * KCAL_PER_KG) / 7
    const base = avgKcal ?? formula.target
    options.push({
      key: 'eat-more', icon: '🍚', title: 'กินเพิ่มให้ลดช้าลง', value: `กินวันละ ~${fmt(base + extra)} kcal (+${fmt(extra)})`,
      note: `ให้เหลือ ~${safe.toFixed(1)} กก./สัปดาห์ (0.75% ของน้ำหนัก) — เน้นเพิ่มโปรตีนและคาร์บเชิงซ้อน`,
      apply: { kind: 'eat-more', kcal: toAdj(base + extra), walkMin: 0, burn: 0, gap: -Math.round(extra) },
    })
  }

  // ---------- ออกกำลังกาย ----------
  const win = acts.filter((a) => a.date >= from && a.date <= yesterday)
  const weeks = Math.max(1, span / 7)
  const cardioMin = win.filter((a) => ['cardio', 'sport', 'daily'].includes(typeOf(a.type)?.cat ?? 'cardio')).reduce((s, a) => s + a.minutes, 0) / weeks
  const strengthDays = new Set(win.filter((a) => typeOf(a.type)?.cat === 'strength').map((a) => a.date)).size / weeks
  if (span >= 7) {
    if (cardioMin < 150) {
      const add = Math.ceil((150 - cardioMin) / 5 / 5) * 5
      items.push({
        area: 'exercise', tone: cardioMin < 60 ? 'bad' : 'warn', tag: 'ขาด', icon: '🏃',
        title: `คาร์ดิโอเฉลี่ย ${fmt(cardioMin)} นาที/สัปดาห์ (แนะนำ 150–300)`,
        detail: `เพิ่มอีกราว ${add} นาที × 5 วัน เช่น เดินเร็ว ปั่นจักรยาน ว่ายน้ำ — เดินเร็ว ${add} นาที ≈ ${fmt(add * kPerMin)} kcal`,
      })
    } else {
      items.push({ area: 'exercise', tone: 'good', tag: 'ดี', icon: '🏃', title: `คาร์ดิโอเฉลี่ย ${fmt(cardioMin)} นาที/สัปดาห์ ผ่านเกณฑ์` })
    }
    if (strengthDays < 2) {
      items.push({
        area: 'exercise', tone: 'warn', tag: 'ขาด', icon: '🏋️',
        title: `เวท/สร้างกล้ามเฉลี่ย ${strengthDays.toFixed(1)} วัน/สัปดาห์ (แนะนำ ≥ 2)`,
        detail: 'ช่วงลดน้ำหนัก เวทช่วยให้น้ำหนักที่ลดเป็นไขมันมากกว่ากล้ามเนื้อ และระบบเผาผลาญไม่ตก',
        tips: ['บอดี้เวท 20–30 นาที: สควอท วิดพื้น แพลงก์ ลันจ์ 3 เซ็ต', 'ดูแผนรายสัปดาห์ในหน้า “ออกกำลัง”'],
      })
    } else {
      items.push({ area: 'exercise', tone: 'good', tag: 'ดี', icon: '🏋️', title: `เวทเฉลี่ย ${strengthDays.toFixed(1)} วัน/สัปดาห์ ผ่านเกณฑ์` })
    }
  }

  // ---------- คุณภาพอาหาร (วันที่บันทึกครบ) ----------
  if (cDays.length >= 3) {
    const qs = cDays.map((d) => dayQuality(inWin.filter((e) => e.date === d.date), limits, custom))
    items.push(...foodItems(qs.map((q) => q.total.protein), qs.map((q) => q.total.sugar), qs.map((q) => q.total.fat), qs.map((q) => q.total.sodium),
      qs.map((q) => q.vf), qs.map((q) => q.drinkKcal), limits, qs))
    const share = mealShare(inWin.filter((e) => complete.has(e.date)))
    const snack = share.find((s) => s.key === 'snack')
    if (snack && snack.share >= 0.25) {
      items.push({
        area: 'food', tone: 'warn', tag: 'เกิน', icon: '🍪',
        title: `ของกินระหว่างวัน ${Math.round(snack.share * 100)}% ของแคลทั้งหมด`,
        detail: `≈ ${fmt(snack.kcal / complete.size)} kcal/วัน — จุดที่ลดง่ายที่สุดโดยไม่หิว`,
        tips: ['เปลี่ยนเป็นผลไม้ โยเกิร์ตไม่หวาน ไข่ต้ม หรือถั่วกำมือเล็ก'],
      })
    }
    const t = timing(inWin, complete)
    if (t.loggedDays >= 5 && t.lateDays / t.loggedDays >= 0.3) {
      items.push({
        area: 'life', tone: 'warn', icon: '🌙', title: `กินดึก (หลัง 21:00) ${t.lateDays} วัน เฉลี่ย ${fmt(t.lateKcalAvg)} kcal`,
        detail: 'มื้อดึกมักเป็นแคลส่วนเกิน และรบกวนการนอน — กินมื้อเย็นให้อิ่มด้วยโปรตีนและผัก',
      })
    }
  }

  // ---------- การนอน ----------
  const sl = sleepStats(weights, days, complete, from, yesterday)
  if (sl && sl.nights.length >= 5 && sl.avgHours < 7) {
    items.push({
      area: 'life', tone: 'warn', tag: 'ขาด', icon: '😴',
      title: `นอนเฉลี่ย ${sl.avgHours.toFixed(1)} ชม. (แนะนำ 7–9)`,
      detail: sl.effect && sl.effect.shortKcal > sl.effect.okKcal + 100
        ? `วันหลังนอนน้อยคุณกินมากกว่าเฉลี่ย ${fmt(sl.effect.shortKcal - sl.effect.okKcal)} kcal — การนอนพอช่วยคุมความหิวได้จริง`
        : 'นอนน้อยเพิ่มฮอร์โมนหิว และทำให้เสียกล้ามเนื้อมากขึ้นช่วงลดน้ำหนัก',
    })
  }

  if (status === 'behind' && rate && rate.band === 'flat' && over !== undefined && over <= 100 && plan.custom) {
    const weeksIn = (Date.parse(today) - Date.parse(plan.start)) / 86_400_000 / 7
    if (weeksIn >= 10) {
      items.push({
        area: 'life', tone: 'info', icon: '🛑', title: 'ลดมานาน ' + Math.floor(weeksIn) + ' สัปดาห์ และน้ำหนักนิ่ง',
        detail: 'ลองพัก (diet break) 1–2 สัปดาห์ กินเท่า TDEE แล้วค่อยกลับมาลดต่อ ช่วยให้ร่างกายและใจพร้อมขึ้น',
      })
    }
  }

  const order: Record<Tone, number> = { bad: 0, warn: 1, info: 2, good: 3 }
  items.sort((a, b) => order[a.tone] - order[b.tone])
  return {
    status, current, need, rate, gapKcal, avgKcal, avgTarget: cDays.length ? avgTarget : undefined,
    completeDays: complete.size, windowDays: span, realTdee: real?.tdee, formulaTdee: formula.tdee,
    planEnd: plan.end, trendEnd, options, activityFix, items,
  }
}

function foodItems(protein: number[], sugar: number[], fat: number[], sodium: number[], vf: number[], drinkKcal: number[], L: Limits,
  qs: ReturnType<typeof dayQuality>[]): CoachItem[] {
  const out: CoachItem[] = []
  const p = avg(protein), s = avg(sugar), f = avg(fat), na = avg(sodium), v = avg(vf), dk = avg(drinkKcal)
  if (p < L.protein * 0.9) {
    out.push({
      area: 'food', tone: p < L.protein * 0.7 ? 'bad' : 'warn', tag: 'ขาด', icon: '🥩',
      title: `โปรตีนเฉลี่ย ${fmt(p)} g/วัน ขาด ${fmt(L.protein - p)} g (เป้า ${L.protein} g)`,
      detail: 'โปรตีนไม่พอ = หิวง่าย และน้ำหนักที่ลดเป็นกล้ามเนื้อมากขึ้น',
      tips: ['เพิ่มไข่ 2 ฟองมื้อเช้า (~12 g)', 'อกไก่/ปลา/เต้าหู้ 1 ฝ่ามือทุกมื้อหลัก (~25 g)', 'นมโปรตีน/กรีกโยเกิร์ตแทนขนม (~20 g)'],
    })
  } else out.push({ area: 'food', tone: 'good', tag: 'ดี', icon: '🥩', title: `โปรตีนเฉลี่ย ${fmt(p)} g/วัน ถึงเป้า` })
  if (s > L.sugar) {
    const drinkShare = avg(qs.map((q) => q.drinkSugar)) / Math.max(1, s)
    out.push({
      area: 'food', tone: s > L.sugar * 1.5 ? 'bad' : 'warn', tag: 'เกิน', icon: '🍬',
      title: `น้ำตาลเฉลี่ย ${fmt(s)} g/วัน เกิน ${fmt(s - L.sugar)} g (เกณฑ์ ${L.sugar} g)`,
      detail: drinkShare >= 0.4 ? `${Math.round(drinkShare * 100)}% มาจากเครื่องดื่ม — สั่งหวานน้อย/ไม่หวานลดได้มากที่สุด` : 'ส่วนใหญ่มาจากขนมและของหวาน',
    })
  } else out.push({ area: 'food', tone: 'good', tag: 'ดี', icon: '🍬', title: `น้ำตาลเฉลี่ย ${fmt(s)} g/วัน ไม่เกินเกณฑ์` })
  if (f > L.fat * 1.1) {
    out.push({
      area: 'food', tone: 'warn', tag: 'เกิน', icon: '🧈',
      title: `ไขมันเฉลี่ย ${fmt(f)} g/วัน เกิน ${fmt(f - L.fat)} g (≈ ${fmt((f - L.fat) * 9)} kcal)`,
      detail: 'ไขมันแคลสูงสุดต่อกรัม — เปลี่ยนทอด/กะทิ/หมูสามชั้น เป็น ต้ม นึ่ง ย่าง ลดแคลได้มากโดยกินปริมาณเท่าเดิม',
    })
  } else out.push({ area: 'food', tone: 'good', tag: 'ดี', icon: '🧈', title: `ไขมันเฉลี่ย ${fmt(f)} g/วัน อยู่ในเกณฑ์` })
  if (na > L.sodium * 1.1) {
    out.push({
      area: 'food', tone: 'warn', tag: 'เกิน', icon: '🧂',
      title: `โซเดียมเฉลี่ย ${fmt(na)} มก./วัน (เกณฑ์ ${fmt(L.sodium)})`,
      detail: 'ไม่ทำให้อ้วน แต่ทำให้บวมน้ำ น้ำหนักบนตาชั่งจึงดูไม่ลดทั้งที่ไขมันลด — ลดน้ำซุป น้ำจิ้ม ของหมักดอง ดื่มน้ำเปล่าเพิ่ม',
    })
  }
  if (v < VF_GOAL * 0.6) {
    out.push({
      area: 'food', tone: 'warn', tag: 'ขาด', icon: '🥦',
      title: `ผักผลไม้เฉลี่ย ${v.toFixed(1)}/${VF_GOAL} ส่วน/วัน`,
      detail: 'ผักช่วยให้อิ่มนานด้วยแคลต่ำ — สั่งผัดผัก/ต้มจืด/ยำเพิ่ม 1 จาน และกินผลไม้แทนขนม',
    })
  } else if (v >= VF_GOAL * 0.8) out.push({ area: 'food', tone: 'good', tag: 'ดี', icon: '🥦', title: `ผักผลไม้เฉลี่ย ${v.toFixed(1)} ส่วน/วัน` })
  if (dk > 150) {
    out.push({
      area: 'food', tone: 'warn', tag: 'เกิน', icon: '🧋',
      title: `เครื่องดื่มให้แคลเฉลี่ย ${fmt(dk)} kcal/วัน`,
      detail: `≈ ${((dk * 7) / KCAL_PER_KG).toFixed(2)} กก./สัปดาห์ — เปลี่ยนเป็นหวานน้อย นมจืด/โอ๊ต หรือชา/กาแฟดำ ไม่ต้องลดอาหารเลย`,
    })
  }
  return out
}

const thMonth = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })
}

/** ใช้ทางเลือกของโค้ช: รวมเข้ากับแผนหลัก (เป้าแคลทั้งแอป + เป้าเดินเร็วรายวัน) หรือตั้งแผนหลักใหม่ */
export async function applyOption(o: FixOption, current: number, today: string) {
  if (o.extend) {
    await db.profile.update('me', {
      planStartDate: today, planStartWeight: Math.round(current * 10) / 10, planMonths: o.extend.months,
      ratePerWeek: o.extend.rate,
      adjust: o.extend.kcal ? { kind: 'extend', since: today, kcal: o.extend.kcal, walkMin: 0, burn: 0, gap: 0 } : undefined,
    })
  } else if (o.apply) {
    await db.profile.update('me', { adjust: { ...o.apply, since: today } })
  }
}
export const clearAdjust = () => db.profile.update('me', { adjust: undefined })
