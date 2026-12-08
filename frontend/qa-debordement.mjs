/** Diagnostic : quels éléments dépassent la largeur de la fenêtre sur un écran ? */
import { chromium } from '@playwright/test'
import crypto from 'node:crypto'

const BASE = process.argv[2] ?? 'http://127.0.0.1:3123'
const CHEMIN = process.argv[3] ?? '/fichiers'
const LARGEUR = Number(process.argv[4] ?? 768)
const SECRET = 'e2e-session-secret-not-for-production-use'

function jeton() {
  const now = Date.now()
  const exp = now + 3600_000
  const charge = { mode: 'secours', identifiant: 'qa', nom: null, role: 'admin', idSession: null, jeton: null, idUtilisateur: null, doitChangerMotDePasse: false }
  const body = `v2.${now}.${exp}.${Buffer.from(JSON.stringify(charge)).toString('base64url')}`
  return `${body}.${crypto.createHmac('sha256', SECRET).update(body).digest('base64url')}`
}

const nav = await chromium.launch()
const ctx = await nav.newContext({ viewport: { width: LARGEUR, height: 900 } })
await ctx.addInitScript(() => localStorage.setItem('seamtech-quart', 'nuit'))
await ctx.addCookies([{ name: 'seamtech_session', value: jeton(), url: BASE }])
await ctx.addCookies([{ name: 'seamtech_csrf', value: 'qa', url: BASE }])
const page = await ctx.newPage()
await page.goto(`${BASE}${CHEMIN}`, { waitUntil: 'domcontentloaded', timeout: 45000 })
await page.waitForTimeout(1200)

const chaine = await page.evaluate(() => {
  const sel = Array.from(document.querySelectorAll('select')).find((s) => (s.textContent || '').includes('Tous les dossiers'))
  const out = []
  let el = sel
  while (el && el !== document.documentElement) {
    const r = el.getBoundingClientRect()
    out.push({ tag: el.tagName.toLowerCase(), cls: (el.className || '').toString().slice(0, 90), w: Math.round(r.width), left: Math.round(r.left) })
    el = el.parentElement
  }
  return out
})
console.log('CHAINE', JSON.stringify(chaine, null, 1))

const coupables = await page.evaluate((limite) => {
  const out = []
  for (const el of Array.from(document.querySelectorAll('body *'))) {
    const r = el.getBoundingClientRect()
    if (r.width === 0) continue
    if (r.right > limite + 2) {
      out.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className || '').toString().slice(0, 120),
        right: Math.round(r.right),
        width: Math.round(r.width),
        txt: (el.textContent || '').trim().slice(0, 40),
      })
    }
  }
  return out.slice(0, 12)
}, LARGEUR)

console.log(JSON.stringify({ scrollWidth: await page.evaluate(() => document.documentElement.scrollWidth), coupables }, null, 2))
await nav.close()
