import Image from "next/image"
import { cn } from "@/lib/utils"

/**
 * Logo SEAMTECH.
 *
 * Le fichier source est dessiné pour le fond d'encre (lettrage clair, arc
 * ambre) : tel quel, en thème jour, il disparaît sur la toile claire. On
 * n'ajoute pas un second fichier ni un fond : on inverse la luminance et on
 * ramène la teinte (invert + hue-rotate 180°) pour obtenir une encre marine et
 * un accent laiton, conformes au thème jour. En thème nuit, aucun filtre.
 */
export function SeamtechLogo({ className }: { className?: string }) {
  return (
    <Image
      src="/seamtech-logo.png"
      alt="SEAMTECH"
      width={394}
      height={98}
      priority
      className={cn("[filter:invert(0.9)_hue-rotate(180deg)] dark:[filter:none]", className)}
    />
  )
}
