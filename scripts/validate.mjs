// Validateur JSON Schema minimal, sans dépendance : sert à vérifier une application JSON contre le schéma
// composé avec son vocabulaire d'extension (voir scripts/extensions.mjs), et les valeurs des attributs
// d'extension dans le générateur.
//
// Mots-clés pris en charge (draft-07 / 2020-12, sous-ensemble) : $ref (interne, « #/… »), type, enum, const,
// anyOf, oneOf, allOf, not, if / then / else, properties, patternProperties, additionalProperties,
// propertyNames, required, minProperties, maxProperties, items (schéma unique), minItems, maxItems,
// uniqueItems, minLength, maxLength, pattern, minimum, maximum, exclusiveMinimum, exclusiveMaximum,
// multipleOf. Les autres mots-clés (format, description, title, default, examples…) sont ignorés.

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const isType = (v, t) => t === typeOf(v) || (t === 'number' && typeof v === 'number');
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const show = (v) => { const s = JSON.stringify(v); return s && s.length > 60 ? `${s.slice(0, 57)}…` : s; };

/** Résout une référence interne « #/$defs/nom » (pointeur JSON). */
function resolveRef(root, ref) {
  if (!ref.startsWith('#')) throw new Error(`référence externe non prise en charge : ${ref}`);
  return ref.slice(1).split('/').filter(Boolean)
    .map((p) => decodeURIComponent(p).replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((s, k) => { if (s == null || !(k in s)) throw new Error(`référence introuvable : ${ref}`); return s[k]; }, root);
}

/**
 * Valide data contre schema.
 * @returns {Array<{ path: string, message: string }>} erreurs (vide si valide) ; path au format « /screens/0/content ».
 */
export function validate(schema, data, { root = schema } = {}) {
  const errors = [];
  check(schema, data, '', errors, root);
  return errors;
}

function check(s, v, path, errors, root) {
  if (s === true || s === undefined) return;
  if (s === false) { errors.push({ path, message: 'valeur interdite' }); return; }
  const err = (message) => errors.push({ path, message });
  if (s.$ref) check(resolveRef(root, s.$ref), v, path, errors, root);
  if (s.type) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    if (!types.some((t) => isType(v, t))) { err(`type attendu : ${types.join(' ou ')} (trouvé : ${typeOf(v)})`); return; }
  }
  if (s.enum && !s.enum.some((x) => equal(x, v))) err(`valeur ${show(v)} hors de la liste : ${s.enum.map(show).join(', ')}`);
  if ('const' in s && !equal(s.const, v)) err(`valeur attendue : ${show(s.const)}`);
  const sub = (schema, value = v, p = path) => { const e = []; check(schema, value, p, e, root); return e; };
  if (s.anyOf) {
    const results = s.anyOf.map((x) => sub(x));
    if (!results.some((e) => !e.length)) {
      // Erreur la plus parlante : celle de la branche du bon type qui va le plus loin
      const best = results.filter((e) => !e.every((x) => x.path === path && /^type attendu/.test(x.message)))
        .sort((a, b) => Math.max(...b.map((x) => x.path.length)) - Math.max(...a.map((x) => x.path.length)))[0];
      if (best) errors.push(...best); else err('valeur non conforme (aucune des formes attendues)');
    }
  }
  if (s.oneOf) {
    const results = s.oneOf.map((x) => sub(x));
    const ok = results.filter((e) => !e.length).length;
    if (ok === 0) errors.push(...(results.find((e) => !e.every((x) => /^type attendu/.test(x.message))) || [{ path, message: 'valeur non conforme (aucune des formes attendues)' }]));
    else if (ok > 1) err('valeur ambiguë (plusieurs formes possibles, une seule attendue)');
  }
  if (s.allOf) for (const x of s.allOf) check(x, v, path, errors, root);
  if (s.not && !sub(s.not).length) err(s.not.description ? `interdit : ${s.not.description}` : 'valeur interdite (not)');
  if (s.if) {
    if (!sub(s.if).length) { if (s.then) check(s.then, v, path, errors, root); } else if (s.else) check(s.else, v, path, errors, root);
  }
  const t = typeOf(v);
  if (t === 'object') {
    const keys = Object.keys(v);
    for (const k of s.required || []) if (!(k in v)) err(`propriété obligatoire manquante : « ${k} »`);
    if (s.minProperties !== undefined && keys.length < s.minProperties) err(`au moins ${s.minProperties} propriété(s) attendue(s)`);
    if (s.maxProperties !== undefined && keys.length > s.maxProperties) err(`au plus ${s.maxProperties} propriété(s) attendue(s)`);
    for (const k of keys) {
      const p = `${path}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`;
      if (s.propertyNames) {
        const e = sub(s.propertyNames, k, p);
        if (e.length) { errors.push({ path: p, message: `nom non autorisé : « ${k} »` }); continue; }
      }
      let matched = false;
      if (s.properties && k in s.properties) { matched = true; check(s.properties[k], v[k], p, errors, root); }
      for (const [re, ps] of Object.entries(s.patternProperties || {})) {
        if (new RegExp(re, 'u').test(k)) { matched = true; check(ps, v[k], p, errors, root); }
      }
      if (!matched && s.additionalProperties !== undefined) {
        if (s.additionalProperties === false) errors.push({ path: p, message: `propriété non autorisée : « ${k} »` });
        else check(s.additionalProperties, v[k], p, errors, root);
      }
    }
  } else if (t === 'array') {
    if (s.items && typeof s.items === 'object' && !Array.isArray(s.items)) v.forEach((x, i) => check(s.items, x, `${path}/${i}`, errors, root));
    if (s.minItems !== undefined && v.length < s.minItems) err(`au moins ${s.minItems} élément(s) attendu(s)`);
    if (s.maxItems !== undefined && v.length > s.maxItems) err(`au plus ${s.maxItems} élément(s) attendu(s)`);
    if (s.uniqueItems && new Set(v.map((x) => JSON.stringify(x))).size !== v.length) err('éléments en double');
  } else if (t === 'string') {
    const n = [...v].length;
    if (s.minLength !== undefined && n < s.minLength) err(`au moins ${s.minLength} caractère(s) attendu(s)`);
    if (s.maxLength !== undefined && n > s.maxLength) err(`au plus ${s.maxLength} caractère(s) attendu(s)`);
    if (s.pattern && !new RegExp(s.pattern, 'u').test(v)) err(`« ${v} » ne respecte pas le motif ${s.pattern}`);
  } else if (t === 'number' || t === 'integer') {
    if (s.minimum !== undefined && v < s.minimum) err(`minimum : ${s.minimum}`);
    if (s.maximum !== undefined && v > s.maximum) err(`maximum : ${s.maximum}`);
    if (s.exclusiveMinimum !== undefined && v <= s.exclusiveMinimum) err(`doit être > ${s.exclusiveMinimum}`);
    if (s.exclusiveMaximum !== undefined && v >= s.exclusiveMaximum) err(`doit être < ${s.exclusiveMaximum}`);
    if (s.multipleOf && Math.abs(v / s.multipleOf - Math.round(v / s.multipleOf)) > 1e-9) err(`doit être un multiple de ${s.multipleOf}`);
  }
}
