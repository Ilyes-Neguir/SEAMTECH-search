'use client'

// Coque de l'application : bandeau haut à deux étages (identité, puis les
// routes), tiroir accessible sur mobile. Les entrées, libellés, ordre,
// visibilités par rôle et cibles de test sont INCHANGÉS — seule la peau change.

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import {
  BarChart3,
  ClipboardCheck,
  ClipboardList,
  FilePlus2,
  FolderOpen,
  FolderSearch,
  Gauge,
  LogOut,
  Menu,
  Sailboat,
  Search,
  Shapes,
  Users,
  X,
} from 'lucide-react'
import { BasculeTheme } from '@/components/bascule-theme'
import { NotificationsBell } from '@/components/notifications-bell'
import { RoseDesVents } from '@/components/rose-des-vents'
import { SignOutAllButton, SignOutButton } from '@/components/sign-out-button'
import { estAdmin, estApprobateur, peutDeposer, roleLibelle } from '@/lib/roles'
import { useSession } from '@/lib/use-session'
import { cn } from '@/lib/utils'

type Groupe = 'explorer' | 'atelier' | 'pilotage'

const GROUPES: { code: Groupe; libelle: string }[] = [
  { code: 'explorer', libelle: 'Explorer' },
  { code: 'atelier', libelle: 'Atelier' },
  { code: 'pilotage', libelle: 'Pilotage' },
]

const CERCLES = ['a[href]', 'button:not([disabled])', 'input:not([disabled])', 'select:not([disabled])']

/** Libellé de section pour la barre haute (dérivé du chemin, pas une route). */
export function sectionLibelle(chemin: string): string {
  const entrees: [string, string][] = [
    ['/recherche', 'Recherche'],
    ['/dossiers', 'Dossiers'],
    ['/fichiers', 'Fichiers'],
    ['/nouveau', 'Nouveau dossier'],
    ['/validation', 'Validation'],
    ['/extractions', 'Extractions'],
    ['/confiance', 'Confiance'],
    ['/comparaisons', 'Comparaison'],
    ['/comparaison', 'Comparaison'],
    ['/approvals', 'Demandes'],
    ['/qualite', 'Qualité'],
    ['/gabarits', 'Gabarits'],
    ['/comptes', 'Comptes'],
    ['/notifications', 'Notifications'],
    ['/dossier/', 'Dossier'],
    ['/fiches/', 'Fiche'],
  ]
  return entrees.find(([prefixe]) => chemin === prefixe || chemin.startsWith(prefixe))?.[1] ?? 'Atelier'
}

function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/recherche" className="group flex shrink-0 items-center gap-2.5">
      <span className="relative grid size-8 [perspective:120px] place-items-center">
        <RoseDesVents className="size-8 text-primary transition-transform duration-700 [transform-style:preserve-3d] group-hover:rotate-45 group-hover:[transform:rotateX(24deg)_rotate(45deg)]" />
        {/* Le petit triangle de voile, en ambre. */}
        <svg viewBox="0 0 12 12" className="absolute -right-0.5 bottom-0 size-3 text-primary" aria-hidden="true">
          <path d="M1 11 L1 2 L10 11 Z" fill="currentColor" />
        </svg>
      </span>
      <span className="leading-none">
        <span className="titre-voile block text-[15px]">Seamtech</span>
        <span className="mt-1 block font-mono text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
          {compact ? 'search' : 'voilerie · archives'}
        </span>
      </span>
    </Link>
  )
}

export function Nav() {
  const chemin = usePathname()
  const { session, role } = useSession()
  const nominatif = session.mode === 'nominatif'
  const [ouvert, setOuvert] = useState(false)
  const panneau = useRef<HTMLDivElement>(null)
  const declencheur = useRef<HTMLButtonElement>(null)

  // Forme des entrées volontairement littérale (href, libelle, icone, groupe,
  // visible), une entrée par lien, sans alias ni table générée.
  // Deux gardes Python lisent ce fichier par expression régulière
  // (tests/test_lot6_coherence_ui.py) pour vérifier que chaque entrée pointe
  // vers une page existante et que la matrice de visibilité par rôle n'a pas
  // bougé. Reformater ces objets casse les gardes : ne pas changer la forme.
  const tousLesLiens: { href: string; libelle: string; icone: typeof Search; groupe: Groupe; visible: boolean }[] = [
    { href: "/recherche", libelle: 'Recherche', icone: Search, groupe: 'explorer', visible: true },
    { href: "/dossiers", libelle: 'Dossiers', icone: FolderOpen, groupe: 'explorer', visible: true },
    { href: "/fichiers", libelle: 'Fichiers', icone: FolderSearch, groupe: 'explorer', visible: true },
    { href: "/nouveau", libelle: 'Nouveau dossier', icone: FilePlus2, groupe: 'atelier', visible: peutDeposer(role) },
    {
      href: "/validation",
      libelle: 'Validation',
      icone: ClipboardCheck,
      groupe: 'atelier',
      visible: nominatif && estApprobateur(role),
    },
    {
      href: "/extractions",
      libelle: 'Extractions',
      icone: Sailboat,
      groupe: 'atelier',
      visible: nominatif && estApprobateur(role),
    },
    { href: "/confiance", libelle: 'Confiance', icone: Gauge, groupe: 'atelier', visible: nominatif },
    { href: "/approvals", libelle: 'Demandes', icone: ClipboardList, groupe: 'pilotage', visible: nominatif },
    { href: "/qualite", libelle: 'Qualité', icone: BarChart3, groupe: 'pilotage', visible: true },
    { href: "/gabarits", libelle: 'Gabarits', icone: Shapes, groupe: 'pilotage', visible: estAdmin(role) },
    { href: "/comptes", libelle: 'Comptes', icone: Users, groupe: 'pilotage', visible: estAdmin(role) },
  ]
  const liens = tousLesLiens.filter((lien) => lien.visible)
  const groupesVisibles = GROUPES.filter((g) => liens.some((l) => l.groupe === g.code))

  // Tiroir mobile : Échap ferme, le focus est piégé puis rendu au déclencheur.
  useEffect(() => {
    if (!ouvert) return
    const racine = panneau.current
    const premier = racine?.querySelector<HTMLElement>(CERCLES.join(','))
    premier?.focus()
    const surTouche = (evenement: KeyboardEvent) => {
      if (evenement.key === 'Escape') {
        evenement.preventDefault()
        setOuvert(false)
        return
      }
      if (evenement.key !== 'Tab' || !racine) return
      const noeuds = Array.from(racine.querySelectorAll<HTMLElement>(CERCLES.join(','))).filter(
        (noeud) => noeud.offsetParent !== null,
      )
      if (noeuds.length === 0) return
      const debut = noeuds[0]
      const fin = noeuds[noeuds.length - 1]
      if (evenement.shiftKey && document.activeElement === debut) {
        evenement.preventDefault()
        fin.focus()
      } else if (!evenement.shiftKey && document.activeElement === fin) {
        evenement.preventDefault()
        debut.focus()
      }
    }
    document.addEventListener('keydown', surTouche)
    return () => {
      document.removeEventListener('keydown', surTouche)
      declencheur.current?.focus()
    }
  }, [ouvert])

  useEffect(() => {
    setOuvert(false)
  }, [chemin])

  // La page de connexion n'a pas de bandeau : seulement le quart, en haut à droite.
  if (chemin === '/login') {
    return (
      <nav data-testid="nav" className="fixed right-3 top-3 z-40 flex items-center gap-2">
        <BasculeTheme />
      </nav>
    )
  }

  const identite = session.authenticated && session.identifiant ? (
    <div
      className="hidden items-center gap-2 rounded-sm border border-border px-2 py-1.5 text-[11px] text-muted-foreground lg:flex"
      data-testid="session-identite"
      title={`${session.identifiant} · ${roleLibelle(role)}`}
    >
      <span className="size-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
      <span className="max-w-[9rem] truncate font-mono font-medium text-foreground">{session.identifiant}</span>
      <span className="ml-auto shrink-0">{session.mode === 'secours' ? 'Secours admin' : roleLibelle(role)}</span>
    </div>
  ) : null

  return (
    <nav
      data-testid="nav"
      aria-label="Navigation principale"
      className="fixed inset-x-0 top-0 z-40 border-b border-border bg-card/95 backdrop-blur-sm"
    >
      {/* Couture d'ambre : le fil qui court sur la coque. */}
      <span className="sx-nav-seam" aria-hidden="true" />

      {/* Étage 1 — identité, quart, cloche, compte. */}
      <div className="flex h-14 items-center gap-3 px-4 sm:px-5">
        <Wordmark />

        <span className="ml-5 hidden min-w-0 items-baseline gap-2 border-l border-border pl-5 md:flex">
          <span className="sx-coord shrink-0 text-[11px]">Seamtech · Atelier</span>
          <span className="truncate font-display text-[0.9375rem] uppercase tracking-[0.08em] text-foreground">
            / {sectionLibelle(chemin)}
          </span>
        </span>

        <div className="ml-auto flex items-center gap-2">
          <NotificationsBell />
          <span className="hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
          <BasculeTheme />
          {identite}
          <span
            className="grid size-8 place-items-center rounded-full border border-border font-mono text-[11px] text-foreground"
            aria-hidden="true"
          >
            {(session.identifiant ?? '?').slice(0, 2).toUpperCase()}
          </span>
          {/* La déconnexion reste visible à toute largeur ; masquée quand le tiroir la porte déjà. */}
          {session.authenticated ? (
            <span className={ouvert ? 'hidden' : 'block'}>
              <SignOutButton compact />
            </span>
          ) : null}
          <button
            ref={declencheur}
            type="button"
            onClick={() => setOuvert((valeur) => !valeur)}
            aria-expanded={ouvert}
            aria-controls="tiroir-navigation"
            aria-label={ouvert ? 'Fermer la navigation' : 'Ouvrir la navigation'}
            className="grid size-10 place-items-center rounded-sm border border-border text-foreground hover:bg-accent md:hidden"
          >
            {ouvert ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Étage 2 — les routes, à plat, groupées comme les planches du classeur. */}
      <div className="hidden border-t border-border md:block">
        <div className="sx-navstrip flex h-10 items-stretch overflow-x-auto px-3">
          {groupesVisibles.map((groupe, index) => (
            <div key={groupe.code} className="flex items-stretch">
              {index > 0 ? <span className="mx-2 my-2.5 w-px shrink-0 bg-border" aria-hidden="true" /> : null}
              <span
                className="sx-coord flex shrink-0 items-center px-1.5 text-[11px]"
                data-testid={`nav-groupe-${groupe.code}`}
              >
                {groupe.libelle}
              </span>
              {liens
                .filter((lien) => lien.groupe === groupe.code)
                .map(({ href, libelle, icone: Icone }) => {
                  const actif = chemin === href || chemin.startsWith(`${href}/`)
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={actif ? 'page' : undefined}
                      className={cn(
                        'sx-navlink group relative flex shrink-0 items-center gap-1.5 px-2.5 font-mono text-[10.5px] uppercase tracking-[0.11em] transition-colors',
                        actif ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <Icone
                        className={cn(
                          'size-[15px] shrink-0 transition-colors',
                          actif ? 'text-primary' : 'text-muted-foreground group-hover:text-primary',
                        )}
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span className="whitespace-nowrap">{libelle}</span>
                      <span className="sx-navlink__trait" aria-hidden="true" />
                    </Link>
                  )
                })}
            </div>
          ))}
        </div>
      </div>

      {ouvert ? (
        <div
          id="tiroir-navigation"
          ref={panneau}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
          className="fixed inset-0 top-14 z-50 flex flex-col overflow-y-auto border-t border-border bg-card p-4 md:hidden"
        >
          <div className="mb-4 flex items-center justify-between">
            <span className="sx-coord">Sommaire</span>
            <button
              type="button"
              onClick={() => setOuvert(false)}
              aria-label="Fermer la navigation"
              className="grid size-11 place-items-center rounded-sm border border-border hover:bg-accent"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          {groupesVisibles.map((groupe) => (
            <div key={groupe.code} className="mb-5">
              <div className="sx-coord mb-2">{groupe.libelle}</div>
              <ul className="space-y-1">
                {liens
                  .filter((lien) => lien.groupe === groupe.code)
                  .map(({ href, libelle, icone: Icone }) => {
                    const actif = chemin === href || chemin.startsWith(`${href}/`)
                    return (
                      <li key={href}>
                        <Link
                          href={href}
                          aria-current={actif ? 'page' : undefined}
                          className={cn(
                            'flex min-h-11 items-center gap-3 rounded-sm px-3 text-[0.9375rem]',
                            actif ? 'bg-accent text-foreground' : 'text-muted-foreground',
                          )}
                        >
                          <Icone className="size-[18px]" strokeWidth={1.5} aria-hidden="true" />
                          {libelle}
                        </Link>
                      </li>
                    )
                  })}
              </ul>
            </div>
          ))}
          <div className="mt-auto space-y-3 border-t border-border pt-4">
            {identite}
            <BasculeTheme />
            <SignOutButton />
            <SignOutAllButton />
          </div>
        </div>
      ) : null}
    </nav>
  )
}

/**
 * Ancienne barre haute. Conservée pour ne pas casser les imports existants :
 * le repère de section, la cloche et l'identité vivent désormais dans le
 * bandeau haut, une seule fois dans le DOM.
 */
export function TopBar() {
  return null
}
