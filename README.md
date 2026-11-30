<p align="center"><img src="assets/logo.svg" alt="Logo wf" width="96" height="96"></p>

# wf — wireframes en HTML

[![Démo](https://img.shields.io/badge/démo-GitHub%20Pages-2ea44f?logo=github)](https://ismomh.github.io/wf/)
[![Catalogue](https://img.shields.io/badge/catalogue-composants-blue)](https://ismomh.github.io/wf/catalog.html)
[![Version](https://img.shields.io/github/v/release/ismomh/wf?label=version)](https://github.com/ismomh/wf/releases/latest)
[![Licence MIT](https://img.shields.io/github/license/ismomh/wf)](LICENSE)
[![Web Components](https://img.shields.io/badge/Web%20Components-vanilla%20JS-f7df1e?logo=javascript&logoColor=black)](lib/wf.js)
[![Sans dépendance](https://img.shields.io/badge/dépendances-0-brightgreen)](package.json)
[![Sans build](https://img.shields.io/badge/build-aucun-brightgreen)](#démarrer)
[![jsDelivr](https://img.shields.io/badge/CDN-jsDelivr-e84d3d?logo=jsdelivr&logoColor=white)](#en-30-secondes-via-cdn)
[![Dernier commit](https://img.shields.io/github/last-commit/ismomh/wf)](https://github.com/ismomh/wf/commits)

**Démo :** https://ismomh.github.io/wf/ (catalogue : [catalog.html](https://ismomh.github.io/wf/catalog.html))

Bibliothèque de **Web Components en vanilla JS** (light DOM, sans dépendance, sans build) pour écrire des wireframes en HTML, les versionner dans Git et les faire générer par un LLM.

```
wf/
├── lib/wf.js              # cœur + primitives
├── lib/wf.css             # thèmes clean (défaut) et sketch
├── catalog.html           # catalogue généré depuis le registre
├── export.html            # documentation de l'export PNG / PDF (site)
├── generate.html          # documentation des écrans en JSON (site)
├── wf-app.schema.json     # schéma du format JSON (généré par npm run check)
├── wf-reference.md        # référence pour LLM (générée par npm run check)
├── scripts/check.mjs      # vérification Playwright : erreurs console, captures, référence
├── scripts/export.mjs     # CLI d'export PNG / PDF
├── scripts/generate.mjs   # génération des pages depuis un JSON
└── examples/reservation/  # projet d'exemple
    ├── components.html    # composites déclaratifs (<wf-define>)
    ├── app.js / app.css   # composants de projet en JS (app-*)
    ├── index.html         # écran liste
    └── reservation.html   # écran formulaire
```

## Démarrer

### En 30 secondes, via CDN

Copier ceci dans un fichier `maquette.html` et l'ouvrir dans le navigateur (double-clic, aucun serveur ni installation) :

```html
<!doctype html>
<html lang="fr" data-wf-theme="sketch">        <!-- ou clean -->
<meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/ismomh/wf@0.2.0/lib/wf.css">
<script src="https://cdn.jsdelivr.net/gh/ismomh/wf@0.2.0/lib/wf.js" defer></script>   <!-- defer est important -->

<wf-nav brand="Mon app" items="*Clients|Factures@factures.html"></wf-nav>
<wf-heading title="Clients"><wf-button primary icon="plus">Ajouter</wf-button></wf-heading>
<wf-table columns="Nom|Ville|Statut" rows="4" paged></wf-table>
<wf-note>Tri par nom par défaut.</wf-note>
<wf-toolbar></wf-toolbar>
```

`@0.2.0` fige la version (voir les [releases](https://github.com/ismomh/wf/releases)) ; `@0.2` suit automatiquement les correctifs 0.2.x, `@main` la toute dernière version du dépôt (mise en cache jusqu'à 12 h). Les fichiers sont autonomes : `wf.css` et `wf.js` suffisent.

### En local

Copier le dossier `lib/` dans le projet (ou cloner le dépôt) et pointer vers les fichiers locaux :

```html
<link rel="stylesheet" href="lib/wf.css">
<script src="lib/wf.js" defer></script>
```

Pour prévisualiser : `npm run serve` (ou Live Server dans VS Code), puis ouvrir `http://localhost:3000`.
Pour vérifier : `npm install` puis `PW_CHANNEL=chrome npm run check` (ou `npx playwright install chromium` une fois, puis `npm run check`).
Le HTTP est requis seulement pour `<wf-import>` et `<wf-include>` ; une page sans import s'ouvre aussi en `file://`.

## Conventions

| Besoin | Syntaxe |
|---|---|
| Liste dans un attribut | `options="A\|B\|C"` |
| Élément actif / sélectionné | `*B` |
| Entrée cliquable | `Libellé@page.html` |
| Booléen | présence de l'attribut : `required`, `primary`, `checked` |
| Libellé / corps | contenu entre les balises |
| Slot nommé | enfant avec `slot="actions"` |
| Lignes de tableau | une ligne de texte par rangée, cellules séparées par `\|` |
| Préfixes | `wf-` = bibliothèque, `app-` (ou autre) = projet |

## Composants réutilisables

### En HTML, sans JavaScript : `<wf-define>`

```html
<wf-define name="app-filter-bar" params="placeholder=Rechercher..., statuses"
           description="Barre de filtres d'une liste">
  <template>
    <wf-row>
      <wf-input type="search" placeholder="{{placeholder}}"></wf-input>
      <wf-select options="{{statuses}}"></wf-select>
      <wf-slot name="actions"><wf-button>Exporter</wf-button></wf-slot>  <!-- contenu de repli -->
    </wf-row>
  </template>
  <template data-example>                       <!-- optionnel : exemple pour le catalogue -->
    <app-filter-bar statuses="Tous|Actifs"></app-filter-bar>
  </template>
</wf-define>

<app-filter-bar statuses="Tous|En attente|Validé">
  <wf-button slot="actions" primary>Nouveau</wf-button>
</app-filter-bar>
```

- `{{param}}` est remplacé par la valeur de l'attribut (échappée), ou par la valeur par défaut de `params`.
- `<wf-slot>` reçoit le contenu par défaut ; `<wf-slot name="x">` reçoit les enfants `slot="x"`.
- Regroupez les définitions dans un fichier partagé chargé par `<wf-import src="components.html">`.

### En JavaScript : `WF.define()`

Pour un composite qui a besoin de logique, ou pour une **nouvelle primitive** :

```js
WF.define('app-stepper', {
  description: "Indicateur d'étapes",
  attrs: { steps: 'Étapes : A|B|C', current: "Numéro de l'étape en cours" },
  slots: {},                                      // optionnel
  example: '<app-stepper steps="A|B|C" current="2"></app-stepper>',
  render: (el) => `<ol class="app-stepper">${el.list('steps').map((s) => `<li>${WF.esc(s)}</li>`).join('')}</ol>`,
  setup: (el) => { /* optionnel : interactions après rendu */ },
});
```

Dans `render(el)` : `el.attr(nom, défaut)`, `el.bool(nom)`, `el.num(nom, défaut)`, `el.list(nom)`, `el.content` (contenu par défaut), `el.slotted(nom)`.
Utilitaires : `WF.esc()`, `WF.icon(nom)`, `WF.item('*Libellé@lien')`.

Stylez vos composants avec les **variables du thème** (`--wf-line`, `--wf-primary`, `--wf-radius`…) : ils fonctionneront dans sketch comme dans clean.

### Layout de l'application : `<wf-layout>` + `<wf-sidebar>`

Le layout commun (menu latéral, barre du haut) s'écrit **une fois** dans un composite, que chaque écran réutilise :

```html
<!-- components.html, chargé par chaque écran avec <wf-import src="components.html"> -->
<wf-define name="app-shell" params="active, crumbs">
  <template>
    <wf-layout>
      <wf-sidebar slot="sidebar" brand="Réservations" icon="building" active="{{active}}"
                  items="# Réservations|[home]Tableau de bord@index.html|[calendar]Planning@planning.html|# Administration|[settings]Paramètres">
        <wf-button ghost icon="logout">Déconnexion</wf-button>
      </wf-sidebar>
      <wf-nav slot="header" user="M. Diallo"><wf-button ghost icon="bell"></wf-button></wf-nav>
      <wf-breadcrumb items="{{crumbs}}"></wf-breadcrumb>
      <wf-slot></wf-slot>
    </wf-layout>
  </template>
</wf-define>

<!-- un écran -->
<app-shell active="Planning" crumbs="Accueil@index.html|Planning">
  <wf-heading title="Planning"></wf-heading>
  …
</app-shell>
```

- `<wf-layout>` : slots `header`, `sidebar`, `footer` ; le reste est le contenu. Attributs `sidebar-width` (px, défaut 240), `side="right"`, `full-header` (barre du haut au-dessus du menu), `height` (hauteur minimale, défaut 560). Sur écran étroit, le menu passe au-dessus du contenu.
- `<wf-sidebar>` : `items` avec `# Groupe` pour un titre de groupe, `[icône]` devant le libellé, `*` ou `active="…"` pour l'entrée active ; `brand`, `icon`, `user` ; `collapsed` pour un menu replié (icônes seules). Le contenu se place en bas du menu.

Exemple complet : `app-shell` dans `examples/reservation/components.html`.

### Icônes

`WF.icons.monicone = '<path d="..."/>'` (viewBox 24×24, trait), puis `<wf-icon name="monicone">` ou `icon="monicone"`.

## Catalogue et référence pour LLM

Chaque composant déclaré (bibliothèque, `<wf-define>` ou `WF.define()`) s'inscrit dans `WF.registry`.

- `catalog.html` liste tous les composants avec attributs, rendu et code ;
- `WF.reference()` produit `wf-reference.md` (bouton dans le catalogue) : donnez ce fichier à un LLM pour qu'il écrive des maquettes avec **vos** composants.

## Écrans en JSON

Toute une application dans un fichier `app.json` (layout, menu, écrans), puis `npm run generate -- app.json` génère `layout.html` et une page par écran ([documentation complète](https://ismomh.github.io/wf/generate.html), exemple : [`examples/json/app.json`](examples/json/app.json)).

```json
{
  "$schema": "https://ismomh.github.io/wf/wf-app.schema.json",
  "app": { "name": "Mon app", "icon": "home", "theme": "sketch", "user": "A. Ndiaye" },
  "screens": [
    { "file": "index.html", "title": "Clients", "icon": "user", "group": "Gestion", "content": [
      { "heading": { "title": "Clients", "content": [{ "button": { "primary": true, "content": "Ajouter" } }] } },
      { "table": { "columns": ["Nom", "Ville"], "content": [["Awa Diop", "Dakar"]] } }
    ] }
  ]
}
```

- Un nœud = une chaîne (HTML) ou un objet à **une seule clé**, le nom du composant (`wf-` optionnel ; composants de projet `app-*` acceptés) ; ses attributs, plus `content` (enfants) et `slots`.
- `true` = attribut booléen, liste = valeurs jointes par `|`, liste dans `content` = ligne de tableau.
- Le menu latéral est construit depuis les écrans (`icon`, `group`, `label`, `menu: false`) et `app.menu` ; l'entrée active et le fil d'Ariane (`crumbs`) sont posés sur chaque page.
- `wf-app.schema.json` donne la complétion dans l'éditeur ; le générateur signale composants, attributs et liens inconnus (code 1), et n'écrase jamais une page écrite à la main (sauf `--force`).
- `app.lib` : `"cdn"` par défaut (jsDelivr, version courante de wf) ou un chemin vers `lib/`.

## Export PNG / PDF

Pour partager une maquette ou l'insérer dans un document ([documentation complète](https://ismomh.github.io/wf/export.html)). Prérequis : `npm install` et un Chromium (comme pour `npm run check`).

```bash
npm run export -- examples/reservation                                      # toutes les pages du dossier, en PNG
npm run export -- examples/reservation/index.html -f png,pdf -t sketch,clean
npm run export -- maquette.html -f pdf --paper a4 --landscape --no-notes
npm run export -- examples -f pdf --base-url https://ismomh.github.io/wf/  # PDF aux liens cliquables
npm run export -- examples/reservation -f pdf --single                      # un seul PDF navigable
```

| Option | Rôle | Défaut |
|---|---|---|
| `-f, --format` | `png`, `pdf` ou `png,pdf` | `png` |
| `-t, --theme` | `sketch`, `clean`, un [thème du projet](#thème-dun-projet), ou plusieurs séparés par des virgules (un fichier par thème, suffixé `-sketch`, `-clean`…) | thème de la page |
| `-o, --out` | dossier de sortie (arborescence des pages conservée) | `export/` |
| `-w, --width` | largeur de la fenêtre, en px | `1280` |
| `-s, --scale` | densité des PNG | `2` |
| `--paper` | PDF paginé (`a4`, `a3`, `letter`…) au lieu d'une seule page à la taille du contenu | — |
| `--landscape` | PDF paginé en paysage | — |
| `--single` | un seul PDF pour toutes les pages : une page PDF par écran, signets, liens entre écrans cliquables dans le PDF | un PDF par page |
| `--name` | nom du PDF unique (`--single`) | `maquette` |
| `--base-url` | PDF : les liens vers les pages de la maquette pointent vers cette adresse (ex. le site GitHub Pages) | liens retirés |
| `--no-notes` | masque les `<wf-note>` | notes affichées |
| `--toolbar` | garde la barre `<wf-toolbar>` | masquée |

Les pages sont servies en HTTP depuis le dossier courant (donc `<wf-import>` fonctionne) ; on peut aussi passer une URL. Dans les PDF, les liens externes restent cliquables. Ceux vers les pages de la maquette deviennent des liens internes avec `--single` (un clic saute à la page de l'écran) ; sinon, ou pour les pages non exportées, ils pointent vers `--base-url` ou sont retirés (le serveur local de l'export n'existe plus ensuite). Avec `--single`, les signets du PDF reprennent les titres des écrans. Un dossier exporte ses pages `.html` en ignorant les fragments sans `<html>` (ceux chargés par `<wf-import>`). La commande sort en erreur (code 1) si une page a une erreur JavaScript ou un composant `.wf-broken`, sans empêcher l'export.
Depuis un autre projet : `node chemin/vers/wf/scripts/export.mjs mes-pages/` (ou `npm link` dans `wf`, puis `wf-export mes-pages/`).

## Thèmes

Choix par page : `<html data-wf-theme="sketch">` (ou `clean`, par défaut). Le lecteur peut changer via `<wf-toolbar>` (mémorisé dans le navigateur).

### Thème d'un projet

Un thème n'est qu'un jeu de variables `--wf-*` (liste en tête de `lib/wf.css`) : un projet définit le sien dans sa propre CSS, sans toucher à la bibliothèque. Les variables non redéfinies gardent leur valeur clean.

```css
/* app.css, chargé après wf.css */
[data-wf-theme~="marque"] {
  --wf-primary: #0f766e; --wf-primary-fg: #fff;
  --wf-font: "Inter", system-ui, sans-serif;
  --wf-radius: 4px; --wf-radius-sm: 3px;
}
```

```html
<html lang="fr" data-wf-theme="marque" data-wf-themes="marque|sketch marque">
```

- `data-wf-theme` choisit le thème de la page ; `data-wf-themes` déclare les thèmes du projet, proposés en plus de sketch et clean dans `<wf-toolbar>` (ou `<wf-toolbar themes="clean|marque">` pour choisir la liste exacte).
- **Partir de sketch** : `data-wf-theme="sketch marque"` applique sketch puis les surcharges de `marque` (d'où le sélecteur `~=`, qui reconnaît un mot parmi plusieurs).
- Export : `npm run export -- page.html -t "marque,sketch marque"`.

Exemple complet : thème `marque` de `examples/reservation/app.css`.

## Fonctionnement (à savoir)

- **Light DOM** : pas de Shadow DOM, donc une seule feuille CSS globale, export et capture faciles.
- Chaque composant mémorise son **contenu source** et se re-rend depuis celui-ci : on peut imbriquer librement composites et primitives, et changer un attribut à chaud.
- `WF.ready()` est résolu quand tous les imports sont chargés (utile pour des scripts de page).
- Limites v0.1 : pas de `|` dans le texte d'une option ; `<wf-import>` n'exécute pas de `<script>` (mettez le JS dans un fichier .js).

## Licence

MIT
