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

## Démarrer

Trois façons de commencer, de la plus rapide à la plus complète (aussi sur le site : [Démarrer](https://ismomh.github.io/wf/start.html)) :

| | Pour | Il faut |
|---|---|---|
| [En 30 secondes, via CDN](#en-30-secondes-via-cdn) | essayer, une page isolée | un navigateur |
| [Un projet avec l'éditeur](#un-projet-avec-léditeur) | plusieurs écrans, layout commun, éditeur visuel | Node.js 20+ |
| [Avec Claude Code](#avec-claude-code) | décrire les écrans, laisser Claude écrire la maquette | Node.js 20+, Claude Code |

### En 30 secondes, via CDN

Copier ceci dans un fichier `maquette.html` et l'ouvrir dans le navigateur (double-clic, aucun serveur ni installation) :

```html
<!doctype html>
<html lang="fr" data-wf-theme="sketch">        <!-- ou clean -->
<meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/ismomh/wf@0.11.1/lib/wf.css">
<script src="https://cdn.jsdelivr.net/gh/ismomh/wf@0.11.1/lib/wf.js" defer></script>   <!-- defer est important -->

<wf-nav brand="Mon app" items="*Clients|Factures@factures.html"></wf-nav>
<wf-heading title="Clients"><wf-button primary icon="plus">Ajouter</wf-button></wf-heading>
<wf-table columns="Nom|Ville|Statut" rows="4" paged></wf-table>
<wf-note>Tri par nom par défaut.</wf-note>
<wf-toolbar></wf-toolbar>
```

`@0.11.1` fige la version (voir les [releases](https://github.com/ismomh/wf/releases)) ; `@0.11` suit automatiquement les correctifs 0.11.x, `@main` la toute dernière version du dépôt (mise en cache jusqu'à 12 h). Les fichiers sont autonomes : `wf.css` et `wf.js` suffisent (pour travailler hors ligne, copiez le dossier `lib/` et pointez vers `lib/wf.css` et `lib/wf.js`).

Ensuite, piochez dans le [catalogue](https://ismomh.github.io/wf/catalog.html) : chaque composant a son exemple à copier.

### Un projet avec l'éditeur

```bash
npm install -g github:ismomh/wf   # installe la commande wf depuis GitHub (une fois)
wf init mes-maquettes             # app.json, theme.css, deux écrans d'exemple, skill Claude Code
cd mes-maquettes
wf edit --open                    # éditeur visuel dans le navigateur
```

- Les écrans sont décrits dans `app.json` ([Écrans en JSON](#écrans-en-json)) ; `wf edit` les affiche et permet de les modifier **visuellement** : un clic sur un composant dans l'aperçu ouvre ses propriétés, la mini-barre ajoute, déplace, duplique ou regroupe, et le JSON est mis à jour (Ctrl+S enregistre et régénère les pages).
- Sans éditeur : `wf serve` (aperçu avec rechargement automatique) et `wf generate app.json --watch`.
- Sans installation : `npx --package github:ismomh/wf wf init mes-maquettes` ; version précise : `npm install -g github:ismomh/wf#v0.11.1`.
- `wf init --no-skill` pour ne pas créer le skill Claude Code.

### Avec Claude Code

`wf init` ajoute au projet un skill Claude Code (`.claude/skills/wf/` : référence des composants et façon de travailler avec wf) ; dans un projet existant, `wf skill`.

```bash
cd mes-maquettes
wf serve &          # aperçu avec rechargement automatique
claude
> Ajoute un écran « Factures » : filtres, tableau paginé, et une modale de création.
```

Claude modifie `app.json`, régénère les pages, et le navigateur se recharge. Détails : [Assistant IA](#assistant-ia--skill-claude-code-ou-mcp).

## Éditeur dans le navigateur : `wf edit`

```bash
cd mes-maquettes
wf edit --open        # http://localhost:3100/__wf/editor/
```

**Édition visuelle**
- **Sélection aperçu ↔ code** : un clic sur un composant dans l'aperçu sélectionne sa balise dans le code ; le composant sous le curseur est encadré dans l'aperçu. Le bouton « ⌖ Sélection » repasse en mode interaction pour tester les clics du prototype (la sélection en cours est alors effacée).
- **Inspecteur** : attributs du composant sélectionné avec leur description, cases à cocher pour les attributs présents, listes pour les variantes ; chaque modification réécrit la balise. Les champs de lien (`href`, `src`) proposent les pages du projet (chemin relatif), toute autre valeur restant possible.
- **Actions sur un bloc** : monter, descendre, dupliquer, supprimer, envelopper dans une carte, **annoter** (pastille numérotée + ligne dans `wf-specs`) ; au clavier dans l'aperçu : Alt+↑/↓, Ctrl+D, Suppr.
- **Ajouter à un endroit précis** : au-dessus du composant sélectionné, une mini-barre propose « + avant », « + dedans » (pour les conteneurs : carte, colonne, onglet, layout…) et « + après » ; un sélecteur avec aperçu s'ouvre (filtre, ↑ ↓, Entrée). La même barre permet de **dupliquer** (⧉) ou supprimer (✕) le bloc, et « ↥ » sélectionne le bloc parent. Les mêmes actions sont dans l'inspecteur.
- **Regrouper** : Maj+clic sélectionne une suite de blocs voisins, Ctrl+clic en ajoute ou en retire un ; « ▣ Envelopper » les place dans une rangée, des colonnes (une par élément), une colonne, une carte, des onglets, un accordéon (une section par élément) ou une seule section repliable, des états ou une annotation. « ⊟ Dégrouper » retire un conteneur en gardant son contenu.
- **▦ Repères** : contours et étiquettes des rangées, grilles et colonnes (« colonnes 3 », « col ×2 »), colonnes vides visibles pour y déposer des composants ; « + colonne » sur une grille, ← → pour réordonner les colonnes.
- **✎ Notes** : affiche ou masque les annotations (`wf-note`, pastilles de `wf-marker`, `wf-specs`) dans l'aperçu ; même préférence que la case « Notes » de `<wf-toolbar>`, mémorisée.
- **Glisser-déposer dans l'aperçu** : déplacer un bloc avec sa poignée ⠿ (ou en le faisant glisser une fois sélectionné), et déposer un composant de la palette ; le repère indique la place : avant, après, ou **dedans** (au centre d'un conteneur).
- **Palette de composants** (wf et projet), filtrable avec Ctrl+K : un clic insère au curseur, le bouton 👁 montre l'**aperçu du composant** (rendu avec les styles et le thème du projet, code, insérer, copier).

**Code**
- Coloration et complétion des balises `wf-*` et de leurs attributs (CodeMirror), et des **noms de pages** après `href="`, `src="` ou un `@` dans une liste (aussi dans `app.json`) ; **vérification** soulignée : composant ou attribut inconnu, lien vers une page absente, composant en erreur dans l'aperçu (F8 ou clic dans la barre d'état : problème suivant).
- **Aperçu en direct** à chaque frappe, sans enregistrer ; thème et appareil (mobile, tablette, bureau, rendus à leur vraie largeur).
- **JSON / YAML** : aperçu en direct (génération en mémoire), complétion des composants et de leurs attributs dans `app.json`, erreurs de syntaxe soulignées ; Ctrl+S enregistre et régénère les pages.
- **Édition visuelle d'un `app.json`** : sélection, inspecteur, mini-barre, glisser-déposer et regroupement fonctionnent aussi sur les écrans générés, et chaque modification est **écrite dans le JSON** (les nœuds non modifiés gardent leur forme). Ouvrir une page générée ouvre son JSON source sur cet écran (« Voir le HTML généré » reste possible). YAML : aperçu seulement.

**Fichiers**
- **Onglets**, renommer, supprimer, **recherche dans tout le projet** (Ctrl+Maj+F), nouvel écran depuis un modèle (vide, liste, formulaire, détail, tableau de bord).
- **Arborescence** repliable (état mémorisé), dossiers vides visibles. **« + Fichier »** : page HTML (depuis un modèle, avec l'en-tête et le layout d'une page du même dossier), fragment de composites `<wf-define>`, CSS, JS, `app.json` / `app.yaml`, Markdown, dans le dossier choisi ; **« + Dossier »**, et au survol d'un dossier : « + » (fichier dedans), « 📁+ » (sous-dossier), renommer, supprimer (confirmation avec le nombre de fichiers).
- **Glisser-déposer** un fichier ou un dossier sur un dossier (ou sur l'en-tête « Fichiers » pour la racine) pour le déplacer ; les onglets ouverts suivent, et une alerte signale les fichiers qui mentionnaient l'ancien nom (liens à vérifier).
- **Enregistrement automatique** toutes les 10 secondes, activé par défaut (« ⟳ Auto » pour le couper, réglage mémorisé) ; un JSON invalide n'est pas enregistré automatiquement.
- **Brouillon automatique** dans le navigateur (proposé à la réouverture) et **alerte si un fichier ouvert change sur le disque** (Git, Claude, autre éditeur) : rechargé s'il n'a pas de modification, sinon vous choisissez.

**Sorties**
- **Exporter** : PNG ou PDF de la page, PDF unique du dossier (Playwright requis).
- **📱 Voir sur un téléphone** : QR code vers la page, servie en lecture seule sur le réseau local avec un jeton dans l'adresse, jusqu'à « Arrêter le partage ».

**Disposition** : les séparateurs entre les panneaux se glissent pour les redimensionner (double-clic : taille par défaut) ; les boutons « ☰ Panneau », « Code » et « Aperçu » masquent ou affichent chaque zone. La disposition est mémorisée.

Raccourcis : Ctrl+S enregistrer, Ctrl+Entrée rafraîchir l'aperçu, Ctrl+K palette, Ctrl+Maj+F recherche, F8 problème suivant, Ctrl+B panneau latéral.

L'éditeur n'écoute que sur `127.0.0.1` ; ses accès aux fichiers passent par un jeton propre à chaque lancement et restent limités au dossier du projet. Le partage sur téléphone, seule exception, ne démarre que sur demande et ne sert que les fichiers, en lecture. CodeMirror (et le générateur de QR code `uqr`) sont des dépendances **optionnelles de l'outil** (installées avec wf, servies en local) : sans lui, l'éditeur passe à une zone de texte simple. La bibliothèque `wf.js` reste sans aucune dépendance.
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
| Lignes de tableau | une ligne de texte par rangée, cellules séparées par `\|` ; `*` en tête de ligne = rangée sélectionnée (`wf-table`, `wf-list`) |
| Caractère spécial en texte | `\|`, `\@`, `\*` (dans les listes et les contenus) : `options="Achats \| Ventes"`, `Contact \@ moi@contact.html` |
| Rangée de tableau cliquable | `<wf-table href="fiche.html">` (toutes les rangées) ou `link="1"` (cellules `Libellé@lien` de la colonne 1) ; au clavier : lien de la cellule, ou rangée atteinte par Tab puis Entrée |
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
WF.define('app-tags', {
  description: "Liste d'étiquettes",
  attrs: { tags: 'Étiquettes : A|B|C', max: 'Nombre maximum affiché' },
  slots: {},                                      // optionnel
  example: '<app-tags tags="Urgent|Client|2026"></app-tags>',
  render: (el) => `<ul class="app-tags">${el.list('tags').slice(0, el.num('max', 99)).map((t) => `<li>${WF.esc(t)}</li>`).join('')}</ul>`,
  setup: (el) => { /* optionnel : interactions après rendu */ },
});
```

Dans `render(el)` : `el.attr(nom, défaut)`, `el.bool(nom)`, `el.num(nom, défaut)`, `el.list(nom)`, `el.content` (contenu par défaut), `el.slotted(nom)`.
Utilitaires : `WF.esc()`, `WF.icon(nom)`, `WF.item('*Libellé@lien')`, `WF.list('A|B')`, `WF.unesc('A \\| B')` (retire les échappements `\|`, `\@`, `\*`).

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
- `<wf-sidebar>` : `items` avec `# Groupe` pour un titre de groupe, `[icône]` devant le libellé, `*` ou `active="…"` pour l'entrée active (`aria-current="page"`), `{n}` en fin d'entrée pour un compteur discret, `{!n}` pour une pastille d'accent, `{!}` pour un point seul (`\{` : accolade dans un libellé) ; `brand`, `icon`, `user` ; `collapsed` pour un menu replié (icônes seules, nom en info-bulle et en `aria-label`). Le contenu se place en bas du menu.
- Menu repliable : `collapsible` ajoute en bas un bouton « Replier le panneau » (raccourci Cmd/Ctrl+\\) ; replié, seules les icônes restent, la pastille d'accent devient un point sur l'icône. `remember="clé"` mémorise l'état dans `localStorage` (clé `wf-sidebar:<clé>`, valeur `1` replié, `0` déplié), repris à chaque rendu : il l'emporte sur `collapsed`. Chaque repli émet `wf-toggle` (`event.detail.collapsed`) ; `WF.toggleSidebar(el, replié?)` replie par script. Sur écran étroit, le menu passe au-dessus du contenu et le bouton disparaît.

```html
<wf-sidebar slot="sidebar" brand="Studio" icon="grid" collapsible remember="studio"
            items="# Projet|[grid]Vue d'ensemble@#/|[list-check]Besoin@#/besoin{12}|# Travail|*[inbox]Propositions@#/propositions{!1}|[git-branch]Brouillon@#/brouillon{3 étapes}"></wf-sidebar>
```

Exemple complet : `app-shell` dans `examples/reservation/components.html`.

### Choix exclusifs : onglets et contrôle segmenté

```html
<!-- Onglets présentés en contrôle segmenté (panneaux) -->
<wf-tabs segmented label="Vue">
  <wf-tab label="Ce que verra l'utilisateur" active>…</wf-tab>
  <wf-tab label="Modèle">…</wf-tab>
</wf-tabs>

<!-- Contrôle segmenté sans panneau : mode, vue, décision. Sans *, rien n'est choisi (décision à prendre) -->
<wf-segmented label="Mode" items="*Discuter|Proposer"></wf-segmented>
<wf-segmented label="Commentaire obligatoire si le motif est « Autre »" items="Garder|Écarter"></wf-segmented>

<!-- Case à cocher avec une description -->
<wf-checkbox label="Exiger le motif pour rejeter" hint="Transition Rejeter : Soumise → Rejetée" checked></wf-checkbox>
```

- `wf-tabs` : `role="tablist"`, `aria-selected`, `aria-controls` ; flèches, Début et Fin du clavier ; `label` nomme la liste, `segmented` la présente en pastilles sur un fond. Émet `wf-change` (`detail.index`, `detail.value`) quand l'utilisateur change d'onglet.
- `wf-segmented` : groupe radio accessible (`role="radiogroup"`, `aria-checked`, flèches du clavier) ; `items` (`[icône]Libellé`, `*` = choisie) ou `value="Libellé"` ; `label` (nom du groupe), `disabled`, `block` (pleine largeur). Émet `wf-change` (`detail.index`, `detail.value`) à chaque choix.

### Formulaires et listes : états

```html
<!-- Lecture seule (cadre en tirets, cadenas) et désactivé (grisé, hachuré), visibles dans tous les thèmes -->
<wf-input label="Numéro" value="RES-0042" readonly></wf-input>
<wf-input label="Salle" value="A1" disabled></wf-input>
<wf-radio label="Salle" options="*A1|B2" disabled></wf-radio>
<wf-input label="Début" type="datetime-local"></wf-input>
<wf-input label="Pièce jointe" type="file" value="devis.pdf"></wf-input>

<!-- Rangée sélectionnée (*) et rangées cliquables : href pour toutes, link="1" pour un lien par rangée -->
<wf-table columns="Réservation|Salle" link="1">
  RES-0041@reservation.html | A1
  *RES-0042@reservation.html | B2 \| B3
</wf-table>
<wf-list>
  *Awa Diop | sélectionnée
  Koffi Mensah
</wf-list>
```

- Accessibilité : avec `selectable`, la case d'en-tête s'appelle « Tout sélectionner » et chaque case de rangée « Sélectionner la ligne » suivi du texte de sa première cellule (son numéro si la cellule n'a pas de texte) ; avec `paged`, les boutons ‹ et › s'appellent « Page précédente » et « Page suivante », la page courante porte `aria-current="page"`. L'élément sélectionné d'un `wf-list` porte `aria-current="true"`.

### Outils de maquettage

```html
<!-- Prototype cliquable : la modale (ou le panneau wf-drawer) s'ouvre au clic, se ferme par ×, Échap, le fond ou [closes] -->
<wf-button primary opens="confirmation">Valider</wf-button>
<wf-modal id="confirmation" title="Réservation envoyée" closed>…<wf-button slot="actions" closes>Fermer</wf-button></wf-modal>

<!-- Annotations numérotées, détaillées dans un panneau ; masquées avec les notes -->
<wf-marker n="1"><wf-input type="search" placeholder="Rechercher…"></wf-input></wf-marker>
<wf-specs>
  Recherche | Plein texte, déclenchée après 3 caractères.
</wf-specs>

<!-- États d'un même bloc, avec un sélecteur (export --all-states : tous l'un sous l'autre) -->
<wf-states>
  <wf-state label="Rempli" active><wf-table columns="Date|Salle" rows="3"></wf-table></wf-state>
  <wf-state label="Vide"><wf-empty title="Aucune réservation"></wf-empty></wf-state>
</wf-states>

<!-- Petit écran : le contenu prend la mise en page mobile (requêtes de conteneur) -->
<wf-device type="mobile">…</wf-device>

<!-- Carte des écrans : une ligne par lien -->
<wf-flow>
  Tableau de bord@index.html > Nouvelle réservation@reservation.html : + Réserver
</wf-flow>

<!-- Diagramme d'états : *Nom = boîte mise en avant, +Nom = proposée, !Nom = état final ; => flèche mise en avant, ~> proposée -->
<wf-flow>
  Brouillon > *Soumise : soumettre
  Soumise => Validée : valider
  Soumise ~> +Rejetée : rejeter
  !Validée
  !Rejetée
</wf-flow>

<!-- Colonnes dans une rangée : valign="start" les aligne en haut (défaut : en bas, pour les barres de filtres) -->
<wf-row valign="start">
  <wf-col span="8">…</wf-col>
  <wf-col span="4">…</wf-col>
</wf-row>
```

Graphiques : `wf-chart` (barres, courbe, secteurs) dessine en SVG, sans dépendance, les données de son contenu (une ligne par catégorie, une valeur par série) :

```html
<wf-chart kind="bar" stacked series="Congé annuel|Maladie" label="Jours pris par année" values>
  2026 | 6 | 0
  2027 | 5 | 3
</wf-chart>
```

Couleurs des séries dans l'ordre (`--wf-chart-1` à `--wf-chart-6`, redéfinissables par un thème), légende dès deux séries, infobulle par barre, part ou point ; sans contenu, données fictives.

Calendrier : `wf-calendar` place des éléments sur des jours (vues `month`, `week`, `list`) ; avec `lanes`, il devient un planning (une rangée par ligne, les jours en colonnes) :

```html
<wf-calendar view="week" date="2027-01-04" today="2027-01-04" lanes="Baobab|Teranga" series="Soumise|Validée">
  2027-01-05T10:00 | 2027-01-05T11:00 | Point projet SI@#point-projet | Baobab | Soumise
  2027-01-07 | 2027-01-08 | Séminaire | Teranga | Validée
</wf-calendar>
```

Une ligne par élément, « début | fin | libellé [| ligne] [| série] » (dates `AAAA-MM-JJ` ou `AAAA-MM-JJTHH:MM` en heure locale ; fin d'une date incluse, fin d'une date-heure exclue) ; couleurs dans l'ordre de `series` ; un élément hors de la période ou une date illisible est signalé (`.wf-broken`).

Assistant : `wf-wizard` présente ses `wf-step` une à une (indicateur d'étapes cliquable, Précédent / Suivant) ; à la dernière étape, les boutons du slot `actions` remplacent Suivant :

```html
<wf-wizard current="1" label="Nouvelle demande">
  <wf-step label="Besoin"><wf-input label="Objet" required></wf-input></wf-step>
  <wf-step label="Devis" optional><wf-input type="file" label="Devis"></wf-input></wf-step>
  <wf-step label="Récapitulatif"><wf-placeholder kind="text"></wf-placeholder></wf-step>
  <wf-button slot="actions" primary>Soumettre</wf-button>
</wf-wizard>
```

Autres composants : `wf-stepper`, `wf-dropdown`, `wf-drawer`, `wf-toast`, `wf-avatar`, `wf-list`, `wf-accordion`, `wf-progress`, `wf-timeline`, `wf-empty` — tous dans le [catalogue](https://ismomh.github.io/wf/catalog.html).

### Icônes

`WF.icons.monicone = '<path d="..."/>'` (viewBox 24×24, trait), puis `<wf-icon name="monicone">` ou `icon="monicone"`.

Icônes de navigation ajoutées en 0.11.0 : `grid`, `list-check`, `box`, `monitor`, `shield`, `message`, `git-branch`, `sidebar` (liste complète dans le catalogue).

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

- Un nœud = une chaîne (HTML) ou un objet à **une seule clé**, le nom du composant (`wf-` optionnel ; composants de projet `app-*` acceptés, ainsi que les composants d'un [vocabulaire d'extension](#vocabulaire-dextension)) ; ses attributs, plus `content` (enfants) et `slots`.
- `true` = attribut booléen, liste = valeurs jointes par `|`, liste dans `content` = ligne de tableau.
- Le menu latéral est construit depuis les écrans (`icon`, `group`, `label`, `menu: false`) et `app.menu` ; l'entrée active et le fil d'Ariane (`crumbs`) sont posés sur chaque page.
- `wf-app.schema.json` donne la complétion dans l'éditeur ; le générateur signale composants, attributs, liens et icônes inconnus (code 1), et n'écrase jamais une page écrite à la main (sauf `--force`).
- Icônes : la liste des icônes de la bibliothèque est exportée dans `wf-app.schema.json` (`$defs.icons`). Un projet qui ajoute les siennes (`WF.icons.nom = …` dans ses `scripts`) les déclare dans `app.icons` ; sans cette liste, le contrôle des icônes est omis pour un projet qui charge des scripts.
- Les libellés du menu et les titres de la carte des écrans sont échappés (`\|`, `\@`, `\*`) : ils peuvent contenir `|` ou `@`.
- `app.lib` : `"cdn"` par défaut (jsDelivr, version courante de wf) ou un chemin vers `lib/`.
- **Carte des écrans** : `flow.html` est générée avec les liens entre écrans (boutons, liens, listes) et ajoutée au menu ; `"flow": false` dans `app` pour s'en passer.
- `--watch` régénère à chaque modification ; `app.yaml` est aussi accepté (paquet `yaml`, installé avec wf).

### Vocabulaire d'extension

Une plateforme qui reprend le format JSON de wf pour ses propres écrans (ex. [defar](https://github.com/ismomh/defar) : champ relié à un modèle de données, actions de boutons, rôles…) **déclare ses ajouts** dans la rubrique `extensions` de `app.json` (objet, fichier JSON relatif à `app.json`, ou liste des deux, fusionnés dans l'ordre). Seuls les attributs et composants déclarés sont acceptés ; wf les garde dans le JSON, rend les composants d'extension par leur **repli**, et l'éditeur visuel les conserve sans perte. Exemple complet : [`examples/json/plateforme/`](examples/json/plateforme/) (vocabulaire [`defar.extensions.json`](examples/json/plateforme/defar.extensions.json), écrans de defar repris tels quels).

```json
{
  "extensions": {
    "name": "defar",
    "$defs": { "chemin": { "type": "string", "pattern": "^[a-z][A-Za-z0-9]*(\\.[a-z][A-Za-z0-9]*)*$" } },
    "attributes": {
      "*": { "roles": { "type": "array", "items": { "type": "string" } } },
      "button": { "transition": { "type": "string" }, "operation": { "enum": ["create", "save", "delete"] } },
      "table": { "bind": { "type": "array", "items": { "$ref": "#/$defs/chemin" } } }
    },
    "components": {
      "field": {
        "description": "Champ relié à un attribut du modèle",
        "attributes": { "bind": { "$ref": "#/$defs/chemin" }, "label": { "type": "string" }, "hint": { "type": "string" } },
        "required": ["bind"],
        "render": { "as": ["{bind.as}", "input"], "attributes": { "label": ["{label}", "{bind|label}"], "required": "{bind.required}", "hint": "{hint}" } }
      }
    },
    "render": { "table": { "columns": "{bind|label}" } },
    "lookup": { "bind": { "salle": { "label": "Salle", "required": true, "as": "select" } } }
  },
  "app": { "name": "Salles" },
  "screens": [{ "file": "index.html", "title": "Réservation", "content": [
    { "field": { "bind": "salle" } },
    { "button": { "primary": true, "content": "Valider", "transition": "valider", "roles": ["gestionnaire"] } }
  ] }]
}
```

| Rubrique | Rôle |
|---|---|
| `attributes` | attributs ajoutés aux composants de wf : `"*"` (tous les composants de wf et d'extension) ou un composant (`button`, `wf-table`…) → nom → **JSON Schema** de la valeur. Interdits : les attributs déjà définis par wf, les attributs HTML globaux, `content`, `slots`. |
| `components` | composants ajoutés (nom sans `wf-`, différent des composants de wf) : `description`, `attributes` (nom → JSON Schema), `required`, `render` (repli). Ils acceptent aussi `content`, `slots` et les attributs HTML globaux. |
| `render` (composant) | `as` : composant de repli (`input`, `select`, `wf-table`, `app-x`… ; défaut `placeholder`) ; `attributes` : attributs du repli → gabarit. |
| `render` (rubrique) | attributs de repli des composants de wf, calculés quand ils sont absents (ex. `columns` d'un tableau depuis `bind`). |
| `lookup` | données des gabarits : attribut → valeur → `{ champ: valeur }` (libellé, caractère obligatoire, composant…, fournis par la plateforme depuis son modèle). Un écran peut avoir son propre `lookup`, qui complète celui-ci. |
| `$defs` | définitions partagées par les schémas, citées par `{ "$ref": "#/$defs/nom" }`. |

**Gabarits** : une constante, ou une chaîne où `{bind}` est la valeur d'un attribut du nœud (seul, il garde son type : booléen, liste), `{bind.required}` le champ `required` de `lookup.bind[valeur]`, `{bind|label}` le libellé (`lookup.bind[valeur].label`, sinon dérivé du chemin : `demandeur.nomComplet` → « Nom complet »), `{bind|humanize}` le libellé dérivé seul ; sur une liste, chaque élément est traité. Une liste de gabarits prend le premier défini ; un gabarit indéfini omet l'attribut. Un attribut écrit dans le nœud l'emporte toujours sur le repli. Un attribut de repli que le composant choisi ne connaît pas n'est pas rendu (ex. `rows` quand `field` devient un `select`) ; quand le repli est constant, le générateur signale dès le vocabulaire un attribut qui n'existe pas sur le composant.

**Rendu** : `{ "field": { "bind": "salle" } }` devient `<wf-select label="Salle" required data-wf-ext="field" data-wf-attrs='{"bind":"salle"}' data-wf-derived='{…}'>` ; les attributs d'extension d'un composant de wf vont dans `data-wf-attrs` (JSON exact), sans effet sur le rendu. `wf edit` relit ces marques : l'édition visuelle redonne `{ "field": { "bind": "salle" } }` (un attribut du repli modifié dans l'inspecteur est repris s'il est déclaré par le composant d'extension, sinon il se recalcule) ; la complétion propose les attributs et composants déclarés.

**Validation** : `wf-app.schema.json` reste strict et ne vérifie que la forme du vocabulaire (`$defs/extensions`, à citer dans le `$schema` d'un fichier de vocabulaire : `https://ismomh.github.io/wf/wf-app.schema.json#/$defs/extensions`) : un schéma statique ne peut pas accepter des attributs déclarés dans le document lui-même. Le générateur vérifie les attributs et composants d'extension (valeurs contre leur schéma, attributs obligatoires, attributs non déclarés) ; `wf generate app.json --schema app.schema.json` écrit le **schéma composé** de l'application (wf + vocabulaire), à citer dans `"$schema"` pour la complétion et la validation dans l'éditeur (l'exemple cite ainsi [`app.schema.json`](examples/json/plateforme/app.schema.json), régénéré par `npm run check` ; le schéma composé ne reprend pas le `$id` de `wf-app.schema.json`). Depuis du code :

```js
import { mergeExtensions, composeSchema, validateApp } from 'wf-wireframes/scripts/extensions.mjs'; // ou le chemin du clone
const base = JSON.parse(await readFile('node_modules/wf-wireframes/wf-app.schema.json', 'utf8'));
const ext = mergeExtensions([vocabulaire]);           // un ou plusieurs vocabulaires
const schema = composeSchema(base, ext);              // JSON Schema strict, utilisable avec Ajv…
const erreurs = validateApp(app, base, ext);          // [{ path, message }], validateur intégré sans dépendance
```

## Export PNG / PDF

Pour partager une maquette ou l'insérer dans un document ([documentation complète](https://ismomh.github.io/wf/export.html)). Playwright est installé avec wf ; il faut aussi un navigateur : **Google Chrome ou Microsoft Edge installés sont utilisés automatiquement**, sinon `npx playwright install chromium` télécharge le Chromium de Playwright (on peut aussi imposer un navigateur avec `PW_CHANNEL` ou `PW_EXECUTABLE_PATH`).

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
| `-d, --device` | `mobile` (390 px), `tablet` (768), `desktop` (1280), ou plusieurs ; un fichier par appareil (suffixe `-mobile`…) | `--width` |
| `--all-states` | montre toutes les variantes des `<wf-states>` l'une sous l'autre | état actif |

Les pages sont servies en HTTP depuis le dossier courant (donc `<wf-import>` fonctionne) ; on peut aussi passer une URL. Dans les PDF, les liens externes restent cliquables. Ceux vers les pages de la maquette deviennent des liens internes avec `--single` (un clic saute à la page de l'écran) ; sinon, ou pour les pages non exportées, ils pointent vers `--base-url` ou sont retirés (le serveur local de l'export n'existe plus ensuite). Avec `--single`, les signets du PDF reprennent les titres des écrans. Un dossier exporte ses pages `.html` en ignorant les fragments sans `<html>` (ceux chargés par `<wf-import>`). La commande sort en erreur (code 1) si une page a une erreur JavaScript ou un composant `.wf-broken`, sans empêcher l'export.
Depuis un autre projet : `node chemin/vers/wf/scripts/export.mjs mes-pages/` (ou `npm link` dans `wf`, puis `wf-export mes-pages/`).

## Commandes

Une seule commande, `wf` : installée avec `npm install -g github:ismomh/wf`, lancée sans installation avec `npx --package github:ismomh/wf wf <commande>`, ou depuis un clone avec `node scripts/wf.mjs` :

| Commande | Rôle |
|---|---|
| `wf init [dossier]` | crée un projet de maquettes (`app.json`, `theme.css`, pages, skill Claude Code) |
| `wf skill [dossier] [--force]` | ajoute (ou met à jour) le skill Claude Code dans un projet existant |
| `wf generate app.json [--watch] [--schema app.schema.json]` | génère les pages depuis le JSON (ou YAML) ; `--schema` écrit le schéma composé avec le [vocabulaire d'extension](#vocabulaire-dextension) |
| `wf serve [--port 3000] [--host 0.0.0.0]` | sert le dossier courant, avec rechargement automatique (cette machine seulement ; `--host 0.0.0.0` pour le réseau local) |
| `wf edit [--open]` | éditeur dans le navigateur : fichiers, composants, aperçu en direct |
| `wf export <pages…>` | exporte en PNG / PDF (Playwright requis) |
| `wf mcp` | serveur MCP pour un assistant IA |

Dans ce dépôt, les mêmes commandes existent en `npm run init|generate|serve|edit|export|mcp` (et `node scripts/wf.mjs skill`), plus `npm run check` et `npm test`.

## Assistant IA : skill Claude Code ou MCP

**Avec Claude Code, le skill est l'approche recommandée.** Claude Code a déjà accès aux fichiers et au terminal : il lui suffit de savoir comment travailler avec wf. `wf init` (ou `wf skill` dans un projet existant) écrit :

- `.claude/skills/wf/SKILL.md` : où écrire (JSON ou HTML, pages générées à ne pas toucher, layout, thème, composants `app-`), la boucle de travail et les règles de maquette ;
- `.claude/skills/wf/reference.md` : la référence complète des composants de la version installée.

Claude Code ne charge le skill que lorsqu'on lui parle de maquettes (peu de contexte consommé). La boucle reste rapide : `wf generate` (sans navigateur) et l'aperçu en direct de `wf serve` / `wf edit` ; une capture PNG seulement sur demande ou pour une mise en page délicate. Après une mise à jour de wf : `wf skill --force`. Committez `.claude/` pour que toute l'équipe en profite.

**Le serveur MCP** sert surtout aux assistants sans terminal (Claude Desktop, autres clients) :

`wf mcp` est un serveur [MCP](https://modelcontextprotocol.io) sans dépendance : un assistant (Claude Code, Claude Desktop…) peut lire la référence des composants, écrire une application en JSON, la générer et l'exporter, dans le dossier où il est lancé.

```bash
claude mcp add wf -- wf mcp                                          # après npm install -g github:ismomh/wf
claude mcp add wf -- npx --yes --package github:ismomh/wf wf mcp     # ou sans installation
```

Outils : `wf_reference` (référence complète), `wf_components` (liste ou détail d'un composant), `wf_generate` (écrit `app.json` et génère les pages ; renvoie les avertissements à corriger), `wf_export` (PNG / PDF).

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
- **Réseau** : `wf serve`, `wf export` et `wf edit` n'écoutent que sur la machine (`127.0.0.1`), sans fenêtre du pare-feu. Seuls `wf serve --host 0.0.0.0` et le partage téléphone de `wf edit`, demandés explicitement, s'ouvrent au réseau local (Windows demande alors l'autorisation pour Node.js).
- `|`, `@` et `*` (en tête) gardent leur sens de séparateur, de lien et de marque ; pour les écrire en texte : `\|`, `\@`, `\*` (depuis la v0.8, la marque `*` en tête d'une ligne de `wf-table` ou d'un titre de `wf-list` sélectionne la rangée ; `!` en tête d'une boîte de `wf-flow` marque un état final : écrire `\*` ou `\!` pour garder le caractère).
- `<wf-import>` n'exécute pas de `<script>` (mettez le JS dans un fichier .js).

## Structure du dépôt

```
wf/
├── lib/wf.js              # cœur + primitives
├── lib/wf.css             # thèmes clean (défaut) et sketch
├── start.html             # page « Démarrer » du site
├── catalog.html           # catalogue généré depuis le registre
├── export.html            # documentation de l'export PNG / PDF (site)
├── generate.html          # documentation des écrans en JSON (site)
├── wf-app.schema.json     # schéma du format JSON (généré par npm run check)
├── wf-reference.md        # référence pour LLM (générée par npm run check)
├── scripts/wf.mjs         # commande unique : wf init | generate | serve | edit | export | skill | mcp
├── scripts/generate.mjs   # génération des pages depuis un JSON / YAML
├── scripts/extensions.mjs # vocabulaire d'extension : fusion, schéma composé, gabarits de repli
├── scripts/validate.mjs   # validateur JSON Schema minimal (sans dépendance)
├── scripts/export.mjs     # export PNG / PDF
├── scripts/serve.mjs      # serveur avec rechargement automatique
├── scripts/init.mjs       # création d'un projet
├── scripts/mcp.mjs        # serveur MCP pour assistant IA
├── scripts/edit.mjs       # serveur de l'éditeur (wf edit) ; interface dans editor/
├── scripts/check.mjs      # vérification Playwright : erreurs console, captures, référence
├── test/                  # tests (npm test), lancés avec check par la CI sur chaque PR
├── examples/reservation/  # projet d'exemple écrit en HTML
│   ├── components.html    # composites déclaratifs (<wf-define>), dont le layout
│   ├── app.js / app.css   # composants de projet en JS (app-*) et thème « marque »
│   ├── index.html         # écran liste (annotations, états)
│   └── reservation.html   # écran formulaire (étapes, modale cliquable)
└── examples/json/         # la même application décrite en JSON, pages générées ; plateforme/ : écrans avec vocabulaire d'extension
```

Contribuer : `npm install`, puis `PW_CHANNEL=chrome npm run check` (ou `npx playwright install chromium` une fois, puis `npm run check`) et `npm test` ; `npm run serve` pour prévisualiser le dépôt (http://localhost:3000, rechargement automatique).

## Licence

MIT
