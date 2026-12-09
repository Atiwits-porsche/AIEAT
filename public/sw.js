// Service worker: ทำให้เปิดแอปได้แม้ออฟไลน์
// - หน้าเว็บ (navigation): network-first แล้ว fallback เป็น cache
// - ไฟล์อื่น (JS/CSS/ฟอนต์/ไอคอน): stale-while-revalidate
const CACHE = 'aieat-v2'
const REMINDER = 'aieat-reminder' // สถานะแจ้งเตือนออกกำลังกาย (หน้าเว็บเป็นคนเขียน)
const CORE = ['./', './index.html', './manifest.webmanifest', './icon.svg']

self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE)
      await c.addAll(CORE)
      // เก็บไฟล์ JS/CSS ที่หน้าเว็บใช้ไว้ด้วย เพื่อให้เปิดออฟไลน์ได้ตั้งแต่ครั้งแรก
      const html = await (await fetch('./index.html', { cache: 'no-cache' })).text()
      const assets = [...html.matchAll(/(?:src|href)="(?:\.\/)?(assets\/[^"]+)"/g)].map((m) => './' + m[1])
      if (assets.length) await c.addAll(assets)
    })(),
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== REMINDER).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const cacheable = (url) =>
  url.origin === self.location.origin ||
  url.hostname === 'fonts.googleapis.com' ||
  url.hostname === 'fonts.gstatic.com'

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (!cacheable(url)) return

  if (req.mode === 'navigate') {
    e.respondWith(
      // no-cache: ข้าม HTTP cache ของเบราว์เซอร์ (GitHub Pages ให้เก็บได้ 10 นาที) เพื่อให้ได้เวอร์ชันล่าสุดทันที
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put('./index.html', copy))
          return res
        })
        .catch(() => caches.match('./index.html', { ignoreVary: true })),
    )
    return
  }

  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req, { ignoreVary: true })
      const net = fetch(req)
        .then((res) => {
          if (res.ok || res.type === 'opaque') c.put(req, res.clone())
          return res
        })
        .catch(() => hit)
      return hit || net
    }),
  )
})

// ---------------- แจ้งเตือนออกกำลังกาย ----------------
const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }

async function remindCheck() {
  if (self.Notification && Notification.permission !== 'granted') return
  const c = await caches.open(REMINDER)
  const r = await c.match('./__reminder-state.json')
  if (!r) return
  const s = await r.json()
  if (!s.cfg || !s.cfg.on) return
  const now = new Date()
  const today = ymd(now)
  const day = s.days && s.days[today]
  if (!day || day.done >= day.total) return
  const m = now.getHours() * 60 + now.getMinutes()
  const due = (s.times || []).filter((t) => toMin(t) <= m)
  if (!due.length) return
  const slot = due.length - 1
  const key = `${today}|${due[slot]}`
  const nr = await c.match('./__reminder-notified.json')
  const sent = nr ? await nr.json() : {}
  if (sent[key]) return
  const keep = Object.fromEntries(Object.entries(sent).filter(([k]) => k.startsWith(today)))
  keep[key] = true
  await c.put('./__reminder-notified.json', new Response(JSON.stringify(keep), { headers: { 'content-type': 'application/json' } }))
  const left = day.total - day.done
  await self.registration.showNotification(slot === 0 ? '⏰ ได้เวลาออกกำลังกาย' : '⏰ ยังไม่ครบเป้าออกกำลังกายวันนี้', {
    body: `${day.done > 0 ? `ทำไปแล้ว ${day.done} นาที ` : ''}เหลืออีก ${left} นาที — ${day.label} 💪`,
    tag: 'aieat-exercise',
    renotify: true,
    icon: './icon-192.png',
    badge: './icon-192.png',
    data: { url: './' },
  })
}

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'aieat-remind-check') e.waitUntil(remindCheck().catch(() => {}))
})
self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'aieat-reminder') e.waitUntil(remindCheck().catch(() => {}))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const w of list) if ('focus' in w) return w.focus()
      return self.clients.openWindow('./')
    }),
  )
})
