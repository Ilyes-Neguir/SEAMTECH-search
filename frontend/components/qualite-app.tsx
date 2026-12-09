"use client"

import { useEffect, useState } from "react"
import { PageHeader } from "@/components/decor/page-header"
import { erreurLisible } from "@/lib/erreur-lisible"

interface Tableau {
  taux_extraction_auto: {
    definition: string
    unite: string
    periode: string
    total_champs: number
    auto: number
    corriges: number
    taux_auto: number | null
    taux_auto_pct: number | null
  }
  taux_correction_par_champ: Array<{
    champ: string
    total: number
    corriges: number
    auto: number
    taux_correction: number
    taux_correction_pct: number
  }>
  temps_validation: {
    definition: string
    unite: string
    periode: string
    nb_fiches_validees: number
    mediane_s: number | null
    p95_s: number | null
    moyenne_s: number | null
    min_s: number | null
    max_s: number | null
    mediane_min: number | null
    p95_min: number | null
  }
  anomalies_frequentes: Array<{ code: string; gravite: string; nb: number; a_traiter: number }>
  volume_par_statut: {
    definition: string
    unite: string
    periode: string
    total: number
    en_attente_validation: number
    par_statut: Record<string, number>
  }
  usage_recherches: {
    definition: string
    unite: string
    periode: string
    total_30j: number
    sans_resultat_30j: number
    part_sans_resultat_30j: number
    part_sans_resultat_pct_30j: number
    par_jour: Array<{ jour: string; total: number; sans_resultat: number; part_sans_resultat_pct: number }>
    par_canal: Array<{ canal: string; total: number; sans_resultat: number; part_sans_resultat_pct: number }>
  }
  lots: {
    definition: string
    unite: string
    periode: string
    total_lots: number
    total_dossiers: number
    par_statut_lot: Record<string, number>
    par_statut_dossier: Record<string, number>
  }
  // Lot L.1 — doublons détectés AVANT validation (indicateur 8).
  doublons_detectes: {
    definition: string
    unite: string
    periode: string
    groupes_exacts: number
    liens_exacts: number
    liens_probables: number
    doublons_vus_avant_validation: number
  }
  // Lot L.2 — « qui a validé quoi » (indicateur 9).
  taux_par_utilisateur: {
    definition: string
    unite: string
    periode: string
    actions_total: number
    actions_attribuees: number
    actions_sans_utilisateur: number
    part_attribuee: number | null
    par_utilisateur: Array<{ identifiant: string; nom: string | null; role: string; actions: number }>
    comptes_actifs_sans_action: number
  }
}

export function QualiteApp() {
  const [data, setData] = useState<Tableau | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [chargement, setChargement] = useState(true)

  useEffect(() => {
    fetch("/api/qualite/tableau-de-bord")
      .then(async (r) => {
        if (!r.ok) throw new Error(await r.text())
        return r.json()
      })
      .then(setData)
      .catch((e) => setErreur(e instanceof Error ? e.message : String(e)))
      .finally(() => setChargement(false))
  }, [])

  if (chargement) return <div className="p-6 text-sm text-muted-foreground">Chargement tableau qualité…</div>
  if (erreur)
    return (
      <div className="p-6">
        <div className="sx-diag max-w-xl" role="alert">
          <svg
            viewBox="0 0 16 16"
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-destructive"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
          >
            <path d="M8 1.8 15 14H1L8 1.8Z" strokeLinejoin="round" />
            <path d="M8 6.2v3.4" strokeLinecap="round" />
            <circle cx="8" cy="11.7" r="0.6" fill="currentColor" stroke="none" />
          </svg>
          <div className="min-w-0">
            <p className="sx-diag__code">Flux interrompu</p>
            <p className="sx-diag__text mt-1">{erreurLisible(erreur)}</p>
          </div>
        </div>
      </div>
    )
  if (!data) return null

  return (
    <div className="space-y-6 p-6" data-testid="qualite-app">
      <PageHeader
        coord="Pilotage · indicateurs"
        titre="Tableau de bord qualité — données réelles"
        sousTitre="Sources : fiche_champ_extrait, fiche_validation, fiche_anomalie, recherche_log, lot_import/dossier. Aucune donnée inventée."
      />

      <section className="rounded border p-4">
        <h2 className="font-semibold">Taux extraction auto</h2>
        <p className="text-xs text-muted-foreground">{data.taux_extraction_auto.definition} — {data.taux_extraction_auto.unite} — {data.taux_extraction_auto.periode}</p>
        <p className="mt-2 text-2xl font-mono">{data.taux_extraction_auto.taux_auto_pct ?? "—"} %</p>
        <p className="text-xs">{data.taux_extraction_auto.auto} auto / {data.taux_extraction_auto.total_champs} total ({data.taux_extraction_auto.corriges} corrigés)</p>
      </section>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Taux correction par champ (classement → quel gabarit améliorer)</h2>
        <p className="text-xs text-muted-foreground">Définition: par champ nb corrigés/total — Unité: ratio — Période: tout historique</p>
        <table className="mt-2 w-full text-xs">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th>Champ</th>
              <th>Total</th>
              <th>Corrigés</th>
              <th>Taux</th>
            </tr>
          </thead>
          <tbody>
            {data.taux_correction_par_champ.slice(0, 15).map((r) => (
              <tr key={r.champ} className="border-t">
                <td className="py-1 font-mono">{r.champ}</td>
                <td>{r.total}</td>
                <td>{r.corriges}</td>
                <td>{r.taux_correction_pct} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Temps validation par fiche médiane+p95</h2>
        <p className="text-xs text-muted-foreground">{data.temps_validation.definition} — {data.temps_validation.unite} — {data.temps_validation.periode}</p>
        <p className="mt-2">
          n={data.temps_validation.nb_fiches_validees} — médiane: {data.temps_validation.mediane_s?.toFixed(1) ?? "—"} s ({data.temps_validation.mediane_min ?? "—"} min) —
          p95: {data.temps_validation.p95_s?.toFixed(1) ?? "—"} s ({data.temps_validation.p95_min ?? "—"} min)
        </p>
      </section>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Anomalies plus fréquentes par type</h2>
        <p className="text-xs text-muted-foreground">Définition: COUNT par code — Unité: compte — Période: tout historique</p>
        <ul className="mt-2 text-xs">
          {data.anomalies_frequentes.slice(0, 15).map((a) => (
            <li key={`${a.code}-${a.gravite}`}>
              {a.code} ({a.gravite}): {a.nb} dont {a.a_traiter} à traiter
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Volume fiches par statut / en attente validation</h2>
        <p className="text-xs text-muted-foreground">{data.volume_par_statut.definition} — {data.volume_par_statut.unite} — {data.volume_par_statut.periode}</p>
        <p className="mt-2">Total: {data.volume_par_statut.total} — En attente: {data.volume_par_statut.en_attente_validation}</p>
        <p className="text-xs font-mono">{JSON.stringify(data.volume_par_statut.par_statut)}</p>
      </section>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Usage recherches / jour + part sans résultat (split canal)</h2>
        <p className="text-xs text-muted-foreground">{data.usage_recherches.definition} — {data.usage_recherches.unite} — {data.usage_recherches.periode}</p>
        <p className="mt-2">30j total: {data.usage_recherches.total_30j} — sans résultat: {data.usage_recherches.sans_resultat_30j} ({data.usage_recherches.part_sans_resultat_pct_30j}%)</p>
        <div className="mt-2">
          <p className="text-xs font-semibold">Par canal (filtres-&gt;&apos;canal&apos;) — combien utilisateur vs assistant</p>
          <ul className="text-xs">
            {data.usage_recherches.par_canal.map((c) => (
              <li key={c.canal}>
                {c.canal}: {c.total} total, {c.sans_resultat} sans résultat ({c.part_sans_resultat_pct}%)
              </li>
            ))}
          </ul>
        </div>
        <details className="mt-2">
          <summary className="cursor-pointer text-xs">Détail par jour (30j)</summary>
          <ul className="text-xs">
            {data.usage_recherches.par_jour.slice(0, 30).map((j) => (
              <li key={j.jour}>
                {j.jour}: {j.total} ({j.sans_resultat} sans résultat, {j.part_sans_resultat_pct}%)
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Lots / imports</h2>
        <p className="text-xs text-muted-foreground">{data.lots.definition} — {data.lots.unite} — {data.lots.periode}</p>
        <p className="mt-2">Lots: {data.lots.total_lots} — Dossiers: {data.lots.total_dossiers}</p>
        <p className="text-xs">Par statut lot: {JSON.stringify(data.lots.par_statut_lot)}</p>
        <p className="text-xs">Par statut dossier: {JSON.stringify(data.lots.par_statut_dossier)}</p>
      </section>

      <section className="rounded border p-4" data-testid="indicateur-doublons">
        <h2 className="font-semibold">Doublons détectés (avant validation)</h2>
        <p className="text-xs text-muted-foreground">
          {data.doublons_detectes.definition} — {data.doublons_detectes.unite} — {data.doublons_detectes.periode}
        </p>
        <p className="mt-2">
          Groupes exacts (même empreinte SHA-256) : {data.doublons_detectes.groupes_exacts} — liens exacts :{" "}
          {data.doublons_detectes.liens_exacts} — liens probables : {data.doublons_detectes.liens_probables}
        </p>
        <p className="mt-1 font-semibold">
          Fiches non validées déjà vues en doublon : {data.doublons_detectes.doublons_vus_avant_validation}
        </p>
        <p className="text-xs text-muted-foreground">
          Détection PROPOSITIVE : aucun effacement, aucune fusion automatique — la décision reste humaine.
        </p>
      </section>

      <section className="rounded border p-4" data-testid="indicateur-par-utilisateur">
        <h2 className="font-semibold">Qui a validé quoi (comptes nominatifs)</h2>
        <p className="text-xs text-muted-foreground">
          {data.taux_par_utilisateur.definition} — {data.taux_par_utilisateur.unite} —{" "}
          {data.taux_par_utilisateur.periode}
        </p>
        <p className="mt-2">
          Actions attribuées : {data.taux_par_utilisateur.actions_attribuees} / {data.taux_par_utilisateur.actions_total}
          {typeof data.taux_par_utilisateur.part_attribuee === "number"
            ? ` (${(data.taux_par_utilisateur.part_attribuee * 100).toFixed(1)} %)`
            : ""}
        </p>
        <p className="mt-1">
          Actions SANS utilisateur (héritage d'avant L.2, jamais réattribuées) :{" "}
          {data.taux_par_utilisateur.actions_sans_utilisateur}
        </p>
        <ul className="mt-2 text-xs">
          {data.taux_par_utilisateur.par_utilisateur.length === 0 ? (
            <li className="text-muted-foreground">Aucune action attribuée pour l'instant.</li>
          ) : (
            data.taux_par_utilisateur.par_utilisateur.map((entree) => (
              <li key={entree.identifiant}>
                {entree.identifiant} ({entree.role}) : {entree.actions} action(s)
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  )
}
