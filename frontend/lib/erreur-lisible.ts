/**
 * Rend lisible un message d'erreur venu de l'API.
 *
 * Le backend répond souvent `{ "detail": "…" }` et certains écrans affichaient
 * ce JSON brut. On extrait le détail ; si ce n'est pas du JSON, on nettoie le
 * préfixe « Erreur : » et on rend le texte tel quel. Module pur (testable sans
 * navigateur), aucune dépendance.
 */
export function erreurLisible(valeur: string | null | undefined): string {
  if (!valeur) return ''
  const brut = valeur.trim()

  const debut = brut[0]
  const fin = brut[brut.length - 1]
  if ((debut === '{' && fin === '}') || (debut === '[' && fin === ']')) {
    try {
      const objet = JSON.parse(brut) as { detail?: unknown; message?: unknown; erreur?: unknown }
      const detail = objet?.detail ?? objet?.message ?? objet?.erreur
      if (typeof detail === 'string' && detail.trim()) return detail.trim()
      if (Array.isArray(detail) && detail.length > 0) return String(detail[0])
    } catch {
      /* pas du JSON valide : on continue avec le texte brut */
    }
  }

  return brut.replace(/^Erreur\s*:\s*/i, '')
}
