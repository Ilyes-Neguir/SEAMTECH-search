/**
 * Courbe de creux (draft/camber) : motif de chargement et séparateur.
 * Décoratif (aria-hidden).
 */
export function DraftCurve({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 24" fill="none" aria-hidden="true" className={className}>
      <path d="M2 20 C 52 -2, 168 -2, 218 20" stroke="currentColor" strokeWidth="1" opacity="0.55" />
      <path d="M2 23 H 218" stroke="currentColor" strokeWidth="0.6" opacity="0.25" />
    </svg>
  )
}

export function DraftSpinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 12" fill="none" aria-hidden="true" className={className}>
      <path
        d="M1 10 C 6 1, 18 1, 23 10"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeDasharray="26"
        className="motion-safe:animate-[sx-wind_1.2s_linear_infinite]"
      />
    </svg>
  )
}
