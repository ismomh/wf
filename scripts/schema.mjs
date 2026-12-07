// Construit wf-app.schema.json (JSON Schema du format « application en JSON ») depuis le registre
// des composants. Appelé par check.mjs ; utilisé par generate.mjs pour valider et par les éditeurs
// (VS Code…) pour la complétion via "$schema".

import { GLOBAL_ATTRS, extensionsMetaSchema } from './extensions.mjs';

export const SCHEMA_URL = 'https://ismomh.github.io/wf/wf-app.schema.json';

/** Attributs HTML acceptés sur tout composant, en plus des siens. */
export { GLOBAL_ATTRS };

/**
 * @param {Array<{name, description, attrs, slots}>} metas  composants de la bibliothèque (wf-*)
 * @param {string} version
 * @param {string[]} [icons]  noms des icônes de la bibliothèque (WF.icons)
 */
export function buildSchema(metas, version, icons = []) {
  const attrValue = (description) => ({
    description,
    anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'array', items: { type: ['string', 'number'] } }],
  });
  const defs = {
    nodes: {
      description: 'Liste de nœuds : chaînes (HTML) ou composants.',
      anyOf: [{ $ref: '#/$defs/node' }, { type: 'array', items: { anyOf: [{ $ref: '#/$defs/node' }, { $ref: '#/$defs/cells' }] } }],
    },
    cells: { description: 'Ligne de tableau : cellules (HTML).', type: 'array', items: { type: ['string', 'number'] } },
    node: {
      description: 'Chaîne = HTML ; objet à une seule clé = composant ({ "card": { "title": "…", "content": [...] } }). Le préfixe wf- est optionnel.',
      anyOf: [{ type: 'string' }, { $ref: '#/$defs/component' }],
    },
    slots: { type: 'object', description: 'Slots nommés : { "actions": [...] }', additionalProperties: { $ref: '#/$defs/nodes' } },
    genericBody: {
      description: 'Composant de projet (app-*…) : attributs libres, content, slots.',
      anyOf: [
        { type: 'null' }, { type: 'boolean' }, { type: 'string' }, { type: 'array' },
        { type: 'object', properties: { content: { $ref: '#/$defs/nodes' }, slots: { $ref: '#/$defs/slots' } } },
      ],
    },
    lookup: {
      type: 'object', description: 'Données des gabarits de rendu du vocabulaire d\'extension : attribut → valeur → { champ: valeur }',
      additionalProperties: { type: 'object', additionalProperties: { type: 'object' } },
    },
    extensions: {
      description: 'Vocabulaire d\'extension (attributs et composants d\'une plateforme) : objet, fichier JSON ou liste. Ce schéma ne vérifie que sa forme : valider l\'application avec le schéma composé (wf generate --schema, ou composeSchema / validateApp de scripts/extensions.mjs).',
      ...extensionsMetaSchema(),
    },
  };
  const componentProps = {};
  for (const m of metas) {
    const short = m.name.replace(/^wf-/, '');
    const props = {
      content: { $ref: '#/$defs/nodes', description: 'Contenu (corps / libellé)' },
      slots: m.slots && Object.keys(m.slots).length
        ? { type: 'object', additionalProperties: false, properties: Object.fromEntries(Object.entries(m.slots).map(([k, v]) => [k, { $ref: '#/$defs/nodes', description: v }])) }
        : { $ref: '#/$defs/slots' },
    };
    for (const [k, v] of Object.entries(m.attrs || {})) props[k] = attrValue(v);
    const names = [...Object.keys(props), ...GLOBAL_ATTRS.filter((k) => !(k in props))];
    defs[m.name] = {
      description: m.description,
      anyOf: [
        { type: 'null' }, { type: 'boolean' },
        { type: 'string', description: 'Contenu (HTML)' },
        { type: 'array', description: 'Contenu (nœuds)' },
        { type: 'object', properties: props, propertyNames: { anyOf: [{ enum: names }, { pattern: '^(data|aria)-' }] } },
      ],
    };
    componentProps[short] = { $ref: `#/$defs/${m.name}` };
    componentProps[m.name] = { $ref: `#/$defs/${m.name}` };
  }
  defs.component = {
    type: 'object', minProperties: 1, maxProperties: 1,
    properties: componentProps,
    patternProperties: { '^[a-z][a-z0-9]*-[a-z0-9-]+$': { $ref: '#/$defs/genericBody' } },
    additionalProperties: false,
  };
  const BADGE = { type: ['string', 'number'], description: 'Compteur dans le menu latéral : 3 (discret), "!3" (pastille d\'accent), "!" (point seul)' };
  const menuEntry = {
    type: 'object', required: ['label'], additionalProperties: false,
    properties: {
      label: { type: 'string' }, icon: { type: 'string' }, href: { type: 'string' },
      group: { type: 'string', description: 'Groupe du menu latéral' },
      badge: BADGE,
    },
  };
  if (icons.length) {
    defs.icons = {
      description: 'Icônes connues de la bibliothèque (WF.icons), pour les attributs icon (et name de wf-icon). Un projet peut en ajouter (WF.icons.nom = \'<path …/>\' dans ses scripts) et les déclarer dans app.icons ; une icône inconnue s\'affiche comme un carré en pointillés.',
      enum: [...icons].sort(),
    };
  }
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    $id: SCHEMA_URL,
    title: `Application wf v${version}`,
    description: 'Décrit une application (layout, menu, écrans) ; `npm run generate -- app.json` génère les pages HTML et la carte des écrans.',
    type: 'object',
    required: ['app', 'screens'],
    additionalProperties: false,
    properties: {
      $schema: { type: 'string' },
      extensions: { $ref: '#/$defs/extensions' },
      app: {
        type: 'object', required: ['name'], additionalProperties: false,
        properties: {
          name: { type: 'string', description: 'Nom de l\'application (menu, titre des pages)' },
          icon: { type: 'string', description: 'Icône du logo' },
          icons: { type: 'array', items: { type: 'string' }, description: 'Icônes ajoutées par le projet (WF.icons.nom = … dans ses scripts) : le générateur signale toute autre icône inconnue de la bibliothèque ($defs.icons). Sans cette liste, le contrôle est omis quand le projet charge des scripts.' },
          theme: { type: 'string', description: 'Thème des pages : sketch, clean ou thème du projet' },
          themes: { type: 'array', items: { type: 'string' }, description: 'Thèmes du projet proposés dans la barre d\'outils' },
          lang: { type: 'string', description: 'Langue des pages (défaut fr)' },
          user: { type: 'string', description: 'Utilisateur connecté (barre du haut)' },
          lib: { type: 'string', description: 'Dossier de wf.js / wf.css : "cdn" (défaut, jsDelivr) ou chemin, ex. "../../lib/"' },
          styles: { type: 'array', items: { type: 'string' }, description: 'Feuilles CSS du projet' },
          scripts: { type: 'array', items: { type: 'string' }, description: 'Scripts du projet (composants JS)' },
          imports: { type: 'array', items: { type: 'string' }, description: 'Fichiers de composites (<wf-define>) à importer' },
          shell: { type: 'string', description: 'Nom du composite de layout généré (défaut app-layout)' },
          layout: {
            type: 'object', description: 'Attributs de <wf-layout>', additionalProperties: false,
            properties: {
              'sidebar-width': { type: 'number' }, side: { enum: ['left', 'right'] },
              'full-header': { type: 'boolean' }, height: { type: 'number' },
            },
          },
          header: { $ref: '#/$defs/nodes', description: 'Contenu de la barre du haut, à droite (boutons…)' },
          sidebar: { $ref: '#/$defs/nodes', description: 'Contenu du bas du menu latéral' },
          collapsible: {
            description: 'Menu latéral repliable (bouton en bas, Cmd/Ctrl+\\) : true, ou clé de mémorisation de l\'état (attribut remember de wf-sidebar)',
            anyOf: [{ type: 'boolean' }, { type: 'string', minLength: 1 }],
          },
          menu: { type: 'array', items: menuEntry, description: 'Entrées de menu sans écran (ajoutées après les écrans)' },
          toolbar: { type: 'boolean', description: 'Ajouter <wf-toolbar> aux pages (défaut true)' },
          flow: {
            description: 'Carte des écrans (flow.html) déduite des liens : false pour s\'en passer, ou { file, title, icon, group }',
            anyOf: [{ type: 'boolean' }, { type: 'object', additionalProperties: false, properties: {
              file: { type: 'string', pattern: '\\.html$' }, title: { type: 'string' }, icon: { type: 'string' }, group: { type: 'string' },
            } }],
          },
        },
      },
      screens: {
        type: 'array', minItems: 1,
        items: {
          type: 'object', required: ['file', 'title'], additionalProperties: false,
          properties: {
            file: { type: 'string', pattern: '\\.html$', description: 'Fichier généré, ex. index.html' },
            title: { type: 'string', description: 'Titre de l\'écran (page, menu)' },
            label: { type: 'string', description: 'Libellé dans le menu, si différent du titre' },
            icon: { type: 'string', description: 'Icône dans le menu' },
            group: { type: 'string', description: 'Groupe du menu latéral' },
            badge: BADGE,
            menu: { type: 'boolean', description: 'Afficher dans le menu (défaut true)' },
            theme: { type: 'string', description: 'Thème de cet écran (sinon celui de l\'application)' },
            crumbs: {
              description: 'Fil d\'Ariane : "Accueil@index.html|Page" ou liste',
              anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
            },
            lookup: { $ref: '#/$defs/lookup', description: 'Données des gabarits de rendu propres à cet écran (complètent celles du vocabulaire)' },
            content: { $ref: '#/$defs/nodes' },
          },
        },
      },
    },
    $defs: defs,
  };
}
