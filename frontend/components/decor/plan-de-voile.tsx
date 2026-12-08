/**
 * Plan de voile coté — la pièce maîtresse de la planche d'accueil.
 *
 * Dessin d'atelier, pas une illustration : guindant, chute avec rocambeau,
 * bordure, lattes forcées, laizes cousues, courbe de creux, cotes et points
 * de couture. Tout est en `currentColor` : la planche suit le quart (nuit
 * d'encre, jour de papier).
 *
 * Purement décoratif : aria-hidden, aucun nœud interactif, aucun bitmap.
 */

const GUI = 62 // x du guindant
const TETE = 46 // y de la tête
const ECOUTE_Y = 372 // y de la bordure
const ECOUTE_X = 258 // x du point d'écoute
const ROACH = 306 // x max du rocambeau (ventre de chute)

/** Lattes forcées : quatre lattes régulièrement réparties le long du guindant. */
const LATTES = [0.22, 0.43, 0.62, 0.79]

/** x de la chute pour une hauteur donnée (0 = tête, 1 = bordure). */
function chute(u: number) {
  // Bézier approchée : le rocambeau s'ouvre au tiers haut, revient à l'écoute.
  const t = u
  const x = GUI + (ECOUTE_X - GUI) * t + (ROACH - ECOUTE_X) * Math.sin(Math.PI * t) * 1.02
  return x
}

function yDe(u: number) {
  return TETE + (ECOUTE_Y - TETE) * u
}

export function PlanDeVoile({
  className,
  cotes = true,
}: {
  className?: string
  cotes?: boolean
}) {
  return (
    <svg
      viewBox="0 0 360 430"
      fill="none"
      aria-hidden="true"
      className={className}
      preserveAspectRatio="xMidYMid meet"
    >
      {/* Repères de cotation : la règle graduée du dessinateur. */}
      <g stroke="currentColor" strokeWidth="0.6" opacity="0.42">
        {Array.from({ length: 22 }, (_, i) => (
          <line key={`v${i}`} x1="30" y1={TETE + i * 16} x2={i % 5 === 0 ? 22 : 26} y2={TETE + i * 16} />
        ))}
        {Array.from({ length: 18 }, (_, i) => (
          <line key={`h${i}`} x1={GUI + i * 16} y1={ECOUTE_Y + 12} x2={GUI + i * 16} y2={i % 5 === 0 ? ECOUTE_Y + 22 : ECOUTE_Y + 18} />
        ))}
      </g>

      {/* La voile : surface très légèrement teintée, filet net. */}
      <path
        d={`M${GUI} ${TETE} L${GUI} ${ECOUTE_Y} L${ECOUTE_X} ${ECOUTE_Y} C${ROACH} 300 ${ROACH - 34} 150 ${GUI} ${TETE} Z`}
        fill="currentColor"
        opacity="0.06"
      />
      <path
        d={`M${GUI} ${TETE} L${GUI} ${ECOUTE_Y} L${ECOUTE_X} ${ECOUTE_Y} C${ROACH} 300 ${ROACH - 34} 150 ${GUI} ${TETE} Z`}
        stroke="currentColor"
        strokeWidth="1.4"
        opacity="0.95"
      />

      {/* Laizes cousues : coutures horizontales qui suivent la corde. */}
      <g stroke="currentColor" strokeWidth="0.7" opacity="0.32">
        {Array.from({ length: 9 }, (_, i) => {
          const u = (i + 1) / 10
          const y = yDe(u)
          const x2 = chute(u) - 6
          return <path key={`lz${i}`} d={`M${GUI + 2} ${y} Q ${(GUI + x2) / 2} ${y + 4} ${x2} ${y - 1}`} />
        })}
      </g>

      {/* Lattes forcées : plus franches, elles portent la forme de la chute. */}
      <g stroke="currentColor" strokeWidth="1.1" opacity="0.85">
        {LATTES.map((u, i) => {
          const y = yDe(u)
          const x2 = chute(u) - 3
          return (
            <path
              key={`lt${i}`}
              d={`M${GUI} ${y} Q ${(GUI + x2) / 2} ${y + (i % 2 === 0 ? 7 : 4)} ${x2} ${y - 2}`}
            />
          )
        })}
      </g>

      {/* Courbe de creux (draft) au milieu de la hauteur, avec la cote max. */}
      <g>
        <path
          d="M76 236 Q 168 196 236 214"
          stroke="var(--primary)"
          strokeWidth="1.1"
          strokeDasharray="5 4"
          opacity="0.85"
        />
        <line x1="168" y1="196" x2="168" y2="236" stroke="var(--primary)" strokeWidth="0.7" opacity="0.5" />
        <circle cx="168" cy="196" r="1.8" fill="var(--primary)" />
      </g>

      {/* Points de couture : tête, point d'amure, point d'écoute. */}
      <g fill="var(--primary)">
        <circle cx={GUI} cy={TETE} r="2.6" />
        <circle cx={GUI} cy={ECOUTE_Y} r="2.6" />
        <circle cx={ECOUTE_X} cy={ECOUTE_Y} r="2.6" />
      </g>
      <g stroke="var(--primary)" strokeWidth="0.8" opacity="0.55">
        <circle cx={GUI} cy={TETE} r="7" />
        <circle cx={GUI} cy={ECOUTE_Y} r="7" />
        <circle cx={ECOUTE_X} cy={ECOUTE_Y} r="7" />
      </g>

      {cotes ? (
        <g fill="currentColor" fontFamily="var(--font-mono)" fontSize="7.5" letterSpacing="1.1" opacity="0.72">
          <text x={GUI - 10} y={TETE + 4} textAnchor="end">TÊTE</text>
          <text x={GUI - 10} y={ECOUTE_Y - 2} textAnchor="end">AMURE</text>
          <text x={ECOUTE_X + 4} y={ECOUTE_Y + 14}>ÉCOUTE</text>
          <text transform={`rotate(-90 ${GUI - 46} ${(TETE + ECOUTE_Y) / 2})`} x={GUI - 46} y={(TETE + ECOUTE_Y) / 2} textAnchor="middle">
            GUINDANT
          </text>
          <text x={(GUI + ECOUTE_X) / 2} y={ECOUTE_Y + 34} textAnchor="middle">BORDURE</text>
          <text transform={`rotate(-72 ${ROACH + 14} 300)`} x={ROACH + 14} y={300} textAnchor="middle">CHUTE</text>
          <text x={178} y={188} fontSize="6.5">CREUX</text>
        </g>
      ) : null}

      {/* Filet de vent : l'angle d'attaque, coté en degrés. */}
      <g stroke="currentColor" strokeWidth="0.9" opacity="0.4">
        <path d={`M${GUI} 92 A 26 26 0 0 1 ${GUI + 24} 66`} />
        <line x1={GUI} y1="92" x2={GUI + 20} y2="56" strokeDasharray="3 4" />
      </g>
      <text
        x={GUI + 30}
        y="66"
        fill="currentColor"
        fontFamily="var(--font-mono)"
        fontSize="7"
        letterSpacing="0.8"
        opacity="0.6"
      >
        45°
      </text>
    </svg>
  )
}
