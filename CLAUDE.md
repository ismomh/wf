# wf — instructions pour Claude

Bibliothèque de wireframes en HTML : **Web Components en vanilla JS, light DOM, sans dépendance ni build**.
Langue du projet : français (code commenté en français, libellés en français).

## Structure

- `lib/wf.js` — cœur (classe `WF.Element`, `WF.define`, `<wf-define>`, `<wf-import>`, `<wf-include>`, registre, `WF.reference()`) puis les primitives `wf-*`.
- `lib/wf.css` — thèmes : `:root` = clean (défaut), `[data-wf-theme="sketch"]`. Les thèmes ne définissent **que des variables** `--wf-*`.
- `catalog.html` — catalogue généré à l'exécution depuis `WF.registry`.
- `wf-reference.md` — référence pour LLM, **générée** par `npm run check` (ne pas l'éditer à la main).
- `examples/reservation/` — projet d'exemple : composites déclaratifs (`components.html`), composants JS (`app.js`, `app.css`), deux écrans.
- `scripts/check.mjs` — vérification Playwright.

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
```

`npm run check` doit finir sans ✗ (aucune erreur console, aucun `.wf-broken`). Il régénère `wf-reference.md` : committer ce fichier avec le changement.
`<wf-import>` exige un serveur HTTP : ne pas tester en `file://`.

## Git

- Une branche par changement, messages de commit en français à l'impératif (« Ajoute wf-stepper »).
- Mettre à jour `README.md` quand l'API publique change, et la version dans `lib/wf.js`, `lib/wf.css`, `package.json` lors d'une release.
