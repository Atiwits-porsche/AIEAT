/** goal = เป้าที่ยิ่งทำมากยิ่งดี (เช่น ออกกำลังกาย) — สีฟ้า และเป็นสีเขียวเมื่อครบ */
export default function Ring({ value, max, size = 132, goal }: { value: number; max: number; size?: number; goal?: boolean }) {
  const stroke = size < 110 ? 10 : 12
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = max > 0 ? value / max : 0
  const over = pct > 1
  const shown = Math.min(pct, 1)
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={goal ? (pct >= 1 ? '#10b981' : '#0ea5e9') : over ? '#ef4444' : pct > 0.9 ? '#f59e0b' : '#10b981'}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - shown)}
        style={{ transition: 'stroke-dashoffset .4s ease' }}
      />
    </svg>
  )
}
