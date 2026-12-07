"use client"

import { useState } from "react"
import { Archive, FolderSearch } from "lucide-react"
import { ArchiveBrowser } from "@/components/archive-browser"
import { SearchApp } from "@/components/search-app"
import { cn } from "@/lib/utils"

type ModeFichiers = "catalogue" | "recherche"

export function FichiersPage() {
  const [mode, setMode] = useState<ModeFichiers>("catalogue")
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-background px-4 py-2.5 sm:px-6">
        <span className="mr-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Fichiers</span>
        <button type="button" onClick={() => setMode("catalogue")} className={cn("inline-flex min-h-10 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium", mode === "catalogue" ? "border-primary bg-primary/10 text-foreground" : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground")} aria-pressed={mode === "catalogue"}>
          <Archive className="size-3.5" /> Catalogue d’archive
        </button>
        <button type="button" onClick={() => setMode("recherche")} className={cn("inline-flex min-h-10 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium", mode === "recherche" ? "border-primary bg-primary/10 text-foreground" : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground")} aria-pressed={mode === "recherche"}>
          <FolderSearch className="size-3.5" /> Recherche avancée
        </button>
      </div>
      {mode === "catalogue" ? <ArchiveBrowser /> : <SearchApp />}
    </div>
  )
}
