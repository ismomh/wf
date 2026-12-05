// Vocabulaire d'extension d'une application JSON : attributs et composants qu'une plateforme ajoute au
// format de wf (ex. defar : composant field, attributs bind, transition, roles…). Fonctions pures, sans
// accès disque : fusion des vocabulaires, contrôle, schéma composé, rendu de repli, validation.
//
// Format (rubrique "extensions" de app.json, ou fichier séparé ; voir README, « Vocabulaire d'extension ») :
// {
//   "name": "defar", "description": "…",
//   "$defs":      { "chemin": { JSON Schema } },                        définitions partagées (#/$defs/chemin)
//   "attributes": { "*": { "roles": { JSON Schema } }, "button": { "transition": { … } } },
//   "components": { "field": { "description": "…", "attributes": { "bind": { … } }, "required": ["bind"],
//                              "render": { "as": "input", "attributes": { "label": ["{label}", "{bind|label}"] } } } },
//   "render":     { "table": { "columns": "{bind|label}" } },            attributs de repli des composants wf
//   "lookup":     { "bind": { "objet": { "label": "Objet", "required": true } } }   données pour les gabarits
// }
import { validate } from './validate.mjs';

/** Attributs HTML acceptés sur tout composant, en plus des siens (repris par schema.mjs). */
export const GLOBAL_ATTRS = ['id', 'class', 'style', 'title', 'lang', 'hidden', 'href', 'slot'];
export const ATTR_NAME = '^[a-z][a-z0-9]*(-[a-z0-9]+)*$';
const COMPONENT_NAME = '^(?!wf-)[a-z][a-z0-9]*(-[a-z0-9]+)*$';
const RESERVED = new Set(['content', 'slots']);

/** Méta-schéma de la rubrique "extensions" (intégré à wf-app.schema.json, $defs/extensions). */
export function extensionsMetaSchema() {
  const template = {
    description: 'Gabarit : constante, ou chaîne avec {attribut}, {attribut.champ} (table lookup), {attribut|label} ou {attribut|humanize} ; liste = premier gabarit défini.',
    anyOf: [{ type: ['string', 'number', 'boolean'] }, { type: 'array', items: { type: ['string', 'number', 'boolean'] } }],
  };
  const schemaMap = {
    type: 'object', description: 'Attributs : nom → JSON Schema de la valeur',
    propertyNames: { pattern: ATTR_NAME, not: { enum: ['content', 'slots'] } },
    additionalProperties: { type: ['object', 'boolean'] },
  };
  const templates = { type: 'object', propertyNames: { pattern: ATTR_NAME }, additionalProperties: template };
  const vocabulary = {
    type: 'object', additionalProperties: false,
    description: 'Vocabulaire d\'extension : attributs et composants ajoutés par une plateforme (seuls ceux déclarés sont acceptés).',
    properties: {
      $schema: { type: 'string' },
      name: { type: 'string', description: 'Nom du vocabulaire (ex. defar)' },
      description: { type: 'string' },
      version: { type: 'string' },
      $defs: { type: 'object', description: 'Définitions partagées, citées par { "$ref": "#/$defs/nom" }', additionalProperties: { type: ['object', 'boolean'] } },
      attributes: {
        type: 'object', description: 'Attributs ajoutés aux composants de wf : "*" (tous) ou nom de composant (button, wf-table…) → attributs',
        propertyNames: { pattern: '^(\\*|[a-z][a-z0-9]*(-[a-z0-9]+)*)$' },
        additionalProperties: schemaMap,
      },
      components: {
        type: 'object', description: 'Composants ajoutés (sans préfixe wf-) → déclaration',
        propertyNames: { pattern: COMPONENT_NAME },
        additionalProperties: {
          type: 'object', additionalProperties: false,
          properties: {
            description: { type: 'string' },
            attributes: schemaMap,
            required: { type: 'array', items: { type: 'string' }, uniqueItems: true },
            render: {
              type: 'object', additionalProperties: false, description: 'Rendu de repli par un composant de wf (ou du projet)',
              properties: { as: { ...template, description: 'Composant de repli (gabarit) : input, select, wf-table, app-x…' }, attributes: templates },
            },
          },
        },
      },
      render: {
        type: 'object', description: 'Attributs de repli des composants de wf, calculés quand ils sont absents : composant → attribut → gabarit',
        additionalProperties: templates,
      },
      lookup: {
        type: 'object', description: 'Données des gabarits : attribut → valeur → { champ: valeur } (ex. bind → objet → { label, required })',
        additionalProperties: { type: 'object', additionalProperties: { type: 'object' } },
      },
    },
  };
  return { anyOf: [{ type: 'string', description: 'Fichier de vocabulaire (JSON), relatif à app.json' }, vocabulary, { type: 'array', items: { anyOf: [{ type: 'string' }, vocabulary] } }] };
}

const short = (n) => n.replace(/^wf-/, '');
const empty = () => ({ name: '', description: '', $defs: {}, attributes: {}, components: {}, render: {}, lookup: {} });

/**
 * Fusionne des vocabulaires (dans l'ordre : les suivants complètent ou remplacent les précédents).
 * Les noms de composants de wf sont ramenés à leur forme courte (wf-button → button).
 */
export function mergeExtensions(list) {
  const out = empty();
  for (const v of list.filter(Boolean)) {
    if (v.name) out.name = out.name ? `${out.name} + ${v.name}` : v.name;
    if (v.description && !out.description) out.description = v.description;
    Object.assign(out.$defs, v.$defs);
    for (const [c, attrs] of Object.entries(v.attributes || {})) out.attributes[c === '*' ? c : short(c)] = { ...out.attributes[c === '*' ? c : short(c)], ...attrs };
    Object.assign(out.components, v.components);
    for (const [c, t] of Object.entries(v.render || {})) out.render[short(c)] = { ...out.render[short(c)], ...t };
    for (const [a, values] of Object.entries(v.lookup || {})) {
      out.lookup[a] ||= {};
      for (const [k, data] of Object.entries(values)) out.lookup[a][k] = { ...out.lookup[a][k], ...data };
    }
  }
  return out;
}

/** Fusionne deux tables lookup (celle de l'écran complète celle de l'application). */
export function mergeLookup(a = {}, b = {}) {
  const out = {};
  for (const src of [a, b]) for (const [k, values] of Object.entries(src || {})) {
    out[k] ||= {};
    for (const [v, data] of Object.entries(values || {})) out[k][v] = { ...out[k][v], ...data };
  }
  return out;
}

/** Attributs d'extension (nom → schéma) d'un composant (forme courte), « * » compris. */
export function extensionAttrs(ext, name) {
  const comp = ext.components[name];
  return { ...ext.attributes['*'], ...(comp?.attributes || {}), ...ext.attributes[name] };
}

/**
 * Contrôle un vocabulaire fusionné.
 * @param {object} ext  vocabulaire fusionné
 * @param {Map<string, Set<string>>} lib  composants de wf (nom complet → attributs)
 * @param {{ baseDefs?: string[] }} [opts]  noms des définitions du schéma de base (réservés)
 * @returns {string[]} problèmes
 */
export function checkExtensions(ext, lib, { baseDefs = [] } = {}) {
  const problems = [];
  const libShort = new Set([...lib.keys()].map(short));
  for (const [c, attrs] of Object.entries(ext.attributes)) {
    if (c !== '*' && !libShort.has(c) && !ext.components[c]) problems.push(`extensions.attributes : composant inconnu « ${c} »`);
    for (const a of Object.keys(attrs)) {
      if (RESERVED.has(a) || !new RegExp(ATTR_NAME).test(a)) problems.push(`extensions.attributes.${c} : nom d'attribut invalide « ${a} »`);
      else if (c !== '*' && lib.get(`wf-${c}`)?.has(a)) problems.push(`extensions.attributes.${c} : « ${a} » est déjà un attribut de wf-${c}`);
      else if (GLOBAL_ATTRS.includes(a)) problems.push(`extensions.attributes.${c} : « ${a} » est un attribut HTML global`);
    }
  }
  for (const [c, def] of Object.entries(ext.components)) {
    if (!new RegExp(COMPONENT_NAME).test(c)) problems.push(`extensions.components : nom de composant invalide « ${c} »`);
    else if (libShort.has(c)) problems.push(`extensions.components : « ${c} » est déjà un composant de wf`);
    for (const r of def.required || []) if (!(r in extensionAttrs(ext, c))) problems.push(`extensions.components.${c} : attribut obligatoire « ${r} » non déclaré`);
  }
  // Attributs de repli : ils doivent exister sur le composant de wf qui les reçoit (repli constant)
  const fallbackAttrs = (where, comp, map) => {
    const known = lib.get(`wf-${short(comp)}`);
    if (!known) return;
    for (const a of Object.keys(map || {})) if (!known.has(a) && !GLOBAL_ATTRS.includes(a) && !/^(data|aria)-/.test(a)) problems.push(`${where} : « ${a} » n'est pas un attribut de wf-${short(comp)}`);
  };
  for (const [c, def] of Object.entries(ext.components)) {
    const as = def.render?.as;
    if (typeof as === 'string' && !as.includes('{')) fallbackAttrs(`extensions.components.${c}.render.attributes`, as, def.render.attributes);
  }
  for (const [c, map] of Object.entries(ext.render)) {
    if (!libShort.has(c)) problems.push(`extensions.render : composant de wf inconnu « ${c} »`);
    else fallbackAttrs(`extensions.render.${c}`, c, map);
  }
  for (const d of Object.keys(ext.$defs)) if (baseDefs.includes(d) || d.startsWith('wf-') || d.startsWith('ext:')) problems.push(`extensions.$defs : « ${d} » est réservé`);
  return problems;
}

/**
 * Schéma de l'application composé avec un vocabulaire : attributs d'extension ajoutés aux composants de wf,
 * composants d'extension ajoutés à $defs (« ext:nom ») et à la liste des composants. Le résultat reste strict.
 * @param {object} base  wf-app.schema.json
 * @param {object} ext   vocabulaire fusionné (mergeExtensions)
 */
export function composeSchema(base, ext) {
  const s = structuredClone(base);
  delete s.$id; // schéma propre à l'application : ne pas reprendre l'identifiant du schéma de wf
  if (ext.name) s.title = `${s.title} + extensions ${ext.name}`;
  Object.assign(s.$defs, structuredClone(ext.$defs));
  for (const [name, def] of Object.entries(s.$defs)) {
    if (!name.startsWith('wf-')) continue;
    const obj = def.anyOf?.find((x) => x.type === 'object');
    if (!obj) continue;
    const add = { ...ext.attributes['*'], ...ext.attributes[short(name)] };
    for (const [a, schema] of Object.entries(add)) {
      if (a in obj.properties) continue;
      obj.properties[a] = structuredClone(schema);
      obj.propertyNames.anyOf[0].enum.push(a);
    }
  }
  for (const [c, def] of Object.entries(ext.components)) {
    const attrs = extensionAttrs(ext, c);
    const props = {
      content: { $ref: '#/$defs/nodes', description: 'Contenu' },
      slots: { $ref: '#/$defs/slots' },
      ...structuredClone(attrs),
    };
    const names = [...Object.keys(props), ...GLOBAL_ATTRS.filter((k) => !(k in props))];
    const object = { type: 'object', properties: props, propertyNames: { anyOf: [{ enum: names }, { pattern: '^(data|aria)-' }] } };
    if (def.required?.length) object.required = def.required;
    s.$defs[`ext:${c}`] = {
      description: def.description || `Composant d'extension ${c}`,
      anyOf: def.required?.length ? [object] : [{ type: 'null' }, { type: 'boolean' }, { type: 'string' }, { type: 'array' }, object],
    };
    s.$defs.component.properties[c] = { $ref: `#/$defs/ext:${c}` };
  }
  return s;
}

/**
 * Valide une application contre le schéma composé avec son vocabulaire.
 * @param {object} spec  application ({ app, screens, extensions })
 * @param {object} base  wf-app.schema.json
 * @param {object} [ext] vocabulaire fusionné ; par défaut, spec.extensions s'il est un objet (ou une liste d'objets)
 * @returns {Array<{ path, message }>}
 */
export function validateApp(spec, base, ext) {
  if (!ext) {
    const list = Array.isArray(spec?.extensions) ? spec.extensions : [spec?.extensions];
    if (list.some((x) => typeof x === 'string')) throw new Error('validateApp : vocabulaire dans un fichier séparé, le charger et le passer en troisième argument');
    ext = mergeExtensions(list);
  }
  return validate(composeSchema(base, ext), spec);
}

/** Valide la valeur d'un attribut d'extension contre son schéma (avec les $defs du vocabulaire). */
export function checkValue(ext, schema, value) {
  return validate(schema, value, { root: { $defs: ext.$defs } });
}

// --- Gabarits de rendu ------------------------------------------------------------

/** Libellé lisible d'un chemin : « demandeur.nomComplet » → « Nom complet ». */
export function humanize(v) {
  const last = String(v).split('.').pop().replace(/[_-]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().trim();
  return last.charAt(0).toUpperCase() + last.slice(1);
}

function expr(e, body, lookup) {
  const m = e.trim().match(/^([a-z][a-z0-9-]*)(?:\.([\w-]+))?(?:\|(\w+))?$/);
  if (!m) return undefined;
  const [, attr, field, filter] = m;
  const v = body[attr];
  if (v === undefined || v === null) return undefined;
  const each = (fn) => {
    if (!Array.isArray(v)) return fn(v);
    const r = v.map(fn);
    return r.some((x) => x === undefined) ? undefined : r;
  };
  let out = field ? each((x) => lookup?.[attr]?.[String(x)]?.[field]) : v;
  if (out === undefined) return undefined;
  if (filter === 'label') out = each((x) => lookup?.[attr]?.[String(x)]?.label ?? humanize(x));
  else if (filter === 'humanize') out = each(humanize);
  else if (filter) return undefined;
  return out;
}

/**
 * Évalue un gabarit contre les attributs d'un nœud. Liste = premier gabarit défini ; « {x} » seul garde le type
 * de la valeur (booléen, liste) ; dans une chaîne, chaque {…} doit être défini. undefined = attribut omis.
 */
export function evalTemplate(tpl, body, lookup) {
  if (Array.isArray(tpl)) {
    for (const t of tpl) { const v = evalTemplate(t, body, lookup); if (v !== undefined) return v; }
    return undefined;
  }
  if (typeof tpl !== 'string') return tpl;
  const whole = tpl.match(/^\{([^{}]+)\}$/);
  if (whole) return expr(whole[1], body, lookup);
  let missing = false;
  const s = tpl.replace(/\{([^{}]+)\}/g, (_, e) => {
    const v = expr(e, body, lookup);
    if (v === undefined) { missing = true; return ''; }
    return Array.isArray(v) ? v.join(', ') : String(v);
  });
  return missing ? undefined : s;
}

/** Attributs calculés par une table de gabarits (attribut → gabarit), sans les valeurs indéfinies. */
export function evalTemplates(map, body, lookup) {
  const out = {};
  for (const [k, t] of Object.entries(map || {})) {
    const v = evalTemplate(t, body, lookup);
    if (v !== undefined && v !== null && v !== false) out[k] = v;
  }
  return out;
}
