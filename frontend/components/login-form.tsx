'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SeamtechLogo } from '@/components/seamtech-logo'
import { VoileDecor } from '@/components/voile-decor'
import { CoordLabel } from '@/components/decor/coord-label'
import { DraftSpinner } from '@/components/decor/draft-curve'
import { HairlineGrid } from '@/components/decor/hairline-grid'
import { PlanDeVoile } from '@/components/decor/plan-de-voile'
import { WindLines } from '@/components/decor/wind-lines'
import { resolveNextPath } from '@/lib/authed-fetch'
import { rafraichirSessionGlobale } from '@/lib/use-session'

/**
 * Sign-in form (Lot L.2).
 *
 * Posts { identifiant, mot_de_passe } to /api/auth/login, which verifies the
 * account with the backend and sets an httpOnly session cookie carrying the
 * nominative identity. The cookie is never readable from JavaScript, so this
 * component only reacts to the response status and lets the router re-render
 * the gated pages.
 *
 * The rescue account keeps working: leaving the identifier empty (or typing
 * « secours ») uses the historical shared password. See docs/API.md.
 */
export function LoginForm({ signupEnabled = false }: { signupEnabled?: boolean }) {
  const router = useRouter()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [identifiant, setIdentifiant] = useState('')
  const [nom, setNom] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [next, setNext] = useState('/')

  // Read ?next= from the URL in an effect rather than useSearchParams(): that
  // hook forces a Suspense boundary on the prerendered login page, and the
  // value is only needed after a successful sign-in anyway.
  useEffect(() => {
    if (typeof window === 'undefined') return
    setNext(resolveNextPath(new URLSearchParams(window.location.search).get('next')))
  }, [])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      if (mode === 'signup') {
        if (password !== passwordConfirm) {
          setError('Les mots de passe ne correspondent pas.')
          return
        }
        const response = await fetch('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifiant: identifiant.trim(),
            nom: nom.trim(),
            mot_de_passe: password,
          }),
          cache: 'no-store',
        })
        if (response.ok) {
          setPassword('')
          setPasswordConfirm('')
          setMode('login')
          setSuccess('Compte créé. Vous pouvez maintenant vous connecter.')
          return
        }
        const body = await response.json().catch(() => ({}))
        setError(body?.detail ?? `Inscription refusée (${response.status}).`)
        return
      }
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifiant: identifiant.trim(), mot_de_passe: password }),
        cache: 'no-store',
      })
      if (response.ok) {
        setPassword('')
        // The persistent root layout may hold the anonymous session fetched on
        // /login. Re-read it now, before any role-gated surface mounts.
        await rafraichirSessionGlobale().catch(() => undefined)
        router.replace(next)
        router.refresh()
        return
      }
      const body = await response.json().catch(() => ({}))
      setError(body?.detail ?? `Connexion refusée (${response.status}).`)
    } catch {
      setError(mode === 'signup' ? "Endpoint d'inscription injoignable." : 'Endpoint de connexion injoignable.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative min-h-dvh bg-background lg:grid lg:grid-cols-[58%_42%]">
      {/*
        La planche du loft : papier d'atelier le jour, encre de mer la nuit.
        Purement décorative, aria-hidden de bout en bout.
      */}
      <aside aria-hidden="true" className="sx-loft relative hidden overflow-hidden lg:flex lg:flex-col">
        <HairlineGrid className="opacity-60" />

        {/* Roses des vents décoratives (tracés seuls, aucun nœud de texte). */}
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="rose-lente pointer-events-none absolute -left-28 -top-28 size-[26rem] text-primary/25"
        >
          <circle cx="50" cy="50" r="47" stroke="currentColor" strokeWidth="0.8" fill="none" opacity="0.55" />
          <circle cx="50" cy="50" r="36" stroke="currentColor" strokeWidth="0.5" fill="none" opacity="0.35" />
          <path d="M50 6 L53 50 L50 50 L47 50 Z" fill="currentColor" opacity="0.6" />
          <path d="M94 50 L50 53 L50 50 L50 47 Z" fill="currentColor" opacity="0.6" />
          <path d="M50 94 L47 50 L50 50 L53 50 Z" fill="currentColor" opacity="0.6" />
          <path d="M6 50 L50 47 L50 50 L50 53 Z" fill="currentColor" opacity="0.6" />
        </svg>
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="rose-lente pointer-events-none absolute -bottom-40 -right-24 size-[30rem] text-primary/15 [animation-direction:reverse]"
        >
          <circle cx="50" cy="50" r="47" stroke="currentColor" strokeWidth="0.8" fill="none" opacity="0.55" />
          <circle cx="50" cy="50" r="36" stroke="currentColor" strokeWidth="0.5" fill="none" opacity="0.35" />
          <path d="M50 6 L53 50 L50 50 L47 50 Z" fill="currentColor" opacity="0.6" />
          <path d="M94 50 L50 53 L50 50 L50 47 Z" fill="currentColor" opacity="0.6" />
          <path d="M50 94 L47 50 L50 50 L53 50 Z" fill="currentColor" opacity="0.6" />
          <path d="M6 50 L50 47 L50 50 L50 53 Z" fill="currentColor" opacity="0.6" />
        </svg>

        <svg
          viewBox="0 0 600 60"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="vague-derive pointer-events-none absolute bottom-0 left-0 h-14 w-[200%] text-primary/30"
        >
          <path
            d="M0 30 Q 25 12 50 30 T 100 30 T 150 30 T 200 30 T 250 30 T 300 30 T 350 30 T 400 30 T 450 30 T 500 30 T 550 30 T 600 30"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M0 44 Q 25 30 50 44 T 100 44 T 150 44 T 200 44 T 250 44 T 300 44 T 350 44 T 400 44 T 450 44 T 500 44 T 550 44 T 600 44"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            opacity="0.6"
          />
        </svg>
        <WindLines className="absolute right-0 top-24 h-40 w-[28rem] text-primary opacity-30" />

        <div className="relative z-10 flex items-center justify-between px-10 pt-9">
          <CoordLabel>Guindant · Chute · Point d’écoute</CoordLabel>
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            Plan n° 001 — voilerie
          </span>
        </div>

        <div className="relative z-10 mt-10 px-10">
          <span className="font-mono text-[11px] uppercase tracking-[0.24em] text-primary">
            SEAMTECH · archives techniques
          </span>
          <p className="titre-voile mt-5 text-5xl leading-[0.98] text-foreground xl:text-6xl">
            L’atelier
            <br />
            prend le large
          </p>
          <span className="mt-5 block h-[2px] w-16 bg-primary" aria-hidden="true" />
          <p className="mt-5 max-w-md text-sm leading-relaxed text-muted-foreground">
            Plans, cotes et gabarits de la voilerie — cousus, classés, retrouvés en un souffle. Montez
            à bord : le quart commence.
          </p>
        </div>

        <div className="relative z-10 flex flex-1 items-center justify-center px-10">
          <VoileDecor className="h-[19rem] w-[16rem] xl:h-[23rem] xl:w-[19rem]" />
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-border px-10 py-5">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Chute</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Bord de fuite
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary">SX</span>
        </div>
      </aside>

      <div className="flex min-h-dvh items-center justify-center px-4 py-10 sm:px-8">
        <div className="hisser w-full max-w-[420px]">
          {/* En-tête mobile compact : plan de voile coté, pas de WebGL. */}
          <div className="mb-8 flex items-center gap-4 lg:hidden">
            <PlanDeVoile className="h-20 w-16 text-foreground" cotes={false} />
            <div>
              <SeamtechLogo className="h-auto w-36" />
              <span className="sx-coord mt-2 block">Voilerie · archives techniques</span>
            </div>
          </div>

          <div className="mb-8 hidden items-end justify-between lg:flex">
            <SeamtechLogo className="h-auto w-40" />
            {/* Repère de plan, pas d'horloge : le libellé ne doit pas mentir quand
                l'utilisateur est en quart de jour (le thème se règle en haut à droite). */}
            <span className="sx-coord text-[10px]">Archive technique</span>
          </div>

          <form
            id="panneau-connexion"
            role="tabpanel"
            onSubmit={onSubmit}
            className="sx-panel sx-corners relative bg-card p-6 sm:p-10"
            aria-label={mode === 'signup' ? 'Création de compte SEAMTECH Search' : 'Connexion à SEAMTECH Search'}
          >
            {/* Deux modes exclusifs : sémantique d'onglets, pas de boutons
                homonymes du bouton d'envoi (« Se connecter » apparaîtrait deux
                fois dans l'arbre d'accessibilité). */}
            {signupEnabled ? (
              <div role="tablist" aria-label="Connexion ou création de compte" className="mb-6 flex gap-6 border-b border-border">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  aria-controls="panneau-connexion"
                  onClick={() => {
                    setMode('login')
                    setError(null)
                    setSuccess(null)
                  }}
                  className={
                    mode === 'login'
                      ? '-mb-px border-b-2 border-primary pb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-foreground'
                      : '-mb-px border-b-2 border-transparent pb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground hover:text-foreground'
                  }
                >
                  Se connecter
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  aria-controls="panneau-connexion"
                  onClick={() => {
                    setMode('signup')
                    setError(null)
                    setSuccess(null)
                  }}
                  className={
                    mode === 'signup'
                      ? '-mb-px border-b-2 border-primary pb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-foreground'
                      : '-mb-px border-b-2 border-transparent pb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground hover:text-foreground'
                  }
                >
                  Créer un compte
                </button>
              </div>
            ) : null}

            <span className="sx-coord">{mode === 'signup' ? 'Création de compte' : 'Identification'}</span>
            <h1 className="sx-title mt-2 text-[1.65rem]">
              {mode === 'signup' ? 'Créer un compte' : 'Connexion'}
            </h1>
            <span className="sx-rule" aria-hidden="true" />
            <p className="mt-4 text-[0.8125rem] leading-relaxed text-muted-foreground">
              {mode === 'signup'
                ? 'Créez votre compte nominatif. Le rôle attribué est « lecture » (accès minimum) — un administrateur pourra vous élever ensuite.'
                : 'SEAMTECH Search est un outil interne. Connectez-vous avec votre compte nominatif — les validations sont tracées à votre nom.'}
            </p>

            <label htmlFor="identifiant" className="sx-label mt-6 block text-[0.75rem]">
              Identifiant
            </label>
            <Input
              id="identifiant"
              name="identifiant"
              type="text"
              autoComplete="username"
              autoFocus
              value={identifiant}
              onChange={(event) => setIdentifiant(event.target.value)}
              placeholder="Votre identifiant (ex. imrane)"
              className="mt-1.5"
            />

            {mode === 'signup' ? (
              <>
                <label htmlFor="nom" className="sx-label mt-4 block text-[0.75rem]">
                  Nom (optionnel)
                </label>
                <Input
                  id="nom"
                  name="nom"
                  type="text"
                  autoComplete="name"
                  value={nom}
                  onChange={(event) => setNom(event.target.value)}
                  placeholder="Votre nom"
                  className="mt-1.5"
                />
              </>
            ) : null}

            <label htmlFor="password" className="sx-label mt-4 block text-[0.75rem]">
              Mot de passe
            </label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={mode === 'signup' ? '12 caractères minimum' : 'Votre mot de passe'}
              className="mt-1.5"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'login-error' : undefined}
            />

            {mode === 'signup' ? (
              <>
                <label htmlFor="passwordConfirm" className="sx-label mt-4 block text-[0.75rem]">
                  Confirmer le mot de passe
                </label>
                <Input
                  id="passwordConfirm"
                  name="passwordConfirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={passwordConfirm}
                  onChange={(event) => setPasswordConfirm(event.target.value)}
                  placeholder="Répétez le mot de passe"
                  className="mt-1.5"
                />
              </>
            ) : null}

            {error ? (
              <p id="login-error" role="alert" className="mt-4 flex items-start gap-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {error}
              </p>
            ) : null}

            {success ? (
              <p role="status" className="mt-4 text-xs text-foreground">
                {success}
              </p>
            ) : null}

            <Button type="submit" size="lg" className="mt-6 w-full" disabled={submitting || password.length === 0}>
              {submitting ? <DraftSpinner className="h-2.5 w-6" /> : null}
              {submitting
                ? mode === 'signup'
                  ? 'Création…'
                  : 'Connexion…'
                : mode === 'signup'
                  ? 'Créer le compte'
                  : 'Se connecter'}
            </Button>
          </form>

          <p className="mt-5 text-center font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Service interne de la voilerie
          </p>
        </div>
      </div>
    </div>
  )
}
