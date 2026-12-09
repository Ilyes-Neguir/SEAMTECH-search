/**
 * Décision d'affichage de la voile 3D — logique pure, sans DOM.
 *
 * Section 8 du brief : la voile WebGL ne doit tourner que si l'écran est large
 * (>= 1024 px), si le mouvement n'est pas réduit, et si un contexte WebGL est
 * réellement disponible. Sinon on rend le plan de voile SVG statique, à la même
 * taille (aucun décalage de mise en page).
 *
 * Cette fonction existe pour être testable sans navigateur : le composant se
 * contente de lui passer des faits (largeur, préférences, WebGL) et de rendre
 * la décision. L'ordre de priorité compte : le mouvement réduit prime sur la
 * taille, la taille prime sur WebGL — peu importe la raison, la repli est le
 * même, mais le motif sert au diagnostic.
 */

export type MotifVoile3d = "active" | "ecran-etroit" | "mouvement-reduit" | "sans-webgl"

export type DecisionVoile3d = {
  /** true = canvas WebGL animé ; false = plan SVG statique. */
  active: boolean
  motif: MotifVoile3d
}

export type FaitsVoile3d = {
  /** Largeur de la fenêtre en pixels CSS. */
  largeur: number
  /** `prefers-reduced-motion: reduce` évalué par l'appelant. */
  mouvementReduit: boolean
  /** Un contexte WebGL a-t-il pu être créé ? */
  webgl: boolean
}

/** Largeur minimale d'affichage de la voile animée (section 8). */
export const LARGEUR_MIN_VOILE = 1024

export function decisionVoile3d({ largeur, mouvementReduit, webgl }: FaitsVoile3d): DecisionVoile3d {
  if (mouvementReduit) return { active: false, motif: "mouvement-reduit" }
  if (!Number.isFinite(largeur) || largeur < LARGEUR_MIN_VOILE) return { active: false, motif: "ecran-etroit" }
  if (!webgl) return { active: false, motif: "sans-webgl" }
  return { active: true, motif: "active" }
}

/**
 * La boucle d'animation ne doit dessiner que si la voile est active, si son
 * cadre est dans la vue et si l'onglet est visible (section 8 : pause sur
 * `visibilitychange`, pause hors viewport).
 */
export function doitDessinerVoile3d(faits: {
  active: boolean
  dansVue: boolean
  ongletVisible: boolean
}): boolean {
  return faits.active && faits.dansVue && faits.ongletVisible
}
