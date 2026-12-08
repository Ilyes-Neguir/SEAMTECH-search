import Link from 'next/link'
import { SailPlanLines } from '@/components/decor/sail-plan-lines'

export const metadata = {
  title: 'Page introuvable — SEAMTECH Search',
}

export default function NotFound() {
  return (
    <div className="relative mx-auto flex min-h-[70vh] max-w-3xl flex-col items-center justify-center px-6 py-16 text-center">
      <SailPlanLines className="h-48 w-40 text-primary" />
      <p className="mt-6 font-mono text-6xl font-medium tabular-nums tracking-[0.16em] text-foreground">404</p>
      <h1 className="sx-title mt-4">Page introuvable</h1>
      <span className="sx-rule mx-auto" aria-hidden="true" />
      <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
        Cette adresse ne correspond à aucune page de l’archive.
      </p>
      <Link
        href="/recherche"
        className="mt-8 inline-flex h-10 items-center justify-center rounded-sm bg-primary px-4 text-[0.8125rem] font-medium uppercase tracking-[0.06em] text-primary-foreground hover:bg-primary/90"
      >
        Retour à la recherche
      </Link>
    </div>
  )
}
