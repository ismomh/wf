# Référence wf v0.11.1 — wireframes en HTML

Page type : `<html data-wf-theme="sketch">` (ou `clean`), `<link rel="stylesheet" href="wf.css">`, `<script src="wf.js" defer></script>`.
Thème de projet : `[data-wf-theme~="marque"] { --wf-primary: …; }` dans la CSS du projet, puis `<html data-wf-theme="marque" data-wf-themes="marque">` ; `data-wf-theme="sketch marque"` part de sketch.

## Conventions

- Listes dans un attribut : valeurs séparées par `|` (ex. `options="A|B|C"`).
- `*` devant une valeur = active / sélectionnée ; `Libellé@lien` = entrée cliquable.
- Attribut booléen = simple présence (`required`, `primary`, `checked`).
- Le contenu entre les balises = libellé ou corps du composant.
- Slots nommés : enfant avec `slot="nom"` (ex. `<wf-button slot="actions">`).
- `wf-table` : une ligne de texte par rangée, cellules séparées par `|` ; `*` en tête de ligne = rangée sélectionnée (aussi dans `wf-list`) ; rangée cliquable avec `href` (toutes les rangées) ou `link="1"` (cellules `Libellé@lien` de la colonne 1).
- Échappement dans les listes et les contenus : `\|` (barre verticale), `\@` (arobase), `\*` (astérisque en tête, sans effet de marque) ; ex. `options="Achats \| Ventes"`.
- États des champs : `readonly` (lecture seule) et `disabled` (désactivé) sur `wf-input` et `wf-select` ; `disabled` sur `wf-radio`, `wf-checkbox`, `wf-switch`, `wf-button`.
- Icônes : `WF.icons` (liste aussi dans `wf-app.schema.json`, `$defs.icons`) ; une icône inconnue s'affiche comme un carré en pointillés.
- Préfixe `wf-` réservé à la bibliothèque ; composants de projet en `app-` (ou autre préfixe).
- Composite déclaratif : `<wf-define name="app-x" params="a, b=défaut"><template>… {{a}} … <wf-slot></wf-slot></template></wf-define>`.
- Prototype cliquable : `<wf-modal id="x" closed>` ou `<wf-drawer id="x" closed>`, ouverts par un élément `opens="x"` (ex. `<wf-button opens="x">`) ; `closes` sur un bouton les ferme.
- Annotations : `<wf-marker n="1">…</wf-marker>` autour d'un élément (ou seul, en pastille), détaillées dans `<wf-specs>` (une ligne « Titre | Détail » par numéro).
- États d'un bloc : `<wf-states><wf-state label="Rempli" active>…</wf-state><wf-state label="Vide">…</wf-state></wf-states>`.
- Petit écran : `<wf-device type="mobile">…</wf-device>` ; carte des écrans ou diagramme d'états : `<wf-flow>` (une ligne « A > B : libellé » par lien ; `*Nom` mise en avant, `+Nom` proposée, `!Nom` état final).
- Layout d'application : `<wf-layout>` (slots `header`, `sidebar`, `footer`) avec `<wf-sidebar>` et `<wf-nav>`, écrit une fois dans un composite réutilisé par chaque écran.

## Application entière en JSON

Pour décrire plusieurs écrans d'un coup : un fichier `app.json` (schéma `wf-app.schema.json`), puis `npm run generate -- app.json` produit `layout.html` (menu latéral construit depuis les écrans) et une page par écran.

- Racine : `{ "app": { "name", "icon", "theme", "user", "lib", "styles", "scripts", "imports", "header", "sidebar", "menu" }, "screens": [ { "file", "title", "icon", "group", "crumbs", "content" } ] }`.
- Nœud = chaîne (HTML) ou objet à **une seule clé**, le nom du composant (préfixe `wf-` optionnel) : `{ "card": { "title": "Profil", "content": [ … ] } }`.
- Valeurs d'attributs : chaîne ou nombre ; `true` = booléen présent ; liste = valeurs jointes par `|` (`"options": ["A", "B"]`).
- `content` : chaîne, nœud ou liste de nœuds ; une liste de chaînes dans une liste = ligne de tableau (`["30/11", "Salle A"]`) ; `"slots": { "actions": [ … ] }` pour les slots nommés.
- Vocabulaire d'extension d'une plateforme : `"extensions": { "attributes": { "*": { "roles": {…} }, "button": { "transition": { JSON Schema } } }, "components": { "field": { "attributes": { "bind": {…} }, "required": ["bind"], "render": { "as": "input", "attributes": { "label": ["{label}", "{bind|label}"] } } } }, "lookup": { "bind": { "salle": { "label": "Salle" } } } }` (ou chemin d'un fichier JSON) ; seuls les attributs et composants déclarés sont acceptés, les composants d'extension sont rendus par leur repli (`render`).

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

Menu latéral vertical : logo, groupes d'entrées avec icônes et compteurs, entrée active, bas de menu (contenu et utilisateur). Avec collapsible, repliable par un bouton en bas ou Cmd/Ctrl+\ (icônes seules, nom au survol). Se place dans le slot « sidebar » de wf-layout.

| Attribut | Description |
|---|---|
| `items` | Entrées : # Groupe|*[home]Tableau de bord@index.html|[inbox]Demandes@demandes.html{!3}|[user]Clients{12} (« # » = titre de groupe, [icône] optionnelle, * = active, {n} en fin d'entrée = compteur, {!n} = pastille d'accent, {!} = point seul) |
| `active` | Libellé de l'entrée active (alternative à *) |
| `brand` | Nom de l'application en haut du menu |
| `icon` | Icône du logo |
| `user` | Utilisateur connecté, en bas du menu |
| `collapsed` | Menu replié : icônes seules (nom en info-bulle et en aria-label) ; état initial si collapsible |
| `collapsible` | Repliable : bouton « Replier le panneau » en bas et raccourci Cmd/Ctrl+\ ; émet wf-toggle (detail.collapsed) |
| `remember` | Clé de mémorisation de l'état replié (localStorage « wf-sidebar:<clé> ») ; l'état mémorisé l'emporte sur collapsed |

```html
<wf-sidebar brand="Mon app" icon="home" user="A. Ndiaye" collapsible remember="exemple"
  items="# Général|*[home]Tableau de bord@#|[calendar]Planning@#|[inbox]Demandes@#{!3}|[mail]Messages@#{12}|# Administration|[user]Utilisateurs|[settings]Paramètres">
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
| `target` | Cible du lien : _blank = nouvel onglet |
| `disabled` | Désactivé |
| `block` | Pleine largeur |
| `opens` | Id d'une modale ou d'un panneau à ouvrir au clic (prototype) |

```html
<wf-button primary>Valider</wf-button> <wf-button secondary>Brouillon</wf-button> <wf-button>Annuler</wf-button> <wf-button danger icon="trash">Supprimer</wf-button> <wf-button ghost icon="edit"></wf-button> <wf-button disabled>Indisponible</wf-button>
```

### `<wf-input>`

Champ de saisie avec libellé. Avec rows, devient une zone de texte. type="file" : sélecteur de fichier (value = nom du fichier choisi). readonly (lecture seule) et disabled (désactivé) ont chacun leur style.

| Attribut | Description |
|---|---|
| `label` | Libellé |
| `required` | Obligatoire (booléen) |
| `disabled` | Désactivé (booléen) : grisé et hachuré, non modifiable |
| `readonly` | Lecture seule (booléen) : valeur lisible, cadre en tirets et cadenas, distinct de disabled |
| `error` | Message d'erreur (ou booléen) |
| `hint` | Aide sous le champ |
| `type` | text, email, password, number, date, time, datetime-local, search, tel, url, file |
| `placeholder` | Texte indicatif (type="file" : texte sans fichier, défaut « Aucun fichier choisi ») |
| `value` | Valeur (type="file" : nom du fichier choisi) |
| `rows` | Nombre de lignes (zone de texte) |

```html
<wf-input label="E-mail" type="email" placeholder="nom@exemple.com" required></wf-input>
<wf-input type="search" placeholder="Rechercher..."></wf-input>
<wf-input label="Code" value="AB-12" error="Code inconnu"></wf-input>
<wf-input label="Commentaire" rows="3" hint="500 caractères maximum"></wf-input>
<wf-input label="Début" type="datetime-local" value="2026-11-30T09:00"></wf-input>
<wf-input label="Pièce jointe" type="file" value="devis.pdf"></wf-input>
<wf-input label="Numéro (lecture seule)" value="RES-0042" readonly></wf-input>
<wf-input label="Salle (désactivé)" value="A1" disabled></wf-input>
```

### `<wf-select>`

Liste déroulante avec libellé.

| Attribut | Description |
|---|---|
| `label` | Libellé |
| `required` | Obligatoire (booléen) |
| `disabled` | Désactivé (booléen) : grisé et hachuré, non modifiable |
| `readonly` | Lecture seule (booléen) : valeur lisible, cadre en tirets et cadenas, distinct de disabled |
| `error` | Message d'erreur (ou booléen) |
| `hint` | Aide sous le champ |
| `options` | Options : A|*B (sélectionnée)|C |
| `placeholder` | Option vide indicative |

```html
<wf-select label="Pays" placeholder="Choisir..." options="Sénégal|Côte d'Ivoire|Mali"></wf-select>
<wf-select label="Statut (lecture seule)" options="Brouillon|*Soumise|Validée" readonly></wf-select>
```

### `<wf-checkbox>`

Case à cocher. Libellé via label ou contenu ; hint ajoute une description sous le libellé (liste de choix détaillés).

| Attribut | Description |
|---|---|
| `label` | Libellé |
| `checked` | Cochée |
| `disabled` | Désactivée |
| `hint` | Description sous le libellé (texte secondaire) |

```html
<wf-checkbox label="Se souvenir de moi" checked></wf-checkbox><wf-checkbox>J'accepte les conditions</wf-checkbox>
<wf-checkbox label="Ajouter la liste « Motif de rejet »" hint="Liste de référence : code, libellé" checked></wf-checkbox>
```

### `<wf-radio>`

Groupe de boutons radio.

| Attribut | Description |
|---|---|
| `label` | Libellé du groupe |
| `options` | Options : A|*B (sélectionnée)|C |
| `inline` | Sur une ligne |
| `disabled` | Groupe désactivé (booléen) |

```html
<wf-radio label="Fréquence" options="*Aucune|Hebdomadaire|Mensuelle" inline></wf-radio>
<wf-radio label="Salle (désactivé)" options="*A1|B2" inline disabled></wf-radio>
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

Colonne optionnelle dans wf-columns (grille), avec titre et étendue ; dans wf-row, colonne de largeur proportionnelle à span (mettre valign="start" sur la rangée pour aligner les colonnes en haut).

| Attribut | Description |
|---|---|
| `title` | Titre de la colonne |
| `span` | Dans wf-columns : nombre de colonnes occupées (limité au nombre de colonnes de la grille). Dans wf-row : part de la largeur (span="6" + span="6" = deux moitiés, 4 + 8 = un tiers / deux tiers) |

```html
<wf-columns cols="3">
  <wf-col title="Large" span="2"><wf-placeholder kind="chart" height="120"></wf-placeholder></wf-col>
  <wf-col title="Étroite"><wf-placeholder kind="text" lines="4"></wf-placeholder></wf-col>
</wf-columns>
<wf-row>
  <wf-col span="6"><wf-input type="search" placeholder="Champ A…"></wf-input></wf-col>
  <wf-col span="6"><wf-input type="search" placeholder="Champ B…"></wf-input></wf-col>
</wf-row>
<wf-row valign="start">
  <wf-col span="8" title="Contenu"><wf-placeholder kind="text" lines="4"></wf-placeholder></wf-col>
  <wf-col span="4" title="À côté"><wf-placeholder kind="text" lines="1"></wf-placeholder></wf-col>
</wf-row>
```

### `<wf-row>`

Ligne horizontale (barre d'outils, filtres, boutons) ; avec des wf-col, mise en page en colonnes (valign="start" conseillé).

| Attribut | Description |
|---|---|
| `align` | Alignement horizontal : start (défaut), center, end, between |
| `valign` | Alignement vertical des enfants : end (défaut, champs et boutons alignés en bas), start (colonnes alignées en haut), center, stretch (même hauteur) |

```html
<wf-row align="end"><wf-button>Annuler</wf-button><wf-button primary>Valider</wf-button></wf-row>
<wf-row valign="start">
  <wf-col span="8"><wf-placeholder kind="text" lines="5"></wf-placeholder></wf-col>
  <wf-col span="4"><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-col>
</wf-row>
```

### `<wf-table>`

Tableau. Contenu : une ligne par rangée, cellules séparées par | (HTML et composants autorisés ; \| pour une barre dans une cellule). * en tête de ligne = rangée sélectionnée. Rangée entière cliquable : href (toutes les rangées) ou link (colonne dont les cellules « Libellé@lien » donnent le lien de leur rangée). Sans contenu : rangées fictives.

| Attribut | Description |
|---|---|
| `columns` | En-têtes : Nom|E-mail|Statut |
| `rows` | Nombre de rangées fictives (défaut 3) |
| `selectable` | Colonne de cases à cocher (nommées « Tout sélectionner » et « Sélectionner la ligne » + texte de la première cellule) |
| `paged` | Pagination |
| `total` | Total affiché dans la pagination |
| `empty` | Message d'état vide (affiché si aucune ligne) |
| `href` | Lien de chaque rangée : la rangée entière est cliquable (ex. fiche.html) et atteignable au clavier (Tab, Entrée) |
| `link` | Numéro de la colonne (à partir de 1) dont les cellules « Libellé@lien » rendent leur rangée cliquable (lien propre à chaque rangée, prioritaire sur href) |

```html
<wf-table columns="Nom|Ville|Statut|" selectable paged total="42">
  Awa Diop | Dakar | <wf-badge variant="success">Actif</wf-badge> | <wf-button ghost icon="edit"></wf-button>
  *Koffi Mensah | Lomé | <wf-badge variant="warning">En attente</wf-badge> | <wf-button ghost icon="edit"></wf-button>
</wf-table>
<wf-table columns="Réservation|Salle|Demandeur" link="1">
  RES-0041@#res-41 | A1 | awa@exemple.sn
  *RES-0042@#res-42 | B2 \| B3 | koffi@exemple.tg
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

Onglets cliquables (flèches du clavier). Enfants <wf-tab label="…">, ou attribut items pour un simple sélecteur. Émet wf-change (detail.index, detail.value) quand l'utilisateur change d'onglet.

| Attribut | Description |
|---|---|
| `items` | Onglets sans panneau : A|*B|C |
| `segmented` | Présentation en contrôle segmenté (onglets en pastilles sur un fond) |
| `label` | Nom accessible de la liste d'onglets |

```html
<wf-tabs>
  <wf-tab label="Général" active><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-tab>
  <wf-tab label="Sécurité"><wf-switch label="Double authentification"></wf-switch></wf-tab>
</wf-tabs>
<wf-tabs segmented label="Vue">
  <wf-tab label="Ce que verra l'utilisateur" active><wf-placeholder kind="image" height="80"></wf-placeholder></wf-tab>
  <wf-tab label="Modèle"><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-tab>
</wf-tabs>
```

### `<wf-tab>`

Panneau d'onglet (enfant de wf-tabs).

| Attribut | Description |
|---|---|
| `label` | Libellé de l'onglet |
| `active` | Onglet affiché au départ |

### `<wf-segmented>`

Contrôle segmenté : choix exclusif entre quelques options (vue, mode, décision), en boutons accolés. Sans option marquée, rien n'est choisi (décision à prendre). Groupe radio accessible (flèches du clavier) ; émet wf-change (detail.index, detail.value).

| Attribut | Description |
|---|---|
| `items` | Options : [icône]Libellé, * = choisie : Garder|Écarter ou *Discuter|Proposer |
| `value` | Libellé de l'option choisie (alternative à *) |
| `label` | Nom accessible du groupe (ce qu'on choisit) |
| `disabled` | Désactivé (booléen) |
| `block` | Pleine largeur, options de même largeur |

```html
<wf-segmented label="Mode" items="*Discuter|Proposer"></wf-segmented>
<wf-segmented label="Commentaire obligatoire si le motif est « Autre »" items="[check]Garder|[x]Écarter"></wf-segmented>
<wf-segmented label="Vue" items="Mois|*Semaine|Liste" disabled></wf-segmented>
```

### `<wf-modal>`

Fenêtre modale, dessinée dans la page (illustration d'état) ; avec closed, cachée jusqu'à un clic sur un élément opens="id" (prototype).

| Attribut | Description |
|---|---|
| `title` | Titre |
| `closed` | Cachée jusqu'à son ouverture (prototype) ; nécessite un id |

Slots : `actions` (Boutons du pied)

```html
<wf-modal title="Supprimer la réservation ?">
  Cette action est définitive.
  <wf-button slot="actions">Annuler</wf-button>
  <wf-button slot="actions" danger>Supprimer</wf-button>
</wf-modal>
```

### `<wf-drawer>`

Panneau latéral (filtres, détail, formulaire). Dessiné dans la page ; avec closed, caché jusqu'à un clic sur un élément opens="id".

| Attribut | Description |
|---|---|
| `title` | Titre |
| `side` | Côté : right (défaut) ou left |
| `width` | Largeur du panneau en px (défaut 320) |
| `height` | Hauteur de la scène dessinée en px (défaut 320) |
| `closed` | Caché jusqu'à son ouverture (prototype) ; nécessite un id |

Slots : `actions` (Boutons du pied)

```html
<wf-drawer title="Filtres" height="260">
  <wf-select label="Statut" options="Tous|Confirmée|Annulée"></wf-select>
  <wf-button slot="actions" primary>Appliquer</wf-button>
</wf-drawer>
```

### `<wf-stepper>`

Indicateur d'étapes d'un parcours en plusieurs temps.

| Attribut | Description |
|---|---|
| `steps` | Étapes : Informations|Options|Confirmation |
| `current` | Numéro de l'étape en cours (à partir de 1) |
| `vertical` | Disposition verticale |

```html
<wf-stepper steps="Informations|Équipements|Confirmation" current="2"></wf-stepper>
```

### `<wf-dropdown>`

Bouton qui ouvre un menu d'actions (cliquable). Entrées : [icône]Libellé@lien, « - » = séparateur, « ! » devant = action dangereuse.

| Attribut | Description |
|---|---|
| `label` | Libellé du bouton (sinon bouton icône) |
| `icon` | Icône du bouton (défaut more sans libellé) |
| `items` | Entrées : [edit]Modifier@#|[copy]Dupliquer|-|![trash]Supprimer |
| `open` | Menu ouvert (illustration d'état) |
| `align` | Alignement du menu : left (défaut) ou right |
| `primary` | Bouton principal |
| `ghost` | Bouton discret |

```html
<wf-dropdown label="Actions" items="[edit]Modifier@#|[download]Exporter|-|![trash]Supprimer" open></wf-dropdown>
```

### `<wf-toast>`

Notification passagère (succès, erreur…). Dessinée dans la page ; floating la place en haut à droite de l'écran.

| Attribut | Description |
|---|---|
| `variant` | info (défaut), success, warning, error |
| `title` | Titre |
| `floating` | Position fixe en haut à droite |
| `closable` | Affiche une croix de fermeture |

Slots : `actions` (Action (ex. « Annuler »))

```html
<wf-toast variant="success" title="Réservation enregistrée" closable>La salle A1 est réservée le 30/11.<wf-button slot="actions" ghost>Annuler</wf-button></wf-toast>
```

### `<wf-avatar>`

Avatar : initiales d'un nom ou photo fictive, avec statut optionnel.

| Attribut | Description |
|---|---|
| `name` | Nom (initiales affichées) |
| `photo` | Photo fictive (zone image barrée) |
| `size` | sm, md (défaut), lg ou taille en px |
| `status` | online, busy, away, offline |

```html
<wf-avatar name="Awa Diop" status="online"></wf-avatar> <wf-avatar name="Koffi Mensah" size="lg"></wf-avatar> <wf-avatar photo size="lg"></wf-avatar> <wf-avatar name="Ana" size="sm"></wf-avatar>
```

### `<wf-list>`

Liste d'éléments. Contenu : une ligne par élément, « Titre | Sous-titre | À droite » (HTML autorisé ; Titre@lien pour un lien ; *Titre = élément sélectionné). Sans contenu : lignes fictives.

| Attribut | Description |
|---|---|
| `avatar` | Avatar (initiales du titre) devant chaque élément |
| `icon` | Icône devant chaque élément |
| `rows` | Nombre de lignes fictives (défaut 3) |
| `chevron` | Chevron à droite (éléments cliquables) |

```html
<wf-list avatar chevron>
  Awa Diop | Comité de pilotage · 30/11 | <wf-badge variant="success">Confirmée</wf-badge>
  *Koffi Mensah | Revue de sprint · 30/11 | <wf-badge variant="warning">En attente</wf-badge>
</wf-list>
```

### `<wf-accordion>`

Section repliable (cliquable). Plusieurs wf-accordion à la suite forment un accordéon.

| Attribut | Description |
|---|---|
| `title` | Titre de la section |
| `subtitle` | Texte secondaire à droite du titre |
| `open` | Section dépliée au départ |

```html
<wf-accordion title="Livraison" open><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-accordion>
<wf-accordion title="Paiement" subtitle="Carte, virement"><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-accordion>
```

### `<wf-progress>`

Barre (ou anneau) de progression.

| Attribut | Description |
|---|---|
| `value` | Valeur (défaut 0) |
| `max` | Maximum (défaut 100) |
| `label` | Libellé |
| `variant` | primary (défaut), success, warning, error |
| `circle` | Anneau au lieu d'une barre |
| `show-value` | Affiche le pourcentage |

```html
<wf-progress label="Profil complété" value="70" show-value></wf-progress>
<wf-progress value="45" circle show-value variant="warning"></wf-progress>
```

### `<wf-chart>`

Graphique simple dessiné en SVG : barres, courbe ou secteurs. Contenu : une ligne par catégorie, « Libellé | valeur [| valeur…] » (une valeur par série ; \| pour une barre dans un libellé). Sans contenu : données fictives. Couleurs attribuées dans l'ordre des séries (--wf-chart-1 à --wf-chart-6).

| Attribut | Description |
|---|---|
| `kind` | bar (défaut), line, pie |
| `label` | Titre du graphique (aussi son nom accessible) |
| `series` | Noms des séries, séparés par | (une colonne de valeurs chacune) |
| `height` | Hauteur en px (défaut 200) |
| `horizontal` | Barres horizontales (libellés longs) |
| `stacked` | Barres empilées (plusieurs séries) |
| `values` | Affiche les valeurs sur les barres, les points ou les parts |
| `unit` | Unité ajoutée aux valeurs affichées (ex. j, %) |
| `empty` | Message d'état vide (affiché si le contenu n'a aucune ligne) |

```html
<wf-chart kind="bar" label="Jours ouvrés d'absence par service" values unit="j">
  Service des études | 2
  Service logistique | 9
  Direction | 4
</wf-chart>
<wf-chart kind="bar" stacked series="Congé annuel|Maladie|Congé exceptionnel" label="Jours pris par année">
  2026 | 6 | 0 | 0
  2027 | 5 | 3 | 2
</wf-chart>
<wf-chart kind="bar" horizontal values label="Demandes par état">
  Brouillon | 1
  Soumise | 1
  Validée | 4
  Refusée | 1
</wf-chart>
<wf-chart kind="line" label="Demandes par mois" series="2026|2027"></wf-chart>
<wf-chart kind="pie" label="Répartition par type" values>
  Congé annuel | 11
  Maladie | 3
  Congé exceptionnel | 2
</wf-chart>
```

### `<wf-calendar>`

Calendrier : éléments placés sur des jours (vue mois, semaine ou liste) ; avec lanes, planning (une rangée par ligne, les jours en colonnes). Contenu : une ligne par élément, « début | fin | libellé [| ligne] [| série] » (AAAA-MM-JJ, ou AAAA-MM-JJTHH:MM en heure locale ; fin vide = un jour ou un instant ; fin d'une date incluse, fin d'une date-heure exclue ; Libellé@lien ; * devant = élément sélectionné ; \| dans un libellé). La cellule « ligne » existe si lanes est donné, « série » si series est donné. Sans contenu : éléments fictifs. Couleurs dans l'ordre des séries (--wf-chart-1 à --wf-chart-6).

| Attribut | Description |
|---|---|
| `view` | month (défaut), week, list |
| `date` | Un jour de la période affichée (AAAA-MM-JJ) ; défaut : today, sinon le jour du premier élément |
| `today` | Jour marqué « aujourd'hui » (AAAA-MM-JJ) ; aucun par défaut (rendu déterministe) |
| `lanes` | Lignes du planning, dans l'ordre : Baobab|Teranga ; une rangée par ligne, les jours en colonnes |
| `series` | Séries de couleur, dans l'ordre (couleur = rang) : Brouillon|Soumise|Validée |
| `label` | Titre du calendrier (aussi son nom accessible) |
| `empty` | Message si aucun élément (contenu vide) |

```html
<wf-calendar view="month" date="2027-01-04" today="2027-01-04" label="Absences de janvier" series="Brouillon|Soumise|Validée">
  2026-12-28 | 2027-01-05 | Fatou Ndiaye — congé | Validée
  2027-01-11 | 2027-01-13 | Mariama Ba — maladie | Validée
  2027-01-18 | 2027-01-22 | Awa Diop — formation | Soumise
  2027-01-25 | 2027-02-05 | Moussa Fall — congé annuel@#conge-moussa | Soumise
  2027-01-18T09:00 | 2027-01-18T12:00 | Entretien annuel | Brouillon
</wf-calendar>
<wf-calendar view="week" date="2027-01-04" today="2027-01-04" label="Planning des salles" lanes="Baobab|Teranga|Salle du conseil" series="Brouillon|Soumise|Validée|Rejetée">
  2027-01-05T10:00 | 2027-01-05T11:00 | Point projet SI@#point-projet | Baobab | Soumise
  *2027-01-06T09:00 | 2027-01-06T12:00 | Comité de direction | Teranga | Validée
  2027-01-07 | 2027-01-08 | Séminaire | Teranga | Brouillon
</wf-calendar>
<wf-calendar view="list" date="2027-01-04" label="Prochaines réservations" lanes="Baobab|Teranga">
  2027-01-05T10:00 | 2027-01-05T11:00 | Point projet SI | Baobab
  2027-01-06T09:00 | 2027-01-06T12:00 | Comité de direction | Teranga
</wf-calendar>
```

### `<wf-wizard>`

Assistant : parcours guidé en étapes (enfants wf-step) ; une étape visible à la fois, indicateur d'étapes cliquable, Précédent / Suivant ; à la dernière étape, les boutons du slot actions remplacent Suivant.

| Attribut | Description |
|---|---|
| `current` | Étape affichée au départ (à partir de 1) |
| `label` | Titre de l'assistant (aussi son nom accessible) |
| `previous` | Libellé du bouton Précédent (défaut « Précédent ») |
| `next` | Libellé du bouton Suivant (défaut « Suivant ») |
| `expanded` | Toutes les étapes l'une sous l'autre (relecture, impression) |

Slots : `actions` (Boutons de fin, montrés à la dernière étape à la place de Suivant)

```html
<wf-wizard current="2" label="Nouvelle demande d'achat">
  <wf-step label="Besoin" description="Ce qu'il faut acheter et pourquoi">
    <wf-input label="Objet" required></wf-input>
    <wf-select label="Catégorie" options="Fournitures|Informatique|Mobilier"></wf-select>
  </wf-step>
  <wf-step label="Lignes" description="Une ligne par article">
    <wf-table columns="Désignation|Quantité|Prix unitaire" rows="2"></wf-table>
  </wf-step>
  <wf-step label="Devis" optional>
    <wf-input type="file" label="Devis du fournisseur"></wf-input>
  </wf-step>
  <wf-step label="Récapitulatif">
    <wf-placeholder kind="text" lines="3"></wf-placeholder>
  </wf-step>
  <wf-button slot="actions" ghost>Abandonner</wf-button>
  <wf-button slot="actions">Enregistrer en brouillon</wf-button>
  <wf-button slot="actions" primary>Soumettre la demande</wf-button>
</wf-wizard>
```

### `<wf-step>`

Étape d'un wf-wizard : son contenu est le panneau de l'étape.

| Attribut | Description |
|---|---|
| `label` | Nom de l'étape |
| `description` | Ce qu'on y fait (sous le titre de l'étape) |
| `optional` | Étape conditionnelle (marquée « si nécessaire ») |

### `<wf-timeline>`

Chronologie / historique. Contenu : une ligne par événement, « Date | Titre | Détail » (HTML autorisé) ; * devant = événement en cours.

```html
<wf-timeline>
  30/11 09:12 | Demande créée | par Awa Diop
  30/11 10:40 | Validée par le gestionnaire
  *Aujourd'hui | En attente de la salle
</wf-timeline>
```

### `<wf-empty>`

État vide : icône, titre, explication et action.

| Attribut | Description |
|---|---|
| `icon` | Icône (défaut inbox) |
| `title` | Titre |

Slots : `actions` (Boutons)

```html
<wf-empty title="Aucune réservation" icon="calendar">Vos prochaines réservations apparaîtront ici.<wf-button slot="actions" primary icon="plus">Réserver une salle</wf-button></wf-empty>
```

### `<wf-marker>`

Annotation numérotée : pastille seule, ou cadre autour du contenu avec la pastille en coin. Se détaille dans wf-specs ; masquée avec les notes.

| Attribut | Description |
|---|---|
| `n` | Numéro ou lettre affiché |
| `title` | Info-bulle |

```html
<wf-marker n="1"><wf-input type="search" placeholder="Rechercher…"></wf-input></wf-marker>
Texte avec une pastille <wf-marker n="2"></wf-marker> en ligne.
```

### `<wf-specs>`

Spécifications des annotations : liste numérotée « Titre | Détail » (HTML autorisé), à côté ou sous l'écran. Masquée avec les notes.

| Attribut | Description |
|---|---|
| `title` | Titre du panneau (défaut « Annotations ») |
| `start` | Premier numéro (défaut 1) |

```html
<wf-specs>
  Recherche | Plein texte sur l'objet et la salle ; déclenchée après 3 caractères.
  Tableau | Tri par date croissante ; 20 lignes par page.
</wf-specs>
```

### `<wf-states>`

Variantes d'un même bloc ou écran (chargement, vide, erreur, rempli) avec un sélecteur. Enfants <wf-state label="…">. La classe wf-states-all sur <html> (export --all-states) les montre toutes.

| Attribut | Description |
|---|---|
| `label` | Libellé du sélecteur (défaut « État ») |

```html
<wf-states>
  <wf-state label="Rempli" active><wf-table columns="Date|Salle" rows="2"></wf-table></wf-state>
  <wf-state label="Vide"><wf-empty title="Aucune réservation"></wf-empty></wf-state>
  <wf-state label="Erreur"><wf-alert variant="error">Le service ne répond pas.</wf-alert></wf-state>
</wf-states>
```

### `<wf-state>`

Une variante de wf-states.

| Attribut | Description |
|---|---|
| `label` | Nom de l'état |
| `active` | État affiché au départ |

### `<wf-device>`

Cadre d'appareil (mobile, tablette, navigateur) : le contenu s'y adapte comme sur un petit écran (requêtes de conteneur).

| Attribut | Description |
|---|---|
| `type` | mobile (défaut), tablet ou desktop |
| `width` | Largeur de l'écran en px |
| `height` | Hauteur minimale de l'écran en px |
| `url` | Adresse affichée (desktop) |
| `label` | Légende sous l'appareil |

```html
<wf-device type="mobile" height="420">
  <wf-heading title="Mes réservations"></wf-heading>
  <wf-list avatar rows="3"></wf-list>
</wf-device>
```

### `<wf-flow>`

Carte des écrans (parcours), diagramme d'états ou de relations : boîtes reliées par des flèches, disposées par étapes. Contenu : une ligne par lien « A > B » ou « A > B : libellé », ou une boîte seule « A » ; Écran@page.html rend la boîte cliquable. Mise en évidence : *Nom = boîte mise en avant, +Nom = boîte nouvelle ou proposée, !Nom = état final (double cadre) ; la marque vaut pour toutes les apparitions de la boîte et les marques se cumulent (*!Nom) ; \*, \+, \! ou \@ pour ces caractères en texte. « A => B » = flèche mise en avant, « A ~> B » = flèche nouvelle ou proposée. Les libellés de flèches se décalent le long de leur flèche pour ne pas se chevaucher.

| Attribut | Description |
|---|---|
| `height` | Hauteur minimale en px |

```html
<wf-flow>
  Connexion > Tableau de bord@#
  Tableau de bord@# > Nouvelle réservation : + Réserver
  Nouvelle réservation > Confirmation
  Confirmation > Tableau de bord@# : Retour
</wf-flow>
<wf-flow>
  Brouillon > Soumise : soumettre
  *Soumise => Validée : valider
  Soumise ~> Rejetée : rejeter
  Validée > +Archivée
  !Rejetée
  !Archivée
</wf-flow>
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

### `<app-timeslots>`

Créneaux horaires d'une salle : libres, occupés (barrés) et choisis.

| Attribut | Description |
|---|---|
| `label` | Libellé au-dessus de la grille |
| `slots` | Créneaux : 08:00|09:00|10:00 ; « * » devant = occupé, « + » devant = choisi |

```html
<app-timeslots label="Créneaux du 30/11" slots="08:00|*09:00|*10:00|+11:00|14:00|15:00"></app-timeslots>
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

