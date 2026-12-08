'use client'

// Coque de l'application : rail d'atelier à gauche (desktop), barre haute,
// tiroir accessible sur mobile. Les entrées, libellés, ordre, visibilités par
// rôle et cibles de test sont INCHANGÉS — seule la peau change.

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
      <span className="relative grid size-8 place-items-center">
        <RoseDesVents className="size-8 text-primary transition-transform duration-700 group-hover:rotate-45" />
        {/* Le petit triangle de voile, en ambre. */}
        <svg viewBox="0 0 12 12" className="absolute -right-0.5 bottom-0 size-3 text-primary" aria-hidden="true">
          <path d="M1 11 L1 2 L10 11 Z" fill="currentColor" />
        </svg>
      </span>
      <span className="leading-none">
        <span className="titre-voile block text-[15px]">Seamtech</span>
        <span className="mt-1 block font-mono text-[8.5px] uppercase tracking-[0.22em] text-muted-foreground">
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

  // La page de connexion n'a pas de rail : seulement le quart, en haut à droite.
  if (chemin === '/login') {
    return (
      <nav data-testid="nav" className="fixed right-3 top-3 z-40 flex items-center gap-2">
        <BasculeTheme />
      </nav>
    )
  }

  const identite = session.authenticated && session.identifiant ? (
    <div
      className="flex items-center gap-2 rounded-sm border border-border px-2 py-1.5 text-[10px] text-muted-foreground"
      data-testid="session-identite"
      title={`${session.identifiant} · ${roleLibelle(role)}`}
    >
      <span className="size-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
      <span className="truncate font-mono font-medium text-foreground">{session.identifiant}</span>
      <span className="ml-auto shrink-0">{session.mode === 'secours' ? 'Secours admin' : roleLibelle(role)}</span>
    </div>
  ) : null

  return (
    <nav
      data-testid="nav"
      aria-label="Navigation principale"
      className="fixed inset-x-0 top-0 z-40 flex h-14 flex-col border-b border-border bg-card md:inset-y-0 md:right-auto md:h-auto md:w-[15rem] md:border-b-0 md:border-r md:bg-card"
    >
      {/* Rail desktop */}
      <div className="hidden h-full w-full flex-col md:flex">
        <div className="flex h-14 items-center border-b border-border px-4">
          <Wordmark />
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-3">
          {groupesVisibles.map((groupe) => (
            <div key={groupe.code} className="mb-4">
              <div
                className="sx-coord mb-1.5 px-3 text-[10px]"
                data-testid={`nav-groupe-${groupe.code}`}
              >
                {groupe.libelle}
              </div>
              <ul className="space-y-0.5">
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
                            'relative flex items-center gap-2.5 rounded-sm px-3 py-2 text-[0.8125rem] font-medium transition-colors',
                            actif
                              ? 'bg-accent text-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-[2px] before:bg-primary'
                              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                          )}
                        >
                          <Icone
                            className={cn('size-[18px] shrink-0', actif ? 'text-primary' : 'text-muted-foreground')}
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span className="truncate">{libelle}</span>
                        </Link>
                      </li>
                    )
                  })}
              </ul>
            </div>
          ))}
        </div>
        <div className="space-y-2 border-t border-border p-3">
          {identite}
          {/* La cloche vit dans la barre haute, présente sur toutes les
              largeurs : une seule instance dans le DOM, sinon
              getByTestId('notifications-bell') devient ambigu. */}
          <div className="flex items-center justify-between gap-2">
            <BasculeTheme />
          </div>
          <div className="flex flex-col items-stretch gap-1">
            <SignOutButton />
            <SignOutAllButton />
          </div>
        </div>
      </div>

      {/* Barre mobile */}
      <div className="flex h-14 w-full items-center justify-between px-3 md:hidden">
        <Wordmark compact />
        <button
          ref={declencheur}
          type="button"
          onClick={() => setOuvert((valeur) => !valeur)}
          aria-expanded={ouvert}
          aria-controls="tiroir-navigation"
          aria-label={ouvert ? 'Fermer la navigation' : 'Ouvrir la navigation'}
          className="grid size-11 place-items-center rounded-sm border border-border text-foreground hover:bg-accent"
        >
          {ouvert ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
        </button>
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

/** Barre haute : repère de section, cloche de notifications, identité. */
export function TopBar() {
  const chemin = usePathname()
  const { session, role } = useSession()
  const libelle = sectionLibelle(chemin)

  return (
    <header className="fixed inset-x-0 top-14 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur sm:px-6 md:left-[15rem] md:top-0">
      <div className="min-w-0">
        <span className="sx-coord block truncate text-[10px]">Seamtech · Atelier</span>
        <span className="block truncate font-display text-[0.9375rem] uppercase tracking-[0.08em] text-foreground">
          {libelle}
        </span>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <span className="hidden font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground sm:block">
          {session.mode === 'secours' ? 'Secours admin' : roleLibelle(role)}
        </span>
        <NotificationsBell />
        <span className="hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
        <span className="flex size-8 items-center justify-center rounded-full border border-border font-mono text-[11px] text-foreground">
          {(session.identifiant ?? '?').slice(0, 2).toUpperCase()}
        </span>
      </div>
    </header>
  )
}
