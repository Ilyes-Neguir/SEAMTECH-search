import { ShieldAlert } from "lucide-react"

export function AccesRefuse({
  titre = "Accès non autorisé",
  message,
}: {
  titre?: string
  message: string
}) {
  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center p-6" data-testid="acces-refuse">
      <section className="sx-panel sx-corners relative w-full max-w-lg border-destructive/40 p-6" role="alert">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 size-6 shrink-0 text-destructive" aria-hidden />
          <div>
            <h1 className="sx-title text-[1.5rem]">{titre}</h1>
            <span className="sx-rule" aria-hidden="true" />
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{message}</p>
          </div>
        </div>
      </section>
    </div>
  )
}
