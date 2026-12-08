import { chromium } from '@playwright/test'
import crypto from 'node:crypto'
import { mkdirSync } from 'node:fs'

const BASE = 'http://127.0.0.1:3123'
const SECRET = 'e2e-session-secret-not-for-production-use'
mkdirSync(new URL('./shots/', import.meta.url), { recursive: true })

function jeton(mode, role, identifiant) {
  const now = Date.now()
  const exp = now + 3600_000
  const charge = { mode, identifiant, nom: null, role, idSession: null, jeton: null, idUtilisateur: null, doitChangerMotDePasse: false }
  const encoded = Buffer.from(JSON.stringify(charge)).toString('base64url')
  const body = `v2.${now}.${exp}.${encoded}`
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url')
  return `${body}.${sig}`
}

const pages = [
  ['login', '/login', false],
  ['recherche', '/recherche', true],
  ['dossiers', '/dossiers', true],
  ['fichiers', '/fichiers', true],
  ['nouveau', '/nouveau', true],
  ['confiance', '/confiance', true],
  ['notifications', '/notifications', true],
  ['comptes', '/comptes', true],
  ['qualite', '/qualite', true],
  ['gabarits', '/gabarits', true],
  ['approvals', '/approvals', true],
  ['comparaison', '/comparaison', true],
  ['validation', '/validation', true],
]

const browser = await chromium.launch()
const problems = []

for (const [nom, chemin, auth] of pages) {
  for (const quart of ['nuit', 'jour']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
    await context.addInitScript((q) => localStorage.setItem('seamtech-quart', q), quart)
    if (auth) {
      await context.addCookies([{ name: 'seamtech_session', value: jeton('secours', 'admin', 'qa-visuel'), url: BASE }])
      await context.addCookies([{ name: 'seamtech_csrf', value: 'qa', url: BASE }])
    }
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(`${nom}/${quart} pageerror: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push(`${nom}/${quart} console: ${m.text().slice(0, 160)}`)
    })
    const rep = await page.goto(`${BASE}${chemin}`, { waitUntil: 'domcontentloaded', timeout: 45000 })
    await page.waitForTimeout(1200)
    const url = new URL(page.url()).pathname
    const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
    if (dims.sw > dims.cw + 2) problems.push(`${nom}/${quart} overflow ${dims.sw}>${dims.cw}`)
    if (!nom.startsWith('login') && url === '/login') problems.push(`${nom}/${quart} REDIRIGÉ vers login (auth cassée)`)
    {
      const cdp = await page.context().newCDPSession(page)
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' })
      const { writeFileSync } = await import('node:fs')
      writeFileSync(`/home/user/dd8347a5-7852-45b0-8748-b624be8818ff/qa/shots/${nom}-${quart}.png`, Buffer.from(shot.data, 'base64'))
      await cdp.detach()
    }
    console.log(`${nom}/${quart} ${rep?.status()} ${url} ${dims.sw}/${dims.cw}`)
    await context.close()
  }
}

// Mobile
for (const [nom, chemin, auth] of [['login', '/login', false], ['recherche', '/recherche', true], ['dossiers', '/dossiers', true]]) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })
  await context.addInitScript(() => localStorage.setItem('seamtech-quart', 'nuit'))
  if (auth) {
    await context.addCookies([{ name: 'seamtech_session', value: jeton('secours', 'admin', 'qa-visuel'), url: BASE }])
    await context.addCookies([{ name: 'seamtech_csrf', value: 'qa', url: BASE }])
  }
  const page = await context.newPage()
  page.on('pageerror', (e) => problems.push(`${nom}/375 pageerror: ${e.message}`))
  await page.goto(`${BASE}${chemin}`, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await page.waitForTimeout(900)
  const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  if (dims.sw > dims.cw + 2) problems.push(`${nom}/375 overflow ${dims.sw}>${dims.cw}`)
  {
    const cdp = await page.context().newCDPSession(page)
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' })
    const { writeFileSync } = await import('node:fs')
    writeFileSync(`/home/user/dd8347a5-7852-45b0-8748-b624be8818ff/qa/shots/${nom}-375.png`, Buffer.from(shot.data, 'base64'))
    await cdp.detach()
  }
  console.log(`${nom}/375 ${dims.sw}/${dims.cw}`)
  await context.close()
}

// Largeurs intermédiaires (768, 1024) : on ne capture pas, on vérifie
// seulement le débordement horizontal et les erreurs de page — c'est la
// revue de mise en page demandée par la section 11.8.
for (const largeur of [768, 1024]) {
  for (const [nom, chemin, auth] of pages) {
    for (const quart of ['nuit', 'jour']) {
      const context = await browser.newContext({ viewport: { width: largeur, height: 900 } })
      await context.addInitScript((q) => localStorage.setItem('seamtech-quart', q), quart)
      if (auth) {
        await context.addCookies([{ name: 'seamtech_session', value: jeton('secours', 'admin', 'qa-visuel'), url: BASE }])
        await context.addCookies([{ name: 'seamtech_csrf', value: 'qa', url: BASE }])
      }
      const page = await context.newPage()
      page.on('pageerror', (e) => problems.push(`${nom}/${quart}/${largeur} pageerror: ${e.message}`))
      await page.goto(`${BASE}${chemin}`, { waitUntil: 'domcontentloaded', timeout: 45000 })
      await page.waitForTimeout(500)
      const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
      if (dims.sw > dims.cw + 2) problems.push(`${nom}/${quart}/${largeur} overflow ${dims.sw}>${dims.cw}`)
      await context.close()
    }
  }
}

await browser.close()
console.log('\nPROBLEMS:')
console.log(problems.length ? problems.join('\n') : 'none')
