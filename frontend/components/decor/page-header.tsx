import type { ReactNode } from 'react'
import { CoordLabel } from '@/components/decor/coord-label'
import { WindLines } from '@/components/decor/wind-lines'

/**
 * En-tête de page : cotation, lettrage de numéro de voile, filet d'ambre,
 * sous-titre existant, lignes de vent à droite. Purement présentationnel :
 * le texte affiché vient toujours de la page.
 */
export function PageHeader({
  coord,
  titre,
  sousTitre,
  actions,
  children,
  className,
}: {
  coord?: string
  titre: ReactNode
  sousTitre?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <header className={`relative mb-6 ${className ?? ''}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {coord ? <CoordLabel>{coord}</CoordLabel> : null}
          <h1 className="sx-title mt-2">{titre}</h1>
          <span className="sx-rule" aria-hidden="true" />
          {sousTitre ? (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">{sousTitre}</p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
      <WindLines className="absolute right-0 top-0 hidden h-24 w-64 text-primary opacity-20 lg:block" />
    </header>
  )
}
