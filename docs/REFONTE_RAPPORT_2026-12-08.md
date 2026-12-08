# Refonte visuelle — passe du 2026-12-08

Passe courte et ciblée sur la V2 existante : aucun changement de comportement, de
route, d'API, de texte ni de test. Constat de départ : la V2 était déjà en place
(jetons, rail, barre haute, décor, voile WebGL maison) ; la revue écran par écran
a sorti trois défauts réels, corrigés ici.

## Ce qui a changé

1. **La planche du loft suit enfin le quart** (`app/globals.css` → `.sx-loft`).
   Avant : le panneau de gauche de `/login` restait bleu nuit en thème jour, ce
   qui cassait la page en deux. Désormais papier d'atelier le jour, encre de mer
   la nuit, avec un dégradé d'ambre très pâle en tête.
2. **Les couleurs codées en dur du panneau ont disparu** (`components/login-form.tsx`).
   `#08111A`, `#E8EEF2`, `#A9B7C2`, `#F2A93B` sont remplacés par les jetons
   (`text-foreground`, `text-muted-foreground`, `text-primary`, `border-border`).
   Le texte français est identique, au caractère près.
3. **Nouveau plan de voile coté** (`components/decor/plan-de-voile.tsx`).
   Guindant, chute avec rocambeau, bordure, quatre lattes forcées, laizes cousues,
   courbe de creux, points de couture (tête, amure, écoute), cotes et angle
   d'attaque à 45°. Tout en `currentColor` : rien à recolorer par thème.
   Il remplace l'ancien tracé de 200 × 240 dans le repli 2D de la voile et sert
   d'en-tête compact sur mobile (plus de WebGL sous 1024 px).
4. **Listes déroulantes sans apparence native** (`app/globals.css`).
   `select` reçoit un chevron dessiné (deux traits), un filet de 1 px, un rayon de
   2 px, une hauteur de 40 px et des états `hover`/`disabled`/`aria-invalid`.
   C'était le défaut « volet blanc illisible » du brief.
5. **Fini le JSON brut à l'écran** (`components/qualite-app.tsx`).
   L'erreur `Erreur: {…}` est remplacée par un bandeau `.sx-diag` : code mono
   « Flux interrompu », message en mono, icône triangle, `role="alert"`.

## Vérifications

| Commande | Résultat |
| --- | --- |
| `./node_modules/.bin/tsc --noEmit` | passe (0 erreur) |
| `CI=1 node --experimental-strip-types --test lib/*.test.ts` | 47/47, dont `contraste.test.ts` (seuils intacts) |
| `CI=1 ./node_modules/.bin/next build` | `✓ Compiled successfully in 13.8s`, 17 pages et 74 routes API inchangées |
| Captures Playwright locales (1440 × 900 nuit/jour, 390 × 844) | planche cohérente dans les deux quarts, aucun débordement, aucun texte coupé |

> Note d'environnement : `pnpm` n'est pas installé dans le bac à sable ; les mêmes
> binaires ont été appelés directement depuis `node_modules/.bin`. À lancer côté
> poste : `pnpm exec tsc --noEmit`, `$env:CI="1"; pnpm test:unite`,
> `$env:CI="1"; pnpm build`.

## Écarts assumés

- **Pas de `three` / `@react-three/fiber`.** La V2 embarque déjà une voile WebGL
  brute (shaders + garde-fous + pause hors viewport + repli SVG) sans dépendance,
  ce qui respecte la contrainte de budget du brief (200 ko gzip) mieux que la
  bibliothèque demandée. Aucun paquet ajouté, lockfile intact.
- **Pas de push.** Le bac à sable n'a pas d'identifiant GitHub pour ce dépôt.
  Commit local sur `feature/frontend-refresh` ; commande de publication en fin de
  rapport de conversation.
- Le badge circulaire en bas à gauche des captures est l'indicateur de
  développement de Next.js : absent du build de production.
