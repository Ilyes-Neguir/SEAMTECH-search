'use client'

import { usePathname } from 'next/navigation'
import { Nav, TopBar } from '@/components/nav'
import { RouteProgress } from '@/components/decor/route-progress'

/**
 * Cadre commun : rail, barre haute, contenu. La page de connexion est un
 * plein écran autonome (elle porte déjà sa propre composition).
 */
export function AppFrame({ children }: { children: React.ReactNode }) {
  const chemin = usePathname()
  const autonome = chemin === '/login'
  return (
    <>
      <RouteProgress />
      <Nav />
      {autonome ? null : <TopBar />}
      <main
        id="contenu"
        tabIndex={-1}
        className={autonome ? 'hisser' : 'hisser min-h-dvh pt-28 md:pl-[15rem] md:pt-14'}
      >
        {children}
      </main>
    </>
  )
}
