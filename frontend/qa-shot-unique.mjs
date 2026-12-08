/** Capture d'un seul écran : node qa-shot-unique.mjs <url> <quart> <sortie.png> <largeur> */
import { chromium } from '@playwright/test'

const [BASE, CHEMIN, QUART, SORTIE, LARGEUR] = process.argv.slice(2)
const nav = await chromium.launch()
const ctx = await nav.newContext({ viewport: { width: Number(LARGEUR ?? 1440), height: 960 } })
await ctx.addInitScript((q) => localStorage.setItem('seamtech-quart', q), QUART ?? 'nuit')
const page = await ctx.newPage()
await page.goto(`${BASE}${CHEMIN}`, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(1200)
await page.screenshot({ path: SORTIE })
console.log('ok', SORTIE)
await nav.close()
