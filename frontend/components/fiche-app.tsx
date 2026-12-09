"use client"

import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { FileText } from "lucide-react"
import { ApprovalRequestActions } from "@/components/approval-request-actions"
import { PalierBadge } from "@/components/palier-badge"
import { PieceDownload } from "@/components/piece-download"
import { VisionneusePiece, type ZoneASurligner } from "@/components/visionneuse-piece"
import { CoordLabel } from "@/components/decor/coord-label"
import { authedFetch } from "@/lib/authed-fetch"
import { palierDeChamp, type ChampExtrait, type FicheDetail, type HistoriqueFiche, type PieceJointe, type PiecesDeFiche } from "@/lib/fiche"
import { estApprobateur } from "@/lib/roles"
import { useSession } from "@/lib/use-session"
import { cn } from "@/lib/utils"

async function jsonFetch<T>(url: string): Promise<T> {
  const res = await authedFetch(url)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(String(body?.detail ?? `HTTP ${res.status}`))
  return body as T
}

function tailleLisible(octets: number | null): string {
  if (octets == null) return "Taille inconnue"
  if (octets < 1024) return `${octets} o`
  if (octets < 1024 * 1024) return `${(octets / 1024).toFixed(1)} Ko`
  return `${(octets / (1024 * 1024)).toFixed(1)} Mo`
}

const LIBELLES_CATEGORIE: Record<string, string> = {
  voile: "Voile",
  accessoire: "Accessoire",
}

const LIBELLES_SOURCE_CATEGORIE: Record<string, string> = {
  dossier: "proposée par le nom du dossier",
  document: "proposée par le document (gabarit)",
  humain: "décidée par un approbateur",
}

// Lot 7 — la catégorie se lit toujours (valeur + source) et l'approbateur
// peut la corriger ici même : la projection métier est reconstruite dans la
// bonne famille par le backend (ou refusée si des corrections humaines
// existent — rien ne disparaît en silence).
function CategorieFiche({ detail }: { detail: FicheDetail }) {
  const { session, role } = useSession()
  const [cible, setCible] = useState(detail.categorie ?? "voile")
  const [retour, setRetour] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)
  const peutReclasser =
    session.mode === "nominatif" && estApprobateur(role) && detail.id_fiche !== undefined

  async function reclasser() {
    if (!detail.id_fiche || cible === detail.categorie) return
    setOccupe(true)
    setRetour(null)
    try {
      const res = await authedFetch(`/api/accessoires/fiches/${detail.id_fiche}/categorie`, {
        method: "POST",
        body: JSON.stringify({ categorie: cible }),
      })
      const corps = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(String(corps?.detail ?? `HTTP ${res.status}`))
      window.location.reload()
    } catch (e) {
      setRetour(e instanceof Error ? e.message : "Reclassification refusée.")
      setOccupe(false)
    }
  }

  return (
    <div>
      <dt className="text-muted-foreground">Catégorie</dt>
      <dd className="mt-0.5 font-medium" data-testid="fiche-categorie">
        {LIBELLES_CATEGORIE[detail.categorie ?? ""] ?? detail.categorie ?? "—"}
        {detail.categorie_source && (
          <span className="ml-1 text-[11px] font-normal text-muted-foreground">
            ({LIBELLES_SOURCE_CATEGORIE[detail.categorie_source] ?? detail.categorie_source})
          </span>
        )}
      {peutReclasser && (
        <div className="mt-1 flex items-center gap-1">
          <select
            value={cible}
            onChange={(e) => setCible(e.target.value)}
            className="rounded border border-border bg-input px-1.5 py-0.5 text-[11px]"
            data-testid="select-categorie"
            aria-label="Nouvelle catégorie"
          >
            <option value="voile">Voile</option>
            <option value="accessoire">Accessoire</option>
          </select>
          <button
            type="button"
            disabled={occupe || cible === detail.categorie}
            onClick={() => void reclasser()}
            className="rounded border border-border px-2 py-0.5 text-[11px] font-semibold disabled:opacity-40"
            data-testid="bouton-reclasser"
          >
            Reclasser
          </button>
        </div>
      )}
      {retour && (
        <p role="alert" className="mt-1 text-[11px] text-destructive" data-testid="erreur-reclassification">
          {retour}
        </p>
      )}
      </dd>
    </div>
  )
}

export function FicheApp({ code }: { code: string }) {
  const [detail, setDetail] = useState<FicheDetail | null>(null)
  const [detailCode, setDetailCode] = useState<string | null>(null)
  const [champs, setChamps] = useState<ChampExtrait[]>([])
  const [champsCode, setChampsCode] = useState<string | null>(null)
  const [pieces, setPieces] = useState<PiecesDeFiche | null>(null)
  const [piecesCode, setPiecesCode] = useState<string | null>(null)
  const [journal, setJournal] = useState<HistoriqueFiche[]>([])
  const [pieceActive, setPieceActive] = useState<PieceJointe | null>(null)
  const [zone, setZone] = useState<ZoneASurligner | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const parametres = useSearchParams()

  // Jeton de génération (A09) : les quatre chargements ci-dessous dépendent de
  // la fiche affichée. Une réponse en retard — navigation rapide entre deux
  // fiches — ne doit JAMAIS poser le document, les champs ou l'historique d'une
  // fiche sur l'écran d'une autre. Chaque réponse est validée contre le jeton
  // courant, succès comme échec, et le démontage invalide tout ce qui est en vol.
  const generation = useRef(0)

  useEffect(() => {
    const jeton = ++generation.current
    setErreur(null)
    setPieceActive(null)
    jsonFetch<FicheDetail>(`/api/fiches/${encodeURIComponent(code)}`)
      .then((corps) => {
        if (generation.current !== jeton) return
        setDetail(corps)
        setDetailCode(code)
      })
      .catch((e) => {
        if (generation.current !== jeton) return
        setErreur(e.message)
      })
    jsonFetch<ChampExtrait[]>(`/api/fiches/${encodeURIComponent(code)}/champs`)
      .then((corps) => {
        if (generation.current !== jeton) return
        setChamps(corps)
        setChampsCode(code)
      })
      .catch((e) => {
        if (generation.current !== jeton) return
        setErreur(e.message)
      })
    jsonFetch<PiecesDeFiche>(`/api/fiches/${encodeURIComponent(code)}/pieces`)
      .then((corps) => {
        if (generation.current !== jeton) return
        setPieces(corps)
        setPiecesCode(code)
        setPieceActive(
          corps.pieces.find((piece) => piece.is_primary_pdf) ??
            corps.pieces.find((piece) => piece.kind === "pdf") ??
            corps.pieces[0] ??
            null,
        )
      })
      .catch((e) => {
        if (generation.current !== jeton) return
        setErreur(e.message)
      })
    jsonFetch<HistoriqueFiche[]>(`/api/fiches/${encodeURIComponent(code)}/historique`)
      .then((corps) => {
        if (generation.current !== jeton) return
        setJournal(corps)
      })
      .catch(() => {
        if (generation.current !== jeton) return
        setJournal([])
      })
    return () => {
      generation.current += 1
    }
  }, [code])

  // Le surlignage s'appuie sur les champs de la fiche AFFICHÉE : si les champs
  // chargés appartiennent à une autre fiche (réponse en vol), on ne surligne
  // rien plutôt que de surligner une zone sans rapport.
  const champsAffiches = champsCode === code ? champs : []
  const detailAffiche = detailCode === code ? detail : null
  const piecesAffichees = piecesCode === code ? pieces : null

  useEffect(() => {
    const champCible = parametres.get("champ")
    if (!champCible) return
    const rangCible = parametres.get("rang")
    const trouve = champsAffiches.find(
      (champ) => champ.champ === champCible && (rangCible == null || String(champ.rang ?? "") === rangCible),
    )
    if (trouve?.zone) {
      setZone({ page: trouve.zone.page, x0: trouve.zone.x0, y0: trouve.zone.y0, x1: trouve.zone.x1, y1: trouve.zone.y1 })
    }
  }, [parametres, champsAffiches])

  return (
    <div className="grid h-[calc(100vh-3.5rem)] min-h-0 grid-cols-[minmax(20rem,0.9fr)_minmax(0,1.1fr)]" data-testid="fiche-app">
      <section className="min-h-0 overflow-auto" tabIndex={0} aria-label="Détails de la fiche">
        <header className="border-b border-border p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CoordLabel>Détail de la fiche</CoordLabel>
              <h1 className="sx-title mt-2 font-mono text-2xl tracking-[0.04em]" data-testid="fiche-code">{code}</h1>
              <span className="sx-rule" aria-hidden="true" />
              {detailAffiche && <p className="mt-2 text-sm text-muted-foreground">{detailAffiche.titre || "Sans titre"}</p>}
            </div>
            {detailAffiche && <span className="rounded-sm border border-border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider">{detailAffiche.statut}</span>}
          </div>
          {erreur && <p role="alert" className="mt-2 text-xs text-destructive">{erreur}</p>}
          {detailAffiche && (
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <div><dt className="text-muted-foreground">Client</dt><dd className="mt-0.5 font-medium">{detailAffiche.client || "—"}</dd></div>
              <div><dt className="text-muted-foreground">Bateau</dt><dd className="mt-0.5 font-medium">{[detailAffiche.bateau, detailAffiche.bateau_taille].filter(Boolean).join(" · ") || "—"}</dd></div>
              <div><dt className="text-muted-foreground">Gabarit</dt><dd className="mt-0.5 font-medium">{detailAffiche.gabarit || "—"}</dd></div>
              <div><dt className="text-muted-foreground">Édition</dt><dd className="mt-0.5 font-medium">{detailAffiche.date_edition || "—"}</dd></div>
              <CategorieFiche detail={detailAffiche} />
            </dl>
          )}
        </header>

        <section className="border-b border-border p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Fichiers de la fiche</h2>
            <span className="text-[11px] text-muted-foreground">{piecesAffichees?.pieces.length ?? 0} fichier(s)</span>
          </div>
          {piecesAffichees?.pieces.length ? (
            <ul className="space-y-1" data-testid="pieces-jointes">
              {piecesAffichees.pieces.map((piece) => (
                <li key={piece.id}>
                  <div className={cn("flex items-center gap-2 rounded border px-2.5 py-1.5 transition-colors", pieceActive?.id === piece.id ? "border-primary/60 bg-primary/10" : "border-transparent hover:border-border hover:bg-accent/40")}>
                    <button type="button" onClick={() => setPieceActive(piece)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs" data-testid={`piece-${piece.id}`}>
                      <FileText className="size-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 truncate font-medium" title={piece.name}>{piece.name}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{tailleLisible(piece.size)}</span>
                      {piece.is_primary_pdf && <span className="rounded-sm border border-primary/45 px-1.5 py-0.5 text-[11px] text-foreground">PDF source</span>}
                    </button>
                    <PieceDownload piece={piece} codeFiche={code} className="rounded p-1 text-muted-foreground hover:text-foreground" />
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="text-xs text-muted-foreground">Aucun fichier catalogué pour cette fiche.</p>}
        </section>

        {detailAffiche && (detailAffiche.anomalies?.length ?? 0) > 0 && (
          <section className="border-b border-border p-4" data-testid="anomalies-fiche">
            <h2 className="mb-2 text-sm font-semibold">Points à vérifier avant validation</h2>
            <ul className="space-y-1.5">
              {detailAffiche.anomalies!.map((anomalie) => (
                <li
                  key={`${anomalie.code}-${anomalie.message}`}
                  className={cn(
                    "rounded border-l-2 bg-accent/40 px-2.5 py-1.5 text-xs",
                    anomalie.gravite === "haute" ? "border-l-destructive" : "border-l-primary/60",
                  )}
                >
                  <p className="font-medium">{anomalie.message}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                    {anomalie.code}
                    {anomalie.gravite ? ` · ${anomalie.gravite}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <ApprovalRequestActions code={code} />

        <section className="border-b border-border">
          <h2 className="px-4 pb-2 pt-4 text-sm font-semibold">Champs extraits</h2>
          <div className="divide-y divide-border/60">
            {champsAffiches.map((champ) => {
              const cle = `${champ.champ}#${champ.rang ?? 0}`
              return (
                <div key={cle} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 px-4 py-1.5 text-xs">
                  <span className="truncate font-mono text-muted-foreground">{champ.champ}{champ.rang != null ? ` [${champ.rang}]` : ""}</span>
                  <span className="truncate" data-testid={`valeur-${champ.champ}`}>
                    {champ.valeur_normalisee ?? <span className="text-muted-foreground">—</span>}
                    {champ.corrige && <span className="texte-corrige ml-1 text-[11px]">(corrigé par {champ.corrige_par})</span>}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="max-w-32 truncate font-mono text-[11px] text-muted-foreground" title={`brute : ${champ.valeur_brute ?? "—"}`}>{champ.valeur_brute ?? "—"}</span>
                    <PalierBadge palier={palierDeChamp(champ.confiance)} corrige={champ.corrige} />
                    {champ.zone && <button type="button" onClick={() => setZone({ page: champ.zone!.page, x0: champ.zone!.x0, y0: champ.zone!.y0, x1: champ.zone!.x1, y1: champ.zone!.y1 })} className="text-muted-foreground hover:text-foreground" aria-label={`Voir la zone de ${champ.champ}`}><FileText className="size-3.5" /></button>}
                  </span>
                </div>
              )
            })}
            {champsAffiches.length === 0 && <p className="px-4 pb-4 text-xs text-muted-foreground">Aucun champ extrait.</p>}
          </div>
        </section>

        <section className="p-4" data-testid="historique-fiche">
          <h2 className="mb-2 text-sm font-semibold">Historique des validations</h2>
          {journal.length ? (
            <ol className="space-y-2">
              {journal.map((ligne, i) => (
                <li key={`${ligne.created_at}-${i}`} className="border-l-2 border-primary/40 pl-3 text-xs">
                  <p className="font-medium">{ligne.action}{ligne.etat_apres ? ` · ${ligne.etat_apres}` : ""}</p>
                  <p className="text-[11px] text-muted-foreground">{new Date(ligne.created_at).toLocaleString("fr-FR")}{ligne.commentaire ? ` · ${ligne.commentaire}` : ""}</p>
                </li>
              ))}
            </ol>
          ) : <p className="text-xs text-muted-foreground">Aucune décision de validation enregistrée.</p>}
        </section>
      </section>

      <aside className="min-h-0 border-l border-border">
        <VisionneusePiece piece={pieceActive} zone={zone} />
      </aside>
    </div>
  )
}
