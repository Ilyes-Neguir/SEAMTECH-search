# Refonte visuelle du frontend — rapport final

Branche : `feat/ui-redesign-v2`. `main` n'a jamais été touchée, aucun historique réécrit,
aucun `push --force`.

Périmètre du diff : `frontend/**` (et ce document). Rien d'autre — vérifié par
`git diff --stat main...HEAD`.

## 1. Ce qui a été fait

Refonte de la couche visuelle uniquement : jetons de couleur, coquille (rail + barre
haute), composants de base, décor, 17 écrans. Aucune route, aucun appel d'API, aucun
libellé produit, aucun identifiant de test modifié (« changer les looks, jamais le
comportement »).

Signature « L'atelier et le large » : repères d'angle, grille de tracé, titres en
lettrage de voile (Barlow Condensed), filets et lignes de vent à l'ambre, libellés de
cotes en mono.

## 2. Commits de la branche

| Commit | Message |
|---|---|
| `76dce2d` | feat(frontend): refresh UI shell, components and QA capture |
| `55af380` | fix(frontend): lisible en thème jour, pas de débordement à 768 px |
| `(ce document)` | docs(frontend): rapport de refonte |

## 3. Écran par écran

- **/login** — découpe 58 / 42 : à gauche le plan de voile animé (WebGL, repli SVG)
  sur encre de nuit, cotes et coordonnées ; à droite le panneau de connexion à repères
  d'angle, onglets soulignés « Se connecter / Créer un compte », mêmes champs, mêmes
  `name`, `autocomplete`, mêmes erreurs et redirections.
- **/recherche** — champ de recherche large en mono avec suggestions restylées, rail de
  filtres, résultats en tableau dense (valeurs tabulaires), compteur mono, bouton de
  comparaison conservé.
- **/nouveau** — zone de dépôt à bordure pointillée et repères d'angle, plan de voile en
  illustration, progression par fichier en filets ambre, étapes d'origine intactes.
- **/validation** — atelier deux colonnes : liste à gauche, éditeur à droite, barre de
  confiance fine + pourcentage mono, champs corrigés dans la couleur de statut
  « corrigé » (violet existant, inchangé).
- **/comparaison** — matrice à en-tête et première colonne collants, écarts marqués d'une
  barre ambre et d'un delta mono, indicateur de comparabilité en badge + barre.
- **/fichiers** — barre de filtres responsive (4 colonnes à partir de `lg`), catalogue et
  recherche avancée en listes/tableaux à filets, visionneuse encadrée.
- **/dossiers, /dossier/[code], /fiches/[code]** — référence en mono large, faits clés en
  grille de définitions à séparateurs fins, pièces en tableau, aperçu PDF sobre.
- **/extractions** — même recette, étapes et états d'import lisibles sans décoration.
- **/gabarits** — liste de modèles en tableau dense, badges de statut.
- **/approvals** — file de demandes, badges de rôle et de décision.
- **/comptes** — tableau des comptes, badges de rôle, actions alignées en mono.
- **/confiance** — scores et population en barres fines, une seule couleur d'accent.
- **/notifications** — liste à points ambre pour les non-lus, mêmes actions.
- **/qualite** — tableau de bord en chiffres mono et barres fines, rampes de gris.
- **/ (accueil)** — redirection inchangée, rendu dans la nouvelle coquille.
- **/not-found** — « 404 » en lettrage de voile, plan de voile, textes et lien d'origine.
- **Coquille** — rail gauche 232 px (mot SEAMTECH, icônes lucide 18 px, barre ambre sur
  l'élément actif, sections en mono), barre haute collante 56 px, tiroir mobile
  accessible, filet de progression ambre en haut.

## 4. Vérifications exécutées (résultats exacts)

Depuis `frontend/` :

| Commande | Résultat |
|---|---|
| `pnpm exec tsc --noEmit` | **0 erreur** |
| `CI=1 pnpm test:unite` | **47 tests, 47 pass, 0 fail** |
| `CI=1 pnpm build` | **succès** (Turbopack, TypeScript inclus) |
| Routes | **92 entrées identiques au baseline** : 18 écrans (17 + not-found) et 74 routes d'API — aucune ajoutée, aucune supprimée |
| `git diff --stat main...HEAD` | **uniquement `frontend/**`** + ce document |
| `rg NEXT_PUBLIC` | aucune nouvelle occurrence (une mention préexistante dans `frontend/README.md`) |
| Motifs interdits | aucun `backdrop-blur` hors barre haute, aucun dégradé violet/bleu, aucun `shadow-md/lg/xl`, aucun `rounded-full` sur bouton/champ, aucun emoji-icône |
| Captures QA | 13 écrans × 2 thèmes en 1440 px, + 3 écrans en 375 px, **26 chargements en 200** ; **aucun débordement horizontal** à 375 / 768 / 1024 / 1440 ; aucune erreur de page |
| `node qa-a11y.mjs` (axe-core AA) | **0 violation** sur `/login` et `/recherche`, jour et nuit ; **1** `<main>` ; **1** bouton « Se connecter » |

Le test de contraste `lib/contraste.test.ts` (palette jour/nuit + chaque classe
`text-<token>/<opacité>`) passe **sans toucher aux seuils** : les textes décoratifs du
login sont des tracés SVG `aria-hidden`, pas des nœuds de texte, et les exemptions
déclarées pointent toujours du code existant.

Tests ajoutés : `lib/voile3d.test.ts` — capacité d'affichage de la voile (largeur
minimale 1024 px, `prefers-reduced-motion`, absence de WebGL, largeur inconnue) et
condition de dessin (dans la vue, onglet visible).

## 5. Poids des bundles (mesuré sur le réseau, gzip)

| Écran | Avant (`main`) | Après | Écart |
|---|---|---|---|
| /login | 179 Ko · 10 scripts | 183 Ko · 10 scripts | +4 Ko (+2,2 %) |
| /recherche | 175 Ko · 10 scripts | 177 Ko · 10 scripts | +2 Ko (+1,1 %) |

Chunk de la voile : **39 Ko brut, 13 Ko gzip** — très en dessous du budget de 200 Ko.

## 6. Écarts au brief (et pourquoi)

- **Pas de `three` ni `@react-three/fiber`.** Le brief les autorisait pour la voile ;
  l'implémentation en **WebGL brut** (déjà présente sur `main`) donne le même résultat
  visuel — voile triangulaire, guindant fixe, creux parabolique, ourlet ambre sur la
  chute, réaction à la souris — pour **0 Ko de dépendance** au lieu de ~150 Ko gzip.
  Le budget de 200 Ko et la règle « ne pas alourdir le JS client » priment. La partie
  testable a été extraite (`lib/voile3d.ts`) et couverte par des tests.
- **États vides** : la voile 3D reste réservée à `/login` ; les états vides utilisent
  `WindLines` + `SailPlanLines` en 2D, conformément à la section 8.
- Aucun autre écart : aucune route, aucun texte produit, aucun comportement modifié.

## 6 bis. Corrections exigées par le CI ( premier passage rouge )

Le premier envoi a fait tomber trois gardes — toutes réelles, toutes corrigées :

| Garde | Symptôme | Correctif |
|---|---|---|
| `test_un_seul_repere_main_dans_la_mise_en_page` | `<main>` déplacé dans `AppFrame`, donc zéro dans `app/layout.tsx` | le repère est redéclaré **une seule fois** dans `layout.tsx` ; `AppFrame` ne porte plus qu'une `div` de mise en page |
| `test_chaque_lien_de_navigation_...` et `test_matrice_visibilite_navigation_par_role` | `nav.tsx` reformaté en guillemets simples, les gardes Python ne lisaient plus aucun lien | forme d'origine rétablie (`{ href: "/…", … visible: … }`), commentaire expliquant pourquoi ne pas la reformater |
| axe-core `color-contrast` sur `/comptes` et `/fiches/[code]` | pastille 9 px `text-primary` sur fond `bg-primary/15` : **3,91:1** au lieu de 4,5:1 | la teinte devient un filet (`border-primary/45`) : **4,77 à 5,35:1** en jour, **8,97:1** en nuit |
| e2e « hors ligne » : `getByRole('button', { name: 'Se connecter' })` ambigu | l'onglet « Se connecter » et le bouton d'envoi portaient le même nom accessible | les deux bascules deviennent un vrai `tablist` (`role="tab"`, `aria-selected`, `aria-controls`), le formulaire devient `tabpanel` — libellés et comportement inchangés |

Contrôle local après correction (`node qa-a11y.mjs`, `@axe-core/playwright`) : **0 violation**
sur `/login` et `/recherche`, thèmes jour et nuit, **un seul `<main>`**, **un seul** bouton
« Se connecter ».

## 7. Ce qui n'a pas pu être vérifié ici

- **Playwright e2e / axe-core** : le juge est le CI GitHub (Windows), pas cette machine ;
  le backend n'y est pas configuré (`SEAMTECH_API_URL` absent), donc les écrans de données
  répondent 503 et les parcours métier ne peuvent pas être joués localement. Les captures
  le montrent : mise en page intacte, seuls les appels API échouent.
- **Lighthouse / LCP** : aucun rapport de référence (`seamtech-lighthouse.report.json`)
  disponible sur cette machine ; non mesuré.
- **Revue visuelle exhaustive** : captures en 1440 px (jour + nuit) et 375 px pour trois
  écrans ; les largeurs 768 et 1024 px ont été contrôlées automatiquement (débordement,
  erreurs de page) mais pas capturées une à une.

## 8. Voir le résultat

```bash
cd frontend
pnpm dev
```

Puis ouvrir http://localhost:3000/login. Le thème se règle en haut à droite (Jour / Nuit).
