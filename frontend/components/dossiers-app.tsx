"use client"

// Écran DOSSIERS (lot D) : tableau des fiches (type de gabarit, client,
// bateau, statut) + facettes (compteurs par statut).

import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { authedFetch } from "@/lib/authed-fetch"
import { PageHeader } from "@/components/decor/page-header"
import type { FicheListe } from "@/lib/fiche"
import { erreurLisible } from "@/lib/erreur-lisible"
import { cn } from "@/lib/utils"

interface ReponseListe {
  total: number
  page: number
  facettes: Record<string, number>
  fiches: FicheListe[]
}

const STATUT_STYLE: Record<string, string> = {
  a_valider: "badge-attention",
  valide: "badge-succes",
  rejete: "badge-attention",
}

async function jsonFetch<T>(url: string): Promise<T> {
  const res = await authedFetch(url)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(String(body?.detail ?? `HTTP ${res.status}`))
  return body as T
}

export function DossiersApp() {
  const [reponse, setReponse] = useState<ReponseListe | null>(null)
  const [statut, setStatut] = useState<string | "">("")
  const [erreur, setErreur] = useState<string | null>(null)

  const charger = useCallback(async (statutFiltre: string) => {
    try {
      const params = statutFiltre ? `?statut=${encodeURIComponent(statutFiltre)}` : ""
      setReponse(await jsonFetch<ReponseListe>(`/api/fiches${params}`))
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Liste indisponible.")
    }
  }, [])

  useEffect(() => {
    charger(statut)
  }, [charger, statut])

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6" data-testid="dossiers-app">
      <PageHeader coord="Répertoire · dossiers" titre="Dossiers" />
      {erreur && (
        <div className="sx-diag max-w-xl" role="alert">
          <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-destructive" aria-hidden="true" />
          <div className="min-w-0">
            <p className="sx-diag__code">Flux interrompu</p>
            <p className="sx-diag__text mt-1">{erreurLisible(erreur)}</p>
          </div>
        </div>
      )}
      {reponse && (
        <>
          <div className="flex flex-wrap gap-2 text-xs" data-testid="facettes">
            <button
              type="button"
              onClick={() => setStatut("")}
              className={cn("rounded border px-2 py-1", statut === "" ? "border-primary text-primary" : "border-border text-muted-foreground")}
            >
              toutes ({Object.values(reponse.facettes).reduce((a, b) => a + b, 0)})
            </button>
            {Object.entries(reponse.facettes).map(([s, n]) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatut(s)}
                className={cn("rounded border px-2 py-1", statut === s ? "border-primary text-primary" : "border-border text-muted-foreground")}
              >
                {s} ({n})
              </button>
            ))}
          </div>
          <table className="w-full text-left text-xs" data-testid="tableau-fiches">
            <thead className="text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Titre</th>
                <th className="py-2 pr-3">Gabarit</th>
                <th className="py-2 pr-3">Client</th>
                <th className="py-2 pr-3">Bateau</th>
                <th className="py-2 pr-3">Statut</th>
                <th className="py-2">Fichiers</th>
              </tr>
            </thead>
            <tbody>
              {reponse.fiches.map((fiche) => (
                <tr key={fiche.code} className="border-b border-border/50 hover:bg-accent/20">
                  <td className="py-2 pr-3 font-mono font-semibold">
                    <Link href={`/fiches/${encodeURIComponent(fiche.code)}`} className="underline-offset-2 hover:underline" data-testid="lien-fiche">
                      {fiche.code}
                    </Link>
                  </td>
                  <td className="max-w-48 truncate py-2 pr-3">{fiche.titre}</td>
                  <td className="py-2 pr-3 font-mono text-muted-foreground">{fiche.gabarit}</td>
                  <td className="py-2 pr-3">{fiche.client}</td>
                  <td className="py-2 pr-3">
                    {fiche.bateau}
                    {fiche.bateau_taille ? ` (${fiche.bateau_taille})` : ""}
                  </td>
                  <td className="py-2 pr-3">
                    <span className={cn("rounded border px-1.5 py-0.5 font-mono text-[11px]", STATUT_STYLE[fiche.statut] ?? "border-border")}>
                      {fiche.statut}
                    </span>
                  </td>
                  <td className="py-2 text-muted-foreground">
                    <Link href={`/fiches/${encodeURIComponent(fiche.code)}`} className="hover:text-primary" aria-label={`Ouvrir ${fiche.nb_fichiers ?? 0} fichier(s) de ${fiche.code}`}>
                      {fiche.nb_fichiers ?? 0} fichier(s)
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}
