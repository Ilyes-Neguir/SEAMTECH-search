/**
 * Capacité d'affichage de la voile 3D (section 10 du brief : test des
 * helpers purs — ici la garde WebGL / largeur / mouvement réduit).
 */

import assert from "node:assert/strict"
import { test } from "node:test"
import { LARGEUR_MIN_VOILE, decisionVoile3d, doitDessinerVoile3d } from "./voile3d.ts"

const grands = { largeur: 1440, mouvementReduit: false, webgl: true }

test("voile 3D : active sur un grand écran animable avec WebGL", () => {
  assert.deepEqual(decisionVoile3d(grands), { active: true, motif: "active" })
})

test("voile 3D : repli sous la largeur minimale, et à la largeur minimale elle passe", () => {
  assert.deepEqual(decisionVoile3d({ ...grands, largeur: LARGEUR_MIN_VOILE }), { active: true, motif: "active" })
  assert.deepEqual(decisionVoile3d({ ...grands, largeur: LARGEUR_MIN_VOILE - 1 }), {
    active: false,
    motif: "ecran-etroit",
  })
  assert.deepEqual(decisionVoile3d({ ...grands, largeur: 375 }), { active: false, motif: "ecran-etroit" })
})

test("voile 3D : une largeur inconnue (NaN, infini) dégrade au repli au lieu de casser", () => {
  // Une largeur non finie signifie « on ne sait pas » : on rend le plan SVG
  // statique plutôt que de parier sur un canvas dont la taille serait absurde.
  assert.deepEqual(decisionVoile3d({ ...grands, largeur: Number.NaN }), { active: false, motif: "ecran-etroit" })
  assert.deepEqual(decisionVoile3d({ ...grands, largeur: Number.POSITIVE_INFINITY }), {
    active: false,
    motif: "ecran-etroit",
  })
})

test("voile 3D : prefers-reduced-motion prime sur tout le reste", () => {
  assert.deepEqual(decisionVoile3d({ ...grands, mouvementReduit: true }), {
    active: false,
    motif: "mouvement-reduit",
  })
  // même coincé sur un écran étroit sans WebGL : le motif reste le mouvement
  assert.equal(decisionVoile3d({ largeur: 320, mouvementReduit: true, webgl: false }).motif, "mouvement-reduit")
})

test("voile 3D : sans contexte WebGL, repli SVG", () => {
  assert.deepEqual(decisionVoile3d({ ...grands, webgl: false }), { active: false, motif: "sans-webgl" })
})

test("voile 3D : la boucle ne dessine que visible, dans le cadre et active", () => {
  assert.equal(doitDessinerVoile3d({ active: true, dansVue: true, ongletVisible: true }), true)
  assert.equal(doitDessinerVoile3d({ active: true, dansVue: true, ongletVisible: false }), false)
  assert.equal(doitDessinerVoile3d({ active: true, dansVue: false, ongletVisible: true }), false)
  assert.equal(doitDessinerVoile3d({ active: false, dansVue: true, ongletVisible: true }), false)
})
