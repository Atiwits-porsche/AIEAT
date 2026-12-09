import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type MealEntry, type Profile, type WeightLog } from '../lib/db'
import { fmt1, fmtInt, type MeasuredBmr } from '../lib/calc'
import { addDays } from '../lib/date'
import { coach, WINDOW, type Area, type CoachItem, type Status } from '../lib/coach'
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
  if (!c) return null
  const h = HEAD[c.status]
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

      {c.options.length > 0 && (
        <div className="mt-3">
          <div className="text-sm font-medium">เลือกวิธีปรับ</div>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {c.options.map((o) => (
              <div key={o.title} className={`rounded-xl border p-2 ${o.warn ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200'}`}>
                <div className="text-[11px] text-slate-500">{o.icon} {o.title}</div>
                <div className="text-sm font-semibold leading-snug">{o.value}</div>
                {o.note && <div className="mt-0.5 text-[10px] leading-tight text-slate-500">{o.note}</div>}
                {o.warn && <div className="mt-0.5 text-[10px] text-amber-700">ยากหรือต่ำเกินไป ไม่แนะนำแบบเดียว</div>}
              </div>
            ))}
          </div>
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
