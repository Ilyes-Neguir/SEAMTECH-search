import { ShieldAlert } from "lucide-react"
import { VoileDecor } from "@/components/voile-decor"
import { WindLines } from "@/components/decor/wind-lines"

export function AccesRefuse({
  titre = "Accès non autorisé",
  message,
}: {
  titre?: string
  message: string
}) {
  return (
    <div
      className="relative flex min-h-[calc(100dvh-6.25rem)] items-center justify-center overflow-hidden p-6"
      data-testid="acces-refuse"
    >
      {/* La voile d'atelier, en fond de planche : elle respire, elle ne parle pas. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <WindLines className="absolute left-1/2 top-10 h-56 w-[46rem] -translate-x-1/2 text-primary opacity-25" />
        <VoileDecor className="absolute -right-16 bottom-0 hidden h-[26rem] w-[22rem] opacity-30 lg:block" />
        <span className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />
      </div>

      <section
        className="sx-panel sx-corners sx-rise relative w-full max-w-lg border-destructive/40 p-6 backdrop-blur-[2px]"
        role="alert"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 size-6 shrink-0 text-destructive" aria-hidden />
          <div>
            <h1 className="sx-title text-[1.5rem]">{titre}</h1>
            <span className="sx-rule" aria-hidden="true" />
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{message}</p>

            {/* Sortie de l'impasse : on ne laisse personne sur un écran mur. */}
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4">
              <a
                href="/recherche"
                className="font-mono text-[10px] uppercase tracking-[0.14em] text-foreground underline-offset-4 hover:underline"
              >
                Retour à la recherche
              </a>
              <a
                href="/login"
                className="font-mono text-[10px] uppercase tracking-[0.14em] text-primary underline-offset-4 hover:underline"
              >
                Changer de compte
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
