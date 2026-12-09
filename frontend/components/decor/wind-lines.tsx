/**
 * Lignes de vent : deux courbes fines qui glissent lentement.
 * Décor pur (aria-hidden). Utilisées dans les en-têtes, séparateurs, chargements.
 */
export function WindLines({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 120"
      fill="none"
      aria-hidden="true"
      className={`sx-wind pointer-events-none ${className ?? ''}`}
    >
      <path
        d="M-10 34 C 58 6, 104 62, 168 38 S 268 6, 330 30"
        stroke="currentColor"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d="M-10 78 C 66 54, 118 100, 188 76 S 276 46, 330 72"
        stroke="currentColor"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
        opacity="0.65"
      />
    </svg>
  )
}
