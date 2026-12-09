/**
 * Plan de voile en traits fins : guindant vertical, chute courbe, bordure,
 * lattes et cotes. Fallback statique de la voile 3D et motif des états vides.
 * Décoratif (aria-hidden), currentColor.
 */
export function SailPlanLines({ className, cotes = true }: { className?: string; cotes?: boolean }) {
  return (
    <svg viewBox="0 0 240 280" fill="none" aria-hidden="true" className={className}>
      {/* Guindant (bord d'attaque) */}
      <path d="M42 24 L42 250" stroke="currentColor" strokeWidth="1.1" opacity="0.75" />
      {/* Chute (bord de fuite) */}
      <path d="M42 24 C 130 74, 184 158, 206 236" stroke="currentColor" strokeWidth="1.1" opacity="0.75" />
      {/* Bordure (bord de fuite inférieur) */}
      <path d="M42 250 C 104 246, 168 242, 206 236" stroke="currentColor" strokeWidth="1.1" opacity="0.55" />
      {/* Lattes */}
      <path d="M42 76 C 92 84, 124 96, 145 106" stroke="currentColor" strokeWidth="0.6" opacity="0.4" />
      <path d="M42 124 C 104 134, 146 150, 168 164" stroke="currentColor" strokeWidth="0.6" opacity="0.4" />
      <path d="M42 172 C 116 182, 166 200, 190 214" stroke="currentColor" strokeWidth="0.6" opacity="0.4" />
      {/* Point d'écoute + tête */}
      <circle cx="206" cy="236" r="2.4" fill="currentColor" opacity="0.85" />
      <circle cx="42" cy="24" r="2.4" fill="currentColor" opacity="0.85" />
      {cotes ? (
        <g opacity="0.35" stroke="currentColor" strokeWidth="0.6">
          <path d="M22 24 L22 250" />
          <path d="M18 24 L26 24" />
          <path d="M18 250 L26 250" />
          <path d="M42 266 L206 266" />
          <path d="M42 262 L42 270" />
          <path d="M206 262 L206 270" />
        </g>
      ) : null}
    </svg>
  )
}
