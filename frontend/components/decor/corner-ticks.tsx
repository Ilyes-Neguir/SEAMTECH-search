/**
 * Marques de coupe aux quatre coins d'un panneau — le geste signature de la
 * refonte. Version composant, pour les surfaces qui ne veulent pas de pseudo-
 * élément (position relative sur le parent requise).
 */
export function CornerTicks({ className, ambre = false }: { className?: string; ambre?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 ${ambre ? 'sx-corners sx-corners--amber' : 'sx-corners'} ${className ?? ''}`}
    />
  )
}
