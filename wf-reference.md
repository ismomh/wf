# Référence wf v0.2.0 — wireframes en HTML

Page type : `<html data-wf-theme="sketch">` (ou `clean`), `<link rel="stylesheet" href="wf.css">`, `<script src="wf.js" defer></script>`.
Thème de projet : `[data-wf-theme~="marque"] { --wf-primary: …; }` dans la CSS du projet, puis `<html data-wf-theme="marque" data-wf-themes="marque">` ; `data-wf-theme="sketch marque"` part de sketch.

## Conventions

- Listes dans un attribut : valeurs séparées par `|` (ex. `options="A|B|C"`).
- `*` devant une valeur = active / sélectionnée ; `Libellé@lien` = entrée cliquable.
- Attribut booléen = simple présence (`required`, `primary`, `checked`).
- Le contenu entre les balises = libellé ou corps du composant.
- Slots nommés : enfant avec `slot="nom"` (ex. `<wf-button slot="actions">`).
- `wf-table` : une ligne de texte par rangée, cellules séparées par `|`.
- Préfixe `wf-` réservé à la bibliothèque ; composants de projet en `app-` (ou autre préfixe).
- Composite déclaratif : `<wf-define name="app-x" params="a, b=défaut"><template>… {{a}} … <wf-slot></wf-slot></template></wf-define>`.
- Layout d'application : `<wf-layout>` (slots `header`, `sidebar`, `footer`) avec `<wf-sidebar>` et `<wf-nav>`, écrit une fois dans un composite réutilisé par chaque écran.

## Application entière en JSON

Pour décrire plusieurs écrans d'un coup : un fichier `app.json` (schéma `wf-app.schema.json`), puis `npm run generate -- app.json` produit `layout.html` (menu latéral construit depuis les écrans) et une page par écran.

- Racine : `{ "app": { "name", "icon", "theme", "user", "lib", "styles", "scripts", "imports", "header", "sidebar", "menu" }, "screens": [ { "file", "title", "icon", "group", "crumbs", "content" } ] }`.
- Nœud = chaîne (HTML) ou objet à **une seule clé**, le nom du composant (préfixe `wf-` optionnel) : `{ "card": { "title": "Profil", "content": [ … ] } }`.
- Valeurs d'attributs : chaîne ou nombre ; `true` = booléen présent ; liste = valeurs jointes par `|` (`"options": ["A", "B"]`).
- `content` : chaîne, nœud ou liste de nœuds ; une liste de chaînes dans une liste = ligne de tableau (`["30/11", "Salle A"]`) ; `"slots": { "actions": [ … ] }` pour les slots nommés.

```json
{ "app": { "name": "Mon app", "icon": "home", "theme": "sketch" },
  "screens": [ { "file": "index.html", "title": "Clients", "icon": "user", "content": [
    { "heading": { "title": "Clients", "content": [ { "button": { "primary": true, "content": "Ajouter" } } ] } },
    { "table": { "columns": ["Nom", "Ville"], "content": [ ["Awa Diop", "Dakar"] ] } } ] } ] }
```

## Primitives

### `<wf-icon>`

Icône SVG. Liste : WF.icons ; ajout : WF.icons.nom = '<path d="..."/>'.

| Attribut | Description |
|---|---|
| `name` | Nom de l'icône |
| `size` | Taille en px |

```html
<wf-icon name="calendar"></wf-icon> <wf-icon name="user" size="28"></wf-icon>
```

### `<wf-nav>`

Barre de navigation principale. Le contenu est placé à droite.

| Attribut | Description |
|---|---|
| `brand` | Nom de l'application |
| `icon` | Icône du logo |
| `items` | Entrées : Accueil@index.html|*Actif|Autre |
| `active` | Libellé de l'entrée active (alternative à *) |
| `user` | Utilisateur connecté |

```html
<wf-nav brand="Mon app" icon="home" items="Tableau de bord@#|*Clients|Factures" user="A. Ndiaye"></wf-nav>
```

### `<wf-sidebar>`

Menu latéral vertical : logo, groupes d'entrées avec icônes, entrée active, bas de menu (contenu et utilisateur). Se place dans le slot « sidebar » de wf-layout.

| Attribut | Description |
|---|---|
| `items` | Entrées : # Groupe|*[home]Tableau de bord@index.html|[user]Clients@clients.html (« # » = titre de groupe, [icône] optionnelle, * = active) |
| `active` | Libellé de l'entrée active (alternative à *) |
| `brand` | Nom de l'application en haut du menu |
| `icon` | Icône du logo |
| `user` | Utilisateur connecté, en bas du menu |
| `collapsed` | Menu replié : icônes seules (libellés en info-bulle) |

```html
<wf-sidebar brand="Mon app" icon="home" user="A. Ndiaye"
  items="# Général|*[home]Tableau de bord@#|[calendar]Planning@#|[mail]Messages@#|# Administration|[user]Utilisateurs|[settings]Paramètres">
  <wf-button ghost icon="logout">Déconnexion</wf-button>
</wf-sidebar>
```

### `<wf-layout>`

Squelette d'écran d'application : barre du haut, menu latéral, contenu et pied de page optionnel. À placer une fois dans un composite (ex. app-shell) réutilisé par tous les écrans.

| Attribut | Description |
|---|---|
| `sidebar-width` | Largeur du menu latéral en px (défaut 240) |
| `side` | Côté du menu latéral : left (défaut) ou right |
| `full-header` | La barre du haut couvre toute la largeur, au-dessus du menu latéral |
| `height` | Hauteur minimale en px (défaut 560) |

Slots : `header` (Barre du haut (ex. wf-nav)), `sidebar` (Menu latéral (ex. wf-sidebar)), `footer` (Pied de page)

```html
<wf-layout height="360">
  <wf-nav slot="header" user="A. Ndiaye"><wf-button ghost icon="bell"></wf-button></wf-nav>
  <wf-sidebar slot="sidebar" brand="Mon app" icon="home" items="*[home]Tableau de bord@#|[calendar]Planning@#|[settings]Paramètres@#"></wf-sidebar>
  <wf-heading title="Tableau de bord"></wf-heading>
  <wf-placeholder kind="text" lines="3"></wf-placeholder>
</wf-layout>
```

### `<wf-breadcrumb>`

Fil d'Ariane. La dernière entrée est la page courante.

| Attribut | Description |
|---|---|
| `items` | Entrées : Accueil@index.html|Clients@clients.html|Fiche |

```html
<wf-breadcrumb items="Accueil@#|Clients@#|Fiche client"></wf-breadcrumb>
```

### `<wf-heading>`

Titre de page ou de section. Le contenu (boutons…) est aligné à droite.

| Attribut | Description |
|---|---|
| `title` | Titre |
| `subtitle` | Sous-titre |
| `level` | Niveau 1 à 3 (défaut 1) |

```html
<wf-heading title="Clients" subtitle="248 clients actifs"><wf-button primary icon="plus">Ajouter</wf-button></wf-heading>
```

### `<wf-button>`

Bouton. Le contenu est le libellé ; sans libellé, bouton icône.

| Attribut | Description |
|---|---|
| `primary` | Variante principale |
| `secondary` | Variante secondaire |
| `danger` | Variante danger |
| `ghost` | Variante discrète |
| `icon` | Icône |
| `href` | Lien (rend un <a>) |
| `disabled` | Désactivé |
| `block` | Pleine largeur |

```html
<wf-button primary>Valider</wf-button> <wf-button secondary>Brouillon</wf-button> <wf-button>Annuler</wf-button> <wf-button danger icon="trash">Supprimer</wf-button> <wf-button ghost icon="edit"></wf-button> <wf-button disabled>Indisponible</wf-button>
```

### `<wf-input>`

Champ de saisie avec libellé. Avec rows, devient une zone de texte.

| Attribut | Description |
|---|---|
| `label` | Libellé |
| `required` | Obligatoire (booléen) |
| `disabled` | Désactivé (booléen) |
| `error` | Message d'erreur (ou booléen) |
| `hint` | Aide sous le champ |
| `type` | text, email, password, number, date, time, search, tel, url |
| `placeholder` | Texte indicatif |
| `value` | Valeur |
| `rows` | Nombre de lignes (zone de texte) |

```html
<wf-input label="E-mail" type="email" placeholder="nom@exemple.com" required></wf-input>
<wf-input type="search" placeholder="Rechercher..."></wf-input>
<wf-input label="Code" value="AB-12" error="Code inconnu"></wf-input>
<wf-input label="Commentaire" rows="3" hint="500 caractères maximum"></wf-input>
```

### `<wf-select>`

Liste déroulante avec libellé.

| Attribut | Description |
|---|---|
| `label` | Libellé |
| `required` | Obligatoire (booléen) |
| `disabled` | Désactivé (booléen) |
| `error` | Message d'erreur (ou booléen) |
| `hint` | Aide sous le champ |
| `options` | Options : A|*B (sélectionnée)|C |
| `placeholder` | Option vide indicative |

```html
<wf-select label="Pays" placeholder="Choisir..." options="Sénégal|Côte d'Ivoire|Mali"></wf-select>
```

### `<wf-checkbox>`

Case à cocher. Libellé via label ou contenu.

| Attribut | Description |
|---|---|
| `label` | Libellé |
| `checked` | Cochée |
| `disabled` | Désactivée |

```html
<wf-checkbox label="Se souvenir de moi" checked></wf-checkbox><wf-checkbox>J'accepte les conditions</wf-checkbox>
```

### `<wf-radio>`

Groupe de boutons radio.

| Attribut | Description |
|---|---|
| `label` | Libellé du groupe |
| `options` | Options : A|*B (sélectionnée)|C |
| `inline` | Sur une ligne |

```html
<wf-radio label="Fréquence" options="*Aucune|Hebdomadaire|Mensuelle" inline></wf-radio>
```

### `<wf-switch>`

Interrupteur on/off.

| Attribut | Description |
|---|---|
| `label` | Libellé |
| `checked` | Activé |
| `disabled` | Désactivé |

```html
<wf-switch label="Notifications par e-mail" checked></wf-switch><wf-switch label="Mode sombre"></wf-switch>
```

### `<wf-card>`

Carte / panneau.

| Attribut | Description |
|---|---|
| `title` | Titre |
| `subtitle` | Sous-titre |

Slots : `actions` (Boutons en haut à droite), `footer` (Pied de carte)

```html
<wf-card title="Profil" subtitle="Informations personnelles">
  <wf-button slot="actions" ghost icon="edit"></wf-button>
  <wf-placeholder kind="text" lines="2"></wf-placeholder>
  <wf-button slot="footer" primary>Enregistrer</wf-button>
</wf-card>
```

### `<wf-columns>`

Grille de colonnes égales ; chaque enfant est une colonne. Passe sur une colonne en écran étroit.

| Attribut | Description |
|---|---|
| `cols` | Nombre de colonnes (défaut 2) |
| `card` | Chaque colonne prend un style de carte |
| `gap` | Espacement en px |

```html
<wf-columns cols="3" card>
  <wf-kpi label="Ventes" value="128"></wf-kpi>
  <wf-kpi label="Clients" value="42"></wf-kpi>
  <wf-kpi label="Panier moyen" value="18 €"></wf-kpi>
</wf-columns>
```

### `<wf-col>`

Colonne optionnelle dans wf-columns, avec titre et étendue.

| Attribut | Description |
|---|---|
| `title` | Titre de la colonne |
| `span` | Nombre de colonnes occupées |

```html
<wf-columns cols="3">
  <wf-col title="Large" span="2"><wf-placeholder kind="chart" height="120"></wf-placeholder></wf-col>
  <wf-col title="Étroite"><wf-placeholder kind="text" lines="4"></wf-placeholder></wf-col>
</wf-columns>
```

### `<wf-row>`

Ligne horizontale (barre d'outils, filtres, boutons).

| Attribut | Description |
|---|---|
| `align` | start (défaut), center, end, between |

```html
<wf-row align="end"><wf-button>Annuler</wf-button><wf-button primary>Valider</wf-button></wf-row>
```

### `<wf-table>`

Tableau. Contenu : une ligne par rangée, cellules séparées par | (HTML et composants autorisés). Sans contenu : rangées fictives.

| Attribut | Description |
|---|---|
| `columns` | En-têtes : Nom|E-mail|Statut |
| `rows` | Nombre de rangées fictives (défaut 3) |
| `selectable` | Colonne de cases à cocher |
| `paged` | Pagination |
| `total` | Total affiché dans la pagination |
| `empty` | Message d'état vide (affiché si aucune ligne) |

```html
<wf-table columns="Nom|Ville|Statut|" selectable paged total="42">
  Awa Diop | Dakar | <wf-badge variant="success">Actif</wf-badge> | <wf-button ghost icon="edit"></wf-button>
  Koffi Mensah | Lomé | <wf-badge variant="warning">En attente</wf-badge> | <wf-button ghost icon="edit"></wf-button>
</wf-table>
<wf-table columns="Produit|Prix|Stock" rows="2"></wf-table>
```

### `<wf-badge>`

Pastille de statut.

| Attribut | Description |
|---|---|
| `variant` | neutral (défaut), success, warning, error, info |

```html
<wf-badge>Brouillon</wf-badge> <wf-badge variant="success">Validé</wf-badge> <wf-badge variant="warning">En attente</wf-badge> <wf-badge variant="error">Rejeté</wf-badge> <wf-badge variant="info">Nouveau</wf-badge>
```

### `<wf-alert>`

Message d'alerte.

| Attribut | Description |
|---|---|
| `variant` | info (défaut), success, warning, error |
| `title` | Titre |

```html
<wf-alert variant="warning" title="Conflit">Ce créneau est déjà réservé.</wf-alert>
<wf-alert variant="success">Modifications enregistrées.</wf-alert>
```

### `<wf-note>`

Annotation de conception (post-it). Masquable via la barre d'outils.

| Attribut | Description |
|---|---|
| `author` | Auteur |
| `label` | Étiquette (défaut « Note ») |

```html
<wf-note author="Awa">Tri par défaut : date croissante.</wf-note>
```

### `<wf-kpi>`

Indicateur chiffré.

| Attribut | Description |
|---|---|
| `label` | Libellé |
| `value` | Valeur |
| `trend` | Tendance : +8 %, -3 %, ou texte |
| `icon` | Icône |

```html
<wf-kpi icon="chart" label="Chiffre d'affaires" value="12,4 M" trend="+8 % vs mois dernier"></wf-kpi>
```

### `<wf-placeholder>`

Zone réservée (image, graphique, carte, vidéo, avatar) ou lignes de texte fictives.

| Attribut | Description |
|---|---|
| `kind` | image (défaut), chart, map, video, avatar, text |
| `label` | Légende |
| `height` | Hauteur en px (défaut 140) |
| `lines` | Nombre de lignes (kind="text") |

```html
<wf-placeholder kind="chart" label="Évolution mensuelle" height="120"></wf-placeholder>
<wf-placeholder kind="text" lines="3"></wf-placeholder>
```

### `<wf-tabs>`

Onglets cliquables. Enfants <wf-tab label="…">, ou attribut items pour un simple sélecteur.

| Attribut | Description |
|---|---|
| `items` | Onglets sans panneau : A|*B|C |

```html
<wf-tabs>
  <wf-tab label="Général" active><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-tab>
  <wf-tab label="Sécurité"><wf-switch label="Double authentification"></wf-switch></wf-tab>
</wf-tabs>
```

### `<wf-tab>`

Panneau d'onglet (enfant de wf-tabs).

| Attribut | Description |
|---|---|
| `label` | Libellé de l'onglet |
| `active` | Onglet affiché au départ |

### `<wf-modal>`

Fenêtre modale, dessinée dans la page (illustration d'état).

| Attribut | Description |
|---|---|
| `title` | Titre |

Slots : `actions` (Boutons du pied)

```html
<wf-modal title="Supprimer la réservation ?">
  Cette action est définitive.
  <wf-button slot="actions">Annuler</wf-button>
  <wf-button slot="actions" danger>Supprimer</wf-button>
</wf-modal>
```

### `<wf-toolbar>`

Barre d'outils flottante du lecteur : thème, affichage des notes, lien vers le catalogue.

| Attribut | Description |
|---|---|
| `catalog` | Lien vers le catalogue |
| `themes` | Thèmes proposés : sketch|clean|marque (défaut : sketch, clean et ceux de <html data-wf-themes>) |

```html
<wf-toolbar catalog="catalog.html"></wf-toolbar>
```

## Composites du projet

### `<app-page-header>`

En-tête de page de liste : titre, sous-titre et action principale.

| Attribut | Description |
|---|---|
| `title` | Titre |
| `subtitle` | Sous-titre |
| `action` | Libellé du bouton principal |
| `href` | Lien du bouton |

```html
<app-page-header title="Clients" subtitle="248 clients" action="+ Ajouter"></app-page-header>
```

### `<app-stepper>`

Indicateur d'étapes d'un formulaire en plusieurs temps.

| Attribut | Description |
|---|---|
| `steps` | Étapes : Infos|Options|Confirmation |
| `current` | Numéro de l'étape en cours (à partir de 1) |

```html
<app-stepper steps="Informations|Équipements|Confirmation" current="2"></app-stepper>
```

### `<app-shell>`

Layout de l'application : menu latéral, barre du haut, fil d'Ariane optionnel, contenu. Écrit une fois, utilisé par tous les écrans.

| Attribut | Description |
|---|---|
| `active` | — |
| `crumbs` | — |

Slots : `défaut`

```html
<app-shell active="Salles" crumbs="Accueil@#|Salles">
      <wf-placeholder kind="text" lines="2"></wf-placeholder>
    </app-shell>
```

### `<app-filter-bar>`

Barre de filtres d'une liste : recherche, salle, statut, période. Slot « actions » à droite.

| Attribut | Description |
|---|---|
| `placeholder` | défaut : Rechercher... |
| `rooms` | défaut : Toutes les salles |
| `statuses` | défaut : Tous les statuts |

Slots : `actions`

```html
<app-filter-bar rooms="Toutes les salles|Salle A|Salle B" statuses="Tous|Confirmée|Annulée"></app-filter-bar>
```

## Cœur

### `<wf-define>`

Déclare un composant composite en HTML, sans JavaScript. Le premier <template> est le gabarit ; un second <template data-example> sert d'exemple au catalogue. Dans le gabarit : {{param}} et <wf-slot name="x">repli</wf-slot>.

| Attribut | Description |
|---|---|
| `name` | Nom du composant (avec un tiret, ex. app-filter-bar) |
| `params` | Paramètres séparés par des virgules, valeur par défaut optionnelle : titre, bouton=Valider |
| `description` | Description affichée dans le catalogue |

```html
<wf-define name="app-hello" params="nom=monde" description="Exemple minimal">
  <template><wf-card title="Bonjour {{nom}}"><wf-slot>Contenu par défaut</wf-slot></wf-card></template>
</wf-define>
```

### `<wf-import>`

Charge un fichier HTML de définitions (<wf-define>) partagé entre plusieurs pages. Nécessite un serveur HTTP.

| Attribut | Description |
|---|---|
| `src` | Chemin du fichier |

```html
<wf-import src="components.html"></wf-import>
```

### `<wf-include>`

Insère le contenu d'un fragment HTML (en-tête, pied de page…). Nécessite un serveur HTTP.

| Attribut | Description |
|---|---|
| `src` | Chemin du fragment |

```html
<wf-include src="_footer.html"></wf-include>
```

