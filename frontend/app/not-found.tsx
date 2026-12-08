import Link from 'next/link'
import { SailPlanLines } from '@/components/decor/sail-plan-lines'
import { WindLines } from '@/components/decor/wind-lines'
import { CoordLabel } from '@/components/decor/coord-label'

export const metadata = {
  title: 'Page introuvable — SEAMTECH Search',
}

export default function NotFound() {
  return (
    <div className="relative mx-auto flex min-h-[70vh] max-w-3xl flex-col items-center justify-center overflow-hidden px-6 py-16 text-center">
      <WindLines className="pointer-events-none absolute left-1/2 top-6 h-40 w-[42rem] -translate-x-1/2 text-primary opacity-25" />

      <div className="sx-panel sx-corners sx-rise relative w-full max-w-xl px-6 py-10">
        <div className="flex items-center justify-between">
          <CoordLabel>Planche hors catalogue</CoordLabel>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Réf. 404</span>
        </div>

        <SailPlanLines className="mx-auto mt-6 h-40 w-32 text-primary" />
        <p className="mt-6 font-mono text-6xl font-medium tabular-nums tracking-[0.16em] text-foreground">404</p>
        <h1 className="sx-title mt-4">Page introuvable</h1>
        <span className="sx-rule mx-auto" aria-hidden="true" />
        <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
          Cette adresse ne correspond à aucune page de l’archive.
        </p>
        <Link
          href="/recherche"
          className="mt-8 inline-flex h-10 items-center justify-center rounded-sm bg-primary px-4 text-[0.8125rem] font-medium uppercase tracking-[0.06em] text-primary-foreground hover:bg-primary/90"
        >
          Retour à la recherche
        </Link>

        <div className="mt-8 flex items-center justify-between border-t border-border pt-3">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Guindant</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Chute</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary">SX</span>
        </div>
      </div>
    </div>
  )
}
