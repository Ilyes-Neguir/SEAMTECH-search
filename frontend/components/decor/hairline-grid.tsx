/**
 * Grille de dessin d'atelier, en fond de section. Le dégradé de masque la fait
 * s'effacer : le texte reste toujours sur du calme.
 */
export function HairlineGrid({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 ${className ?? ''}`}
      style={{
        backgroundImage:
          'linear-gradient(to right, var(--sx-grid-line) 1px, transparent 1px), linear-gradient(to bottom, var(--sx-grid-line) 1px, transparent 1px)',
        backgroundSize: '48px 48px',
        maskImage: 'linear-gradient(to bottom, #000, transparent 85%)',
        WebkitMaskImage: 'linear-gradient(to bottom, #000, transparent 85%)',
      }}
    />
  )
}
