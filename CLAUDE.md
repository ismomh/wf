# wf — instructions pour Claude

Bibliothèque de wireframes en HTML : **Web Components en vanilla JS, light DOM, sans dépendance ni build**.
Langue du projet : français (code commenté en français, libellés en français).

## Structure

- `lib/wf.js` — cœur (classe `WF.Element`, `WF.define`, `<wf-define>`, `<wf-import>`, `<wf-include>`, registre, `WF.reference()`) puis les primitives `wf-*`.
- `lib/wf.css` — thèmes : `:root` = clean (défaut), `[data-wf-theme~="sketch"]` (`~=` pour qu'un thème de projet puisse s'y combiner : `data-wf-theme="sketch marque"`). Les thèmes ne définissent **que des variables** `--wf-*`. Les thèmes de projet vivent dans la CSS du projet et se déclarent avec `<html data-wf-themes="…">`.
- `start.html` — page « Démarrer » du site (CDN, projet avec `wf edit`, Claude Code) : la tenir à jour quand l'installation ou les commandes changent.
- `catalog.html` — catalogue généré à l'exécution depuis `WF.registry`.
- `export.html` — page du site documentant `npm run export` : la tenir à jour quand les options de `scripts/export.mjs` changent.
- `generate.html` — page du site documentant les écrans en JSON (`npm run generate`) : la tenir à jour avec `scripts/generate.mjs`.
- `wf-reference.md` — référence pour LLM, **générée** par `npm run check` (ne pas l'éditer à la main).
- `wf-app.schema.json` — JSON Schema du format « application en JSON », **généré** par `npm run check` depuis le registre (`scripts/schema.mjs`).
- `examples/reservation/` — projet d'exemple : composites déclaratifs (`components.html`), composants JS (`app.js`, `app.css`), deux écrans.
- `examples/json/` — la même application décrite en JSON (`app.json`) ; les pages sont **générées** (`npm run generate -- examples/json/app.json`) et committées : `npm run check` échoue si elles ne sont pas à jour. `examples/json/plateforme/` : écrans de defar avec un vocabulaire d'extension (`defar.extensions.json`), pages générées et committées de même, ainsi que le schéma composé `app.schema.json` (régénéré par `npm run check`, liste `COMPOSED` de `check.mjs`).
- `scripts/wf.mjs` — commande unique `wf <init|generate|serve|edit|export|skill|mcp>` (installable sans npm publié : `npm install -g github:ismomh/wf`, ou `npx --package github:ismomh/wf wf …`) ; chaque sous-commande est un script autonome :
  `init.mjs` (nouveau projet), `generate.mjs` (pages depuis JSON / YAML, `--watch`, carte `flow.html`), `serve.mjs` (serveur avec rechargement),
  `export.mjs` (PNG / PDF), `mcp.mjs` (serveur MCP sans dépendance : JSON-RPC sur stdio), `edit.mjs` (serveur de `wf edit`),
  `skill.mjs` (skill Claude Code `.claude/skills/wf/` écrit dans les projets par `wf init` / `wf skill` : le tenir à jour quand le flux de travail ou les commandes changent).
- `editor/` — interface de `wf edit` (modules JS : `editor.js` principal, `html-tree.js` analyse HTML avec positions — sélection, inspecteur, actions —, `assist.js` vérification et complétion JSON) : CodeMirror est servi depuis `node_modules` par une import map construite au lancement (dépendances optionnelles de l'outil, jamais de `wf.js`) ; sans lui, repli sur une zone de texte. `window.wfEdit` expose l'état et l'éditeur pour les tests de bout en bout.
  API locale (`/__wf/api/*` : fichiers, renommer, supprimer, recherche, aperçu JSON en mémoire servi sous `/__wf/preview/<id>/`, génération, export, partage) : jeton par lancement, hôte `localhost` uniquement, écriture limitée au projet et aux extensions modifiables. Partage téléphone : serveur séparé en lecture seule, `0.0.0.0`, jeton dans le chemin, sur demande.
- `scripts/extensions.mjs` — vocabulaire d'extension d'une application JSON (rubrique `extensions` : attributs et composants d'une plateforme, rendu de repli, `lookup`) : fusion, contrôles, schéma composé (`composeSchema`, `validateApp`), gabarits ; fonctions pures. `scripts/validate.mjs` — validateur JSON Schema minimal sans dépendance (sous-ensemble documenté en tête). Marques dans le HTML généré : `data-wf-ext` (composant d'extension), `data-wf-attrs` (attributs d'extension, JSON), `data-wf-derived` (attributs du repli) ; l'éditeur les relit (`restoreNode` dans `editor/assist.js`) : ne pas les casser.
- `scripts/check.mjs` — vérification Playwright ; `scripts/server.mjs` — serveur HTTP (rechargement optionnel ; écoute sur `127.0.0.1` par défaut, pour ne pas déclencher le pare-feu : ne l'ouvrir au réseau que sur demande explicite) et lancement du navigateur (Playwright chargé à la demande ; essaie `PW_EXECUTABLE_PATH`/`PW_CHANNEL`, puis le Chromium de Playwright, puis Chrome et Edge installés ; Playwright est une dépendance optionnelle installée avec wf) ; `scripts/schema.mjs` — construction du schéma.
- `test/` — tests `node:test` (`npm test`) : générateur, schéma, commandes, MCP, rendu de composants (`rendu.test.mjs` : `lib/wf.js` dans un bac à sable `node:vm` à DOM minimal). Pas de navigateur.
- `.github/workflows/ci.yml` — sur chaque PR : `npm test`, `npm run check`, fichiers générés à jour. Une PR rouge ne se fusionne pas.

## Décisions d'architecture (à respecter)

- **Pas de framework, pas de build, pas de dépendance d'exécution.** Lit ou autre seulement si un composant devient vraiment riche, et alors uniquement pour lui.
- **Light DOM, pas de Shadow DOM** : une feuille CSS globale, thèmes par variables, export/capture faciles.
- Chaque composant capture une fois son **contenu source** (`_wfSrc`, slots, contenu par défaut) puis se re-rend depuis celui-ci ; `WF.source()` ré-émet la source des composants déjà rendus. C'est ce qui permet l'imbrication et le re-rendu sur changement d'attribut : ne pas casser ce mécanisme.
- L'API publique = noms de balises + attributs. Éviter les changements cassants ; sinon, les noter dans le README.
- `wf.js` se charge avec `defer` (les composants doivent être définis après l'analyse du document).

## Conventions des composants

- Un composant interactif (onglets, menus, accordéon, états) doit rester lisible **figé** : l'export PNG / PDF montre l'état initial.
- Les règles « petit écran » s'écrivent deux fois : `@media (max-width: 720px)` et `@container (max-width: 720px)` (pour `wf-device` et le PDF unique).

- Préfixe `wf-` = bibliothèque ; `app-` = composants de projet / exemples.
- Listes dans un attribut séparées par `|` ; `*` = actif/sélectionné ; `Libellé@lien` = entrée cliquable (`WF.item()`).
- Booléens = présence de l'attribut (`el.bool()`), `"false"` vaut faux.
- Toujours échapper les valeurs d'attributs injectées dans le HTML avec `WF.esc()`. Le contenu (`el.content`, `el.slotted()`) est du HTML voulu.
- Classes CSS internes préfixées `wf-` ; états en `is-*`.

## Ajouter une primitive

1. Dans `lib/wf.js`, section « Primitives » : `WF.define('wf-xxx', { description, attrs, slots, example, render, setup })`.
   `description`, `attrs` (avec description de chaque attribut) et `example` sont **obligatoires** : ils alimentent le catalogue et `wf-reference.md`.
2. Styles dans `lib/wf.css`, uniquement avec les variables du thème ; vérifier sketch **et** clean.
3. Si c'est un bloc : l'ajouter aux listes `display: block` et au rythme vertical en tête de `wf.css`.
4. `npm run check`, puis regarder les captures dans `.check/`.

## Vérifier

```bash
npm install
PW_CHANNEL=chrome npm run check     # ou : npx playwright install chromium && npm run check
npm test                            # tests sans navigateur
npm run serve                       # http://localhost:3000, rechargement automatique
npm run export -- examples/reservation -f png,pdf   # export dans export/ (ignoré par Git)
```

`npm run check` doit finir sans ✗ (aucune erreur console, aucun `.wf-broken`) et `npm test` sans échec. `check` régénère `wf-reference.md` et `wf-app.schema.json` : committer ces fichiers avec le changement (la CI échoue sinon).
Après une PR, vérifier que la CI est verte (`gh api repos/ismomh/wf/commits/<sha>/check-runs`) avant de fusionner.
`<wf-import>` exige un serveur HTTP : ne pas tester en `file://`.

## Git

- Une branche par changement, messages de commit en français à l'impératif (« Ajoute wf-stepper »).
- Mettre à jour `README.md` quand l'API publique change.
- Le site GitHub Pages est construit par `.github/workflows/pages.yml`, qui copie une liste fixe de fichiers et dossiers : y ajouter tout nouveau dossier à publier (ex. `assets/`).

## Release

Versions en semver, tag `vX.Y.Z` ; le CDN jsDelivr sert ensuite `https://cdn.jsdelivr.net/gh/ismomh/wf@X.Y.Z/lib/...`.
La publication est **automatique** : `.github/workflows/release.yml` crée le tag et la release dès qu'une version sans tag arrive sur `main`.

1. Sur une branche, mettre la nouvelle version dans `lib/wf.js` (`WF.version` et l'en-tête `/*!`), `lib/wf.css` (en-tête `/*!`), `package.json` et `package-lock.json`.
2. Remplacer `@<ancienne version>` par `@X.Y.Z` dans les liens CDN de la section « Démarrer » du `README.md` et de `start.html` (le badge de version se met à jour seul depuis la dernière release).
3. Écrire les notes dans `releases/vX.Y.Z.md` (nouveautés, extrait CDN, changements cassants, lien `compare/vA.B.C...vX.Y.Z`).
4. `npm run check` (régénère `wf-reference.md` et `wf-app.schema.json`, qui portent le numéro de version), committer, PR.
5. La fusion dans `main` publie la release. Le workflow vérifie d'abord que la version est partout la même et que les notes existent ; sinon il échoue sans rien publier. Vérifier ensuite son exécution (`gh api repos/ismomh/wf/actions/runs`) et la release (`gh api repos/ismomh/wf/releases/latest`).
   Une session Claude Code cloud ne peut pas créer de tag ni de release elle-même : c'est le workflow qui le fait.
   Si le secret `NPM_TOKEN` existe dans le dépôt, le même workflow publie aussi la version sur npm (`wf-wireframes`).
