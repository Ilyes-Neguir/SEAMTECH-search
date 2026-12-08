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
      {/*
        Le repère <main> est déclaré une seule fois, dans app/layout.tsx :
        un second ici serait rendu à l'intérieur du premier (règle
        landmark-one-main). Ce conteneur ne porte que la mise en page.
      */}
      <div className={autonome ? 'hisser' : 'hisser min-h-dvh pt-28 md:pl-[15rem] md:pt-14'}>
        {children}
      </div>
    </>
  )
}
