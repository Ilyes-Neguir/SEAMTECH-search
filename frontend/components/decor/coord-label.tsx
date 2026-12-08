/**
 * Étiquette de cotation (GUINDANT, CHUTE, POINT D'ÉCOUTE…).
 * Décorative par construction : aria-hidden, jamais lue par un lecteur d'écran.
 */
export function CoordLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span aria-hidden="true" className={className ? `sx-coord ${className}` : 'sx-coord'}>
      {children}
    </span>
  )
}
