# wf — instructions pour Claude

Bibliothèque de wireframes en HTML : **Web Components en vanilla JS, light DOM, sans dépendance ni build**.
Langue du projet : français (code commenté en français, libellés en français).

## Structure

- `lib/wf.js` — cœur (classe `WF.Element`, `WF.define`, `<wf-define>`, `<wf-import>`, `<wf-include>`, registre, `WF.reference()`) puis les primitives `wf-*`.
- `lib/wf.css` — thèmes : `:root` = clean (défaut), `[data-wf-theme~="sketch"]` (`~=` pour qu'un thème de projet puisse s'y combiner : `data-wf-theme="sketch marque"`). Les thèmes ne définissent **que des variables** `--wf-*`. Les thèmes de projet vivent dans la CSS du projet et se déclarent avec `<html data-wf-themes="…">`.
- `catalog.html` — catalogue généré à l'exécution depuis `WF.registry`.
- `export.html` — page du site documentant `npm run export` : la tenir à jour quand les options de `scripts/export.mjs` changent.
- `generate.html` — page du site documentant les écrans en JSON (`npm run generate`) : la tenir à jour avec `scripts/generate.mjs`.
- `wf-reference.md` — référence pour LLM, **générée** par `npm run check` (ne pas l'éditer à la main).
- `wf-app.schema.json` — JSON Schema du format « application en JSON », **généré** par `npm run check` depuis le registre (`scripts/schema.mjs`).
- `examples/reservation/` — projet d'exemple : composites déclaratifs (`components.html`), composants JS (`app.js`, `app.css`), deux écrans.
- `examples/json/` — la même application décrite en JSON (`app.json`) ; les pages sont **générées** (`npm run generate -- examples/json/app.json`) et committées : `npm run check` échoue si elles ne sont pas à jour.
- `scripts/check.mjs` — vérification Playwright.
- `scripts/generate.mjs` — génération des pages depuis un JSON (`npm run generate`).
- `scripts/export.mjs` — CLI d'export PNG / PDF (`npm run export`) ; `scripts/server.mjs` — serveur HTTP et lancement de Chromium partagés par les deux scripts.

## Décisions d'architecture (à respecter)

- **Pas de framework, pas de build, pas de dépendance d'exécution.** Lit ou autre seulement si un composant devient vraiment riche, et alors uniquement pour lui.
- **Light DOM, pas de Shadow DOM** : une feuille CSS globale, thèmes par variables, export/capture faciles.
- Chaque composant capture une fois son **contenu source** (`_wfSrc`, slots, contenu par défaut) puis se re-rend depuis celui-ci ; `WF.source()` ré-émet la source des composants déjà rendus. C'est ce qui permet l'imbrication et le re-rendu sur changement d'attribut : ne pas casser ce mécanisme.
- L'API publique = noms de balises + attributs. Éviter les changements cassants ; sinon, les noter dans le README.
- `wf.js` se charge avec `defer` (les composants doivent être définis après l'analyse du document).

## Conventions des composants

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
npm run serve                       # http://localhost:3000
npm run export -- examples/reservation -f png,pdf   # export dans export/ (ignoré par Git)
```

`npm run check` doit finir sans ✗ (aucune erreur console, aucun `.wf-broken`). Il régénère `wf-reference.md` : committer ce fichier avec le changement.
`<wf-import>` exige un serveur HTTP : ne pas tester en `file://`.

## Git

- Une branche par changement, messages de commit en français à l'impératif (« Ajoute wf-stepper »).
- Mettre à jour `README.md` quand l'API publique change.
- Le site GitHub Pages est construit par `.github/workflows/pages.yml`, qui copie une liste fixe de fichiers et dossiers : y ajouter tout nouveau dossier à publier (ex. `assets/`).

## Release

Versions en semver, tag `vX.Y.Z` ; le CDN jsDelivr sert ensuite `https://cdn.jsdelivr.net/gh/ismomh/wf@X.Y.Z/lib/...`.
La publication est **automatique** : `.github/workflows/release.yml` crée le tag et la release dès qu'une version sans tag arrive sur `main`.

1. Sur une branche, mettre la nouvelle version dans `lib/wf.js` (`WF.version` et l'en-tête `/*!`), `lib/wf.css` (en-tête `/*!`), `package.json` et `package-lock.json`.
2. Remplacer `@<ancienne version>` par `@X.Y.Z` dans les liens CDN de la section « Démarrer » du `README.md` (le badge de version se met à jour seul depuis la dernière release).
3. Écrire les notes dans `releases/vX.Y.Z.md` (nouveautés, extrait CDN, changements cassants, lien `compare/vA.B.C...vX.Y.Z`).
4. `npm run check` (régénère `wf-reference.md` et `wf-app.schema.json`, qui portent le numéro de version), committer, PR.
5. La fusion dans `main` publie la release. Le workflow vérifie d'abord que la version est partout la même et que les notes existent ; sinon il échoue sans rien publier. Vérifier ensuite son exécution (`gh api repos/ismomh/wf/actions/runs`) et la release (`gh api repos/ismomh/wf/releases/latest`).
   Une session Claude Code cloud ne peut pas créer de tag ni de release elle-même : c'est le workflow qui le fait.
