// เครื่องดื่มชงแบบสั่งเอง: เมนู + นม + ความหวาน + ขนาดแก้ว + ท็อปปิ้ง
//
// ค่าคิดที่แก้ว M (16oz, เย็นใส่น้ำแข็ง) แล้วคูณตามขนาด:
// - ผงมัทฉะ 1 ช็อต ~3–4g ≈ 12 kcal · กาแฟ 2 ช็อต ≈ 5 kcal · ผงโกโก้ไม่หวาน ~15g ≈ 50 kcal
// - นม ~200ml ต่อแก้ว M (ค่าตามฉลากนมแต่ละชนิด; อัลมอนด์/ถั่วเหลืองเป็นสูตรไม่หวานแบบที่คาเฟ่ใช้) · น้ำตาลในนมโอ๊ต/นมหวานนับเป็นน้ำตาลอิสระ แลคโตสในนมวัวไม่นับ
// - หวาน 100% = น้ำเชื่อม ~24g น้ำตาลต่อแก้ว M (ร้านคาเฟ่ทั่วไป 2–3 ปั๊ม) · 0/25/50/75/100/120% ตามที่ร้านให้เลือก
import type { Nutrients } from './nutrition'

type V = { kcal: number; n: Nutrients }
const v = (kcal: number, protein: number, fat: number, sugar: number, sodium: number): V => ({ kcal, n: { protein, fat, sugar, sodium } })

export interface DrinkBase { key: string; label: string; base: V; milk: boolean; liquid?: V; extraShot?: V }
export const DRINK_BASES: DrinkBase[] = [
  { key: 'matcha', label: 'มัทฉะลาเต้', base: v(12, 1, 0.2, 0, 2), milk: true, extraShot: v(12, 1, 0.2, 0, 2) },
  { key: 'pure', label: 'เพียวมัทฉะ (มัทฉะ + น้ำ)', base: v(12, 1, 0.2, 0, 2), milk: false, liquid: v(0, 0, 0, 0, 5), extraShot: v(12, 1, 0.2, 0, 2) },
  { key: 'coco', label: 'มัทฉะน้ำมะพร้าว', base: v(12, 1, 0.2, 0, 2), milk: false, liquid: v(40, 0.5, 0, 9, 200), extraShot: v(12, 1, 0.2, 0, 2) },
  { key: 'orange', label: 'มัทฉะส้ม', base: v(12, 1, 0.2, 0, 2), milk: false, liquid: v(65, 1, 0.3, 13, 2), extraShot: v(12, 1, 0.2, 0, 2) },
  { key: 'hojicha', label: 'โฮจิฉะลาเต้', base: v(8, 0.5, 0, 0, 2), milk: true, extraShot: v(8, 0.5, 0, 0, 2) },
  { key: 'latte', label: 'ลาเต้ (กาแฟ)', base: v(5, 0.3, 0, 0, 10), milk: true, extraShot: v(3, 0.2, 0, 0, 5) },
  { key: 'americano', label: 'อเมริกาโน่', base: v(5, 0.3, 0, 0, 10), milk: false, liquid: v(0, 0, 0, 0, 5), extraShot: v(3, 0.2, 0, 0, 5) },
  { key: 'cocoa', label: 'โกโก้นม', base: v(50, 3, 2, 0, 10), milk: true },
  { key: 'thaitea', label: 'ชาไทยนม', base: v(5, 0, 0, 0, 5), milk: true },
]

export const DRINK_MILKS: { key: string; label: string; v: V }[] = [
  { key: 'whole', label: 'นมสด', v: v(130, 6.6, 7, 0, 90) },
  { key: 'lowfat', label: 'นมพร่องมันเนย', v: v(95, 6.8, 3, 0, 100) },
  { key: 'skim', label: 'นมขาดมันเนย', v: v(70, 7, 0.2, 0, 100) },
  { key: 'oat', label: 'นมโอ๊ต', v: v(120, 2, 6, 7, 100) },
  { key: 'almond', label: 'นมอัลมอนด์', v: v(30, 1, 2.5, 0, 140) },
  { key: 'soy', label: 'นมถั่วเหลือง', v: v(70, 6.5, 3.5, 0, 60) },
  { key: 'coconut', label: 'นมมะพร้าว', v: v(50, 0.3, 4.5, 3, 30) },
  { key: 'condensed', label: 'นมข้นจืด + นมสด (แบบชาไทย)', v: v(190, 9, 10, 0, 140) },
]

export const DRINK_SWEET = [0, 25, 50, 75, 100, 120]
export const SUGAR_100 = 24 // g ต่อแก้ว M

export const DRINK_SIZES: { key: string; label: string; f: number }[] = [
  { key: 'S', label: 'S 12oz', f: 0.75 },
  { key: 'M', label: 'M 16oz', f: 1 },
  { key: 'L', label: 'L 22oz', f: 1.35 },
]

export const DRINK_TOPS: { key: string; label: string; v: V }[] = [
  { key: 'shot', label: 'เพิ่มช็อต', v: v(0, 0, 0, 0, 0) }, // ค่าจริงมาจาก base.extraShot
  { key: 'cheese', label: 'ชีสโฟม/ครีมชีส', v: v(90, 1.5, 8, 4, 90) },
  { key: 'whip', label: 'วิปครีม', v: v(80, 0.5, 7, 4, 10) },
  { key: 'pearl', label: 'ไข่มุก', v: v(120, 0, 0, 12, 10) },
]

export interface DrinkInput { base: string; milk: string; sweet: number; size: string; tops: string[] }
export const DRINK_DEFAULT: DrinkInput = { base: 'matcha', milk: 'whole', sweet: 50, size: 'M', tops: [] }

const add = (a: V, b: V, k = 1): V => ({
  kcal: a.kcal + b.kcal * k,
  n: { protein: a.n.protein + b.n.protein * k, fat: a.n.fat + b.n.fat * k, sugar: a.n.sugar + b.n.sugar * k, sodium: a.n.sodium + b.n.sodium * k },
})

export function drinkBase(key: string) { return DRINK_BASES.find((b) => b.key === key) ?? DRINK_BASES[0] }

export function drinkCalc(i: DrinkInput): { kcal: number; n: Nutrients } {
  const b = drinkBase(i.base)
  const f = (DRINK_SIZES.find((s) => s.key === i.size) ?? DRINK_SIZES[1]).f
  let t = v(0, 0, 0, 0, 0)
  t = add(t, b.base, f)
  if (b.milk) t = add(t, (DRINK_MILKS.find((m) => m.key === i.milk) ?? DRINK_MILKS[0]).v, f)
  else if (b.liquid) t = add(t, b.liquid, f)
  const sugar = (SUGAR_100 * i.sweet) / 100
  t = add(t, v(sugar * 4, 0, 0, sugar, 0), f)
  for (const key of i.tops) {
    if (key === 'shot') { if (b.extraShot) t = add(t, b.extraShot) }
    else { const x = DRINK_TOPS.find((x) => x.key === key); if (x) t = add(t, x.v) }
  }
  return { kcal: Math.round(t.kcal), n: { protein: Math.round(t.n.protein), fat: Math.round(t.n.fat), sugar: Math.round(t.n.sugar), sodium: Math.round(t.n.sodium / 10) * 10 } }
}

/** ท็อปปิ้งที่ใช้ได้กับเมนูนี้ (เพิ่มช็อตได้เฉพาะมัทฉะ/โฮจิฉะ/กาแฟ) */
export const drinkTops = (base: string) => DRINK_TOPS.filter((t) => t.key !== 'shot' || !!drinkBase(base).extraShot)

/** ชื่อรายการ เช่น "มัทฉะลาเต้ · นมโอ๊ต · หวาน 50% · M 16oz + ชีสโฟม/ครีมชีส" */
export function drinkName(i: DrinkInput): string {
  const b = drinkBase(i.base)
  const parts = [b.label]
  if (b.milk) parts.push((DRINK_MILKS.find((m) => m.key === i.milk) ?? DRINK_MILKS[0]).label)
  parts.push(`หวาน ${i.sweet}%`, (DRINK_SIZES.find((s) => s.key === i.size) ?? DRINK_SIZES[1]).label)
  const tops = drinkTops(i.base).filter((t) => i.tops.includes(t.key)).map((t) => t.label)
  return parts.join(' · ') + tops.map((t) => ` + ${t}`).join('')
}

/** อ่านค่ากลับจากชื่อรายการ (ใช้ตอนเปิดตัวเลือกจากเมนูล่าสุด/หน้าแก้ไข) */
export function drinkParse(name: string): DrinkInput | undefined {
  const [head, ...topLabels] = name.split(' + ')
  const parts = head.split(' · ')
  const b = DRINK_BASES.find((x) => x.label === parts[0])
  if (!b) return
  let k = 1
  let milk = DRINK_DEFAULT.milk
  if (b.milk) {
    const m = DRINK_MILKS.find((x) => x.label === parts[k])
    if (!m) return
    milk = m.key
    k++
  }
  const sw = /^หวาน (\d+)%$/.exec(parts[k] ?? '')
  const size = DRINK_SIZES.find((s) => s.label === parts[k + 1])
  if (!sw || !size || parts.length !== k + 2) return
  const tops = topLabels.map((l) => DRINK_TOPS.find((t) => t.label === l)?.key).filter((x): x is string => !!x)
  return { base: b.key, milk, sweet: Number(sw[1]), size: size.key, tops }
}

/** คำค้นที่ควรเสนอตัวเลือกเครื่องดื่ม (เทียบกับข้อความที่ normalize แล้ว: ตัดวรรณยุกต์ ไม่มีช่องว่าง) */
export const DRINK_QUERY = /มัทฉะ|มัจฉะ|matcha|ชาเขียว|greentea|โฮจิ|hojicha|ลาเต|latte|อเมริกาโน|americano|โกโก|cocoa|ชาไทย|ชาเย็น|ชานม|นมโอ|oatmilk|กาแฟ|coffee/
