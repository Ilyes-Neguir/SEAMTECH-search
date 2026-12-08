/**
 * Contrôle local : un seul <main>, pas de bouton homonyme, et audit axe-core
 * (WCAG 2 AA) sur les écrans accessibles sans backend.
 * Usage : node qa-a11y.mjs http://127.0.0.1:3123
 */
import { chromium } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import crypto from 'node:crypto'

const BASE = process.argv[2] ?? 'http://127.0.0.1:3123'
const SECRET = 'e2e-session-secret-not-for-production-use'

function jeton() {
  const now = Date.now()
  const exp = now + 3600_000
  const charge = { mode: 'secours', identifiant: 'qa', nom: null, role: 'admin', idSession: null, jeton: null, idUtilisateur: null, doitChangerMotDePasse: false }
  const body = `v2.${now}.${exp}.${Buffer.from(JSON.stringify(charge)).toString('base64url')}`
  return `${body}.${crypto.createHmac('sha256', SECRET).update(body).digest('base64url')}`
}

const nav = await chromium.launch()
const souci = []

for (const quart of ['nuit', 'jour']) {
  // /login redirige un visiteur déjà connecté : il faut un contexte anonyme,
  // sinon on audite « / » en croyant auditer l'écran de connexion.
  const anonyme = await nav.newContext({ viewport: { width: 1440, height: 960 } })
  await anonyme.addInitScript((q) => localStorage.setItem('seamtech-quart', q), quart)
  const ctx = await nav.newContext({ viewport: { width: 1440, height: 960 } })
  await ctx.addInitScript((q) => localStorage.setItem('seamtech-quart', q), quart)
  await ctx.addCookies([{ name: 'seamtech_session', value: jeton(), url: BASE }])
  await ctx.addCookies([{ name: 'seamtech_csrf', value: 'qa', url: BASE }])

  for (const [chemin, connecte] of [['/login', false], ['/recherche', true]]) {
    const page = await (connecte ? ctx : anonyme).newPage()
    await page.goto(`${BASE}${chemin}`, { waitUntil: 'networkidle', timeout: 60000 })
    await page.waitForTimeout(800)

    const structure = await page.evaluate(() => ({
      mains: document.querySelectorAll('main').length,
      onglets: document.querySelectorAll('[role=tab]').length,
      cibleEvitement: Boolean(document.querySelector('main#contenu')),
    }))
    // Rôle calculé par le navigateur : c'est l'arbre que voit Playwright et
    // que la suite e2e interroge (getByRole('button', { name: 'Se connecter' })).
    structure.boutonsConnecter = await page.getByRole('button', { name: 'Se connecter', exact: true }).count()
    if (structure.mains !== 1) souci.push(`${chemin}/${quart}: ${structure.mains} <main>`)
    if (structure.boutonsConnecter > 1) souci.push(`${chemin}/${quart}: ${structure.boutonsConnecter} boutons « Se connecter »`)
    if (!structure.cibleEvitement) souci.push(`${chemin}/${quart}: pas de main#contenu`)

    const resultat = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    const graves = resultat.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    for (const v of graves) souci.push(`${chemin}/${quart}: axe ${v.id} [${v.impact}] ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)
    console.log(`${chemin}/${quart} : ${resultat.violations.length} violation(s), dont ${graves.length} grave(s), role=tab ${structure.onglets}, <main> ${structure.mains}`)
    await page.close()
  }
  await ctx.close()
  await anonyme.close()
}

await nav.close()
console.log('\nSOUCIS:', souci.length ? '\n' + souci.join('\n') : 'aucun')
