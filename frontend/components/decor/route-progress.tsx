'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

/**
 * Fil d'ambre de 2 px en haut de fenêtre pendant une navigation.
 * Décoratif (aria-hidden) et désactivé par prefers-reduced-motion via CSS.
 */
export function RouteProgress() {
  const chemin = usePathname()
  const premier = useRef(true)
  const [actif, setActif] = useState(false)

  useEffect(() => {
    if (premier.current) {
      premier.current = false
      return
    }
    setActif(true)
    const minuterie = window.setTimeout(() => setActif(false), 600)
    return () => window.clearTimeout(minuterie)
  }, [chemin])

  if (!actif) return null
  return <span className="sx-route-progress" aria-hidden="true" />
}
