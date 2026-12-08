/**
 * Mesure du JavaScript de premier chargement, par page, en production.
 *
 * On mesure ce que le navigateur reçoit vraiment (octets sur le réseau, gzip
 * compris) plutôt que de deviner à partir des manifestes : c'est la seule
 * valeur comparable entre deux builds.
 *
 * Usage : node qa/mesure-bundle.mjs http://127.0.0.1:3123 sortie.json
 */
import { chromium } from '@playwright/test'
import crypto from 'node:crypto'
import { writeFileSync } from 'node:fs'

const BASE = process.argv[2] ?? 'http://127.0.0.1:3123'
const SORTIE = process.argv[3] ?? 'bundle.json'
const SECRET = 'e2e-session-secret-not-for-production-use'

function jeton(mode, role, identifiant) {
  const now = Date.now()
  const exp = now + 3600_000
  const charge = { mode, identifiant, nom: null, role, idSession: null, jeton: null, idUtilisateur: null, doitChangerMotDePasse: false }
  const body = `v2.${now}.${exp}.${Buffer.from(JSON.stringify(charge)).toString('base64url')}`
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url')
  return `${body}.${sig}`
}

const cibles = [
  ['login', '/login', false],
  ['recherche', '/recherche', true],
]

const navigateur = await chromium.launch()
const resultats = {}

for (const [nom, chemin, auth] of cibles) {
  const contexte = await navigateur.newContext({ viewport: { width: 1440, height: 960 } })
  await contexte.addInitScript(() => localStorage.setItem('seamtech-quart', 'nuit'))
  if (auth) {
    await contexte.addCookies([{ name: 'seamtech_session', value: jeton('secours', 'admin', 'mesure'), url: BASE }])
    await contexte.addCookies([{ name: 'seamtech_csrf', value: 'mesure', url: BASE }])
  }
  const page = await contexte.newPage()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')

  const scripts = new Map()
  cdp.on('Network.responseReceived', (e) => {
    if (e.type === 'Script') scripts.set(e.requestId, { url: e.response.url, octets: 0 })
  })
  cdp.on('Network.loadingFinished', (e) => {
    const s = scripts.get(e.requestId)
    if (s) s.octets = e.encodedDataLength
  })

  await page.goto(`${BASE}${chemin}`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.waitForTimeout(1500)

  const liste = [...scripts.values()].filter((s) => s.octets > 0)
  const total = liste.reduce((n, s) => n + s.octets, 0)
  const gros = [...liste].sort((a, b) => b.octets - a.octets).slice(0, 6)
  resultats[nom] = {
    chemin,
    fichiers: liste.length,
    premierChargementKo: Math.round(total / 1024),
    plusGros: gros.map((s) => ({ fichier: s.url.split('/').pop(), ko: Math.round(s.octets / 1024) })),
  }
  console.log(`${nom}: ${liste.length} scripts, ${Math.round(total / 1024)} Ko`)
  await contexte.close()
}

await navigateur.close()
writeFileSync(SORTIE, JSON.stringify(resultats, null, 2))
