'use client'

import { usePathname } from 'next/navigation'
import { Nav } from '@/components/nav'
import { RouteProgress } from '@/components/decor/route-progress'

/**
 * Cadre commun : bandeau haut à deux étages, contenu, fil de progression.
 * La page de connexion est un plein écran autonome (elle porte déjà sa propre
 * composition et son propre repère de quart).
 */
export function AppFrame({ children }: { children: React.ReactNode }) {
  const chemin = usePathname()
  const autonome = chemin === '/login'
  return (
    <>
      <RouteProgress />
      <Nav />
      {/*
        Le repère <main> est déclaré une seule fois, dans app/layout.tsx : un
        second ici serait rendu à l'intérieur du premier (règle
        landmark-one-main). Ce conteneur ne porte que la mise en page.
        Décalage = étage 1 (3.5rem) + étage 2 (2.5rem) = 6rem sur desktop.
        La clé sur le chemin rejoue l'entrée de planche à chaque navigation.
      */}
      <div className={autonome ? 'hisser' : 'hisser min-h-dvh pt-16 md:pt-[6.25rem]'}>
        <div key={autonome ? 'login' : chemin}>{children}</div>
      </div>
    </>
  )
}
