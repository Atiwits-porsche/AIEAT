import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type MealEntry, type Profile, type WeightLog } from '../lib/db'
import { fmt1, fmtInt, type MeasuredBmr } from '../lib/calc'
import { addDays } from '../lib/date'
import { applyOption, clearAdjust, coach, WINDOW, type Area, type CoachItem, type FixOption, type Status } from '../lib/coach'
import { calorieTarget } from '../lib/calc'
import { formatThaiDate } from '../lib/date'
import type { CustomIndex } from '../lib/nutrition'

const HEAD: Record<Status, { icon: string; title: string; cls: string }> = {
  reached: { icon: '🎉', title: 'ถึงน้ำหนักเป้าหมายแล้ว', cls: 'bg-emerald-50 text-emerald-900' },
  insufficient: { icon: '⏳', title: 'ข้อมูลยังไม่พอจะดูแนวโน้ม', cls: 'bg-slate-50 text-slate-700' },
  gaining: { icon: '📈', title: 'น้ำหนักกำลังขึ้น — สวนทางกับแผน', cls: 'bg-red-50 text-red-900' },
  behind: { icon: '🐢', title: 'ลดช้ากว่าแผน', cls: 'bg-amber-50 text-amber-900' },
  'on-track': { icon: '✅', title: 'ลดได้ตามแผน', cls: 'bg-emerald-50 text-emerald-900' },
  ahead: { icon: '🚀', title: 'ลดเร็วกว่าแผน (ยังปลอดภัย)', cls: 'bg-emerald-50 text-emerald-900' },
  'too-fast': { icon: '⚠️', title: 'ลดเร็วเกินไป', cls: 'bg-amber-50 text-amber-900' },
}

const AREAS: { key: Area; label: string }[] = [
  { key: 'data', label: '📝 ข้อมูล' },
  { key: 'kcal', label: '🔥 แคลอรี่' },
  { key: 'food', label: '🥗 อาหาร: อะไรเกิน อะไรขาด' },
  { key: 'exercise', label: '🏃 ออกกำลังกาย' },
  { key: 'life', label: '🌙 พฤติกรรมอื่นๆ' },
]

const TAG: Record<CoachItem['tone'], string> = {
  bad: 'bg-red-100 text-red-700', warn: 'bg-amber-100 text-amber-800', info: 'bg-sky-100 text-sky-800', good: 'bg-emerald-100 text-emerald-700',
}

export default function CoachCard({ profile, weights, entries, today, measured, bonus, custom }: {
  profile: Profile; weights: WeightLog[]; entries: MealEntry[]; today: string
  measured?: MeasuredBmr; bonus?: Map<string, number>; custom?: CustomIndex
}) {
  const from = addDays(today, -WINDOW)
  const acts = useLiveQuery(() => db.activities.where('date').between(from, today, true, true).toArray(), [from, today])
  const c = useMemo(
    () => (acts ? coach({ profile, weights, entries, acts, today, measured, bonus, custom }) : null),
    [acts, profile, weights, entries, today, measured, bonus, custom],
  )
  const [pick, setPick] = useState<string | null>(null)
  const [showAgain, setShowAgain] = useState(false)
  if (!c) return null
  const h = HEAD[c.status]
  const adj = profile.adjust
  const adjDays = adj ? Math.round((Date.parse(today) - Date.parse(adj.since)) / 86_400_000) : 0
  // เพิ่งปรับแผน: รอผลก่อน (แนวโน้มน้ำหนักใช้ข้อมูล 2–4 สัปดาห์)
  const waiting = !!adj && adjDays < 14 && !showAgain
  const chosen = c.options.find((o) => o.key === pick)
  const targetNow = calorieTarget(profile, c.current, measured).target
  const problems = c.items.filter((i) => i.tone !== 'good').length

  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="ต้องปรับอะไร">
      <h2 className="font-semibold">🧭 ต้องปรับอะไร?</h2>
      <p className="text-[11px] text-slate-500">วิเคราะห์ {WINDOW} วันล่าสุด: แนวโน้มน้ำหนัก แคลที่กิน อาหาร ออกกำลังกาย และการนอน</p>

      <div className={`mt-2 rounded-xl px-3 py-2 ${h.cls}`}>
        <div className="font-semibold">{h.icon} {h.title}</div>
        {c.rate && c.status !== 'reached' && (
          <div className="mt-0.5 text-sm">
            ลดจริง <b>{fmt1(c.rate.perWeekKg)}</b> กก./สัปดาห์ · แผนต้องการ <b>{c.need.toFixed(2)}</b>
          </div>
        )}
        {(c.status === 'behind' || c.status === 'gaining') && c.gapKcal !== undefined && (
          <div className="text-sm">ต้องเพิ่มส่วนขาดอีก <b>~{fmtInt(c.gapKcal)} kcal/วัน</b> ถึงจะทันแผน</div>
        )}
        {c.status === 'insufficient' && (
          <div className="text-sm">ชั่งน้ำหนักเช้าอย่างน้อย 5 วันในช่วง 1–2 สัปดาห์ แล้วจะเทียบกับแผนได้ — ระหว่างนี้ดูด้านล่างว่าอาหาร/ออกกำลังกายต้องปรับอะไร</div>
        )}
        {c.status === 'on-track' && <div className="text-sm">ทำแบบเดิมต่อไป — ด้านล่างคือจุดที่ทำให้ดีขึ้นได้อีก</div>}
        {c.status === 'ahead' && <div className="text-sm">ถ้ารู้สึกหิวหรือเพลีย กินเพิ่มได้เล็กน้อย โดยเฉพาะโปรตีน</div>}
        {c.status === 'too-fast' && <div className="text-sm">เกิน 1% ของน้ำหนักตัว/สัปดาห์ เสี่ยงเสียกล้ามเนื้อและหลุดง่าย</div>}
      </div>

      {adj && (
        <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
          <div className="font-semibold">🧭 ใช้แผนปรับอยู่ · ตั้งแต่ {formatThaiDate(adj.since)} ({adjDays} วัน)</div>
          <ul className="mt-0.5 list-disc pl-5 text-xs">
            <li>เป้าแคลวันละ <b>{fmtInt(targetNow)}</b> kcal{adj.kcal !== 0 && ` (${adj.kcal > 0 ? '+' : '−'}${fmtInt(Math.abs(adj.kcal))} จากสูตร)`}</li>
            {adj.walkMin > 0 && <li>คาร์ดิโอ/เดินเร็วเพิ่มวันละ <b>{adj.walkMin}</b> นาที (~{fmtInt(adj.burn)} kcal ไม่กินคืน)</li>}
          </ul>
          <p className="mt-1 text-[11px] text-sky-800">
            {adjDays < 14 ? `รวมเข้ากับแผนหลักแล้ว (หน้าบันทึก งบสัปดาห์ ออกกำลัง) — ให้เวลา 2–3 สัปดาห์ก่อนดูผล น้ำหนักช่วงแรกแกว่งจากน้ำ` : 'ครบ 2 สัปดาห์แล้ว ดูสถานะด้านบนว่าทันแผนหรือยัง ถ้ายังช้าอยู่เลือกปรับใหม่ได้'}
          </p>
          <div className="mt-1.5 flex gap-3 text-xs">
            {waiting && c.options.length > 0 && <button onClick={() => setShowAgain(true)} className="text-sky-700 underline">ดูทางเลือกอีกครั้ง</button>}
            <button onClick={() => { void clearAdjust(); setPick(null) }} className="text-slate-500 underline">ยกเลิกแผนปรับ</button>
          </div>
        </div>
      )}

      {c.options.length > 0 && !waiting && (
        <div className="mt-3">
          <div className="text-sm font-medium">{adj ? 'ปรับใหม่ (จะแทนที่แผนปรับเดิม)' : 'เลือกวิธีปรับ'}</div>
          <div className="mt-1 grid grid-cols-2 gap-2" role="radiogroup" aria-label="วิธีปรับ">
            {c.options.map((o) => (
              <button key={o.key} role="radio" aria-checked={pick === o.key} onClick={() => setPick(pick === o.key ? null : o.key)}
                className={`rounded-xl border p-2 text-left ${pick === o.key ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-300' : o.warn ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200'}`}>
                <div className="text-[11px] text-slate-500">{o.icon} {o.title}</div>
                <div className="text-sm font-semibold leading-snug">{o.value}</div>
                {o.note && <div className="mt-0.5 text-[10px] leading-tight text-slate-500">{o.note}</div>}
                {o.warn && <div className="mt-0.5 text-[10px] text-amber-700">ยากหรือต่ำเกินไป ไม่แนะนำแบบเดียว</div>}
              </button>
            ))}
          </div>
          {chosen ? (
            <ApplyBox o={chosen} profile={profile} current={c.current} measured={measured}
              onApply={async () => { await applyOption(chosen, c.current, today); setPick(null); setShowAgain(false) }} />
          ) : (
            <p className="mt-1 text-[11px] text-slate-400">แตะเลือกวิธีที่ทำได้จริง แล้วกด “ใช้แผนนี้” เพื่อรวมเข้ากับแผนหลัก</p>
          )}
        </div>
      )}

      {c.activityFix && (
        <button
          onClick={() => db.profile.update('me', { activity: c.activityFix!.key })}
          className="mt-2 w-full rounded-xl border border-emerald-300 px-3 py-2 text-left text-sm text-emerald-800"
        >
          🔄 ปรับระดับกิจกรรมให้ตรงกับที่ร่างกายใช้จริง: “{c.activityFix.label}”
          <span className="block text-xs text-emerald-700">เป้าแคลใหม่ ~{fmtInt(c.activityFix.target)} kcal/วัน (TDEE จริง {fmtInt(c.realTdee!)} · สูตร {fmtInt(c.formulaTdee)})</span>
        </button>
      )}

      <div className="mt-3 space-y-3">
        {AREAS.map((a) => {
          const list = c.items.filter((i) => i.area === a.key)
          if (!list.length) return null
          return (
            <div key={a.key}>
              <div className="text-sm font-medium">{a.label}</div>
              <ul className="mt-1 space-y-1.5">
                {list.map((i, k) => <Item key={k} i={i} />)}
              </ul>
            </div>
          )
        })}
      </div>
      {problems === 0 && c.items.length > 0 && <p className="mt-2 text-sm text-emerald-700">ทุกด้านอยู่ในเกณฑ์ดี 👍</p>}
      {c.completeDays < 3 && (
        <p className="mt-2 text-[11px] text-slate-400">* บันทึกอาหารครบอย่างน้อย 3 วัน จะวิเคราะห์คุณภาพอาหารได้ · ครบ 14 วัน + ชั่งน้ำหนักต่อเนื่อง จะคำนวณ TDEE จริงได้</p>
      )}
    </section>
  )
}

function Item({ i }: { i: CoachItem }) {
  if (i.tone === 'good') {
    return (
      <li className="flex items-start gap-2 text-xs text-slate-600">
        <span>{i.icon}</span><span className="flex-1">{i.title}</span>
        {i.tag && <span className={`shrink-0 rounded-full px-1.5 text-[10px] ${TAG.good}`}>{i.tag}</span>}
      </li>
    )
  }
  return (
    <li className="rounded-xl bg-slate-50 px-3 py-2">
      <div className="flex items-start gap-2 text-sm">
        <span>{i.icon}</span>
        <span className="flex-1 font-medium">{i.title}</span>
        {i.tag && <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${TAG[i.tone]}`}>{i.tag}</span>}
      </div>
      {i.detail && <p className="mt-0.5 pl-6 text-xs text-slate-600">{i.detail}</p>}
      {i.tips && i.tips.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-10 text-xs text-slate-600">
          {i.tips.map((t) => <li key={t}>{t}</li>)}
        </ul>
      )}
    </li>
  )
}

function ApplyBox({ o, profile, current, measured, onApply }: {
  o: FixOption; profile: Profile; current: number; measured?: MeasuredBmr; onApply: () => void
}) {
  const now = calorieTarget(profile, current, measured).target
  const lines: string[] = []
  if (o.extend) {
    const adj = o.extend.kcal ? { kind: 'extend' as const, since: '0000-00-00', kcal: o.extend.kcal, walkMin: 0, burn: 0, gap: 0 } : undefined
    const t = calorieTarget({ ...profile, ratePerWeek: o.extend.rate, adjust: adj }, current, measured).target
    lines.push(`แผนหลักใหม่: ${o.extend.months} เดือน ลด ${o.extend.rate} กก./สัปดาห์ (เริ่มวันนี้)`)
    lines.push(`เป้าแคลวันละ ${fmtInt(t)} kcal (ตอนนี้ ${fmtInt(now)})${adj ? ' = เท่าที่กินจริงเฉลี่ย' : ''}`)
    if (profile.adjust) lines.push('แทนที่แผนปรับเดิม')
  } else if (o.apply) {
    const t = calorieTarget({ ...profile, adjust: { ...o.apply, since: '0000-00-00' } }, current, measured).target
    lines.push(`เป้าแคลวันละ ${fmtInt(t)} kcal (ตอนนี้ ${fmtInt(now)}) — ใช้ทั้งแอปตั้งแต่วันนี้`)
    if (o.apply.walkMin > 0) lines.push(`เพิ่มเป้าคาร์ดิโอ/เดินเร็ววันละ ${o.apply.walkMin} นาที ในหน้าบันทึกและหน้าออกกำลัง`)
    if (o.apply.walkMin > 0 && profile.addExercise) lines.push(`แคล ~${fmtInt(o.apply.burn)} จากส่วนนี้จะไม่ถูกนำไปเพิ่มงบกิน`)
    lines.push('แผนหลัก (ระยะเวลา/วันถึงเป้า) คงเดิม')
  }
  return (
    <div className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm">
      <div className="font-medium text-emerald-900">จะเปลี่ยนอะไรบ้าง</div>
      <ul className="mt-0.5 list-disc pl-5 text-xs text-emerald-900">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
      <button onClick={onApply} className="mt-2 w-full rounded-xl bg-emerald-600 py-2.5 font-semibold text-white">✅ ใช้แผนนี้</button>
      <p className="mt-1 text-[10px] text-emerald-800">ยกเลิกหรือเปลี่ยนได้ทุกเมื่อ · ไม่ย้อนไปเปลี่ยนเป้าของวันที่ผ่านมา</p>
    </div>
  )
}
