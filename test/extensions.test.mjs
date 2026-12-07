// Tests du vocabulaire d'extension (scripts/extensions.mjs, scripts/validate.mjs) : validation, schéma composé,
// rendu de repli par le générateur, aller-retour JSON → HTML de l'aperçu → JSON (restoreNode de l'éditeur).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validate } from '../scripts/validate.mjs';
import { mergeExtensions, checkExtensions, composeSchema, validateApp, evalTemplate, humanize } from '../scripts/extensions.mjs';
import { generateApp } from '../scripts/generate.mjs';
import { parse } from '../editor/html-tree.js';
import { restoreNode } from '../editor/assist.js';

const url = (p) => new URL(`../${p}`, import.meta.url).pathname;
const readJson = async (p) => JSON.parse(await readFile(url(p), 'utf8'));
const base = await readJson('wf-app.schema.json');
const vocab = await readJson('examples/json/plateforme/defar.extensions.json');
const example = await readJson('examples/json/plateforme/app.json');
const tmp = () => mkdtemp(join(tmpdir(), 'wf-ext-'));
async function gen(spec, files = {}) {
  const dir = await tmp();
  for (const [name, content] of Object.entries(files)) await writeFile(join(dir, name), JSON.stringify(content));
  const file = join(dir, 'app.json');
  await writeFile(file, JSON.stringify(spec));
  const r = await generateApp(file);
  return { ...r, byName: Object.fromEntries(r.files.map((f) => [f.path.slice(dir.length + 1), f.content])) };
}
const app = (content, extensions = vocab, screen = {}) => ({ extensions, app: { name: 'T', lib: '../lib/' }, screens: [{ file: 'a.html', title: 'A', ...screen, content }] });

test('validate : sous-ensemble de JSON Schema', () => {
  const s = {
    $defs: { nom: { type: 'string', pattern: '^[a-z]+$' } },
    type: 'object', required: ['a'], additionalProperties: false,
    properties: {
      a: { $ref: '#/$defs/nom' },
      b: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'integer' }, uniqueItems: true, minItems: 1 }] },
      c: { enum: ['x', 'y'] },
      d: { type: 'object', propertyNames: { pattern: '^k' }, additionalProperties: { type: 'number', minimum: 0 } },
      e: { not: { const: 0 }, if: { type: 'number' }, then: { maximum: 10 } },
    },
  };
  assert.deepEqual(validate(s, { a: 'ok', b: [1, 2], c: 'x', d: { k1: 3 }, e: 5 }), []);
  const errs = (v) => validate(s, v).map((e) => `${e.path} ${e.message}`);
  assert.match(errs({})[0], /obligatoire manquante : « a »/);
  assert.match(errs({ a: 'A1' })[0], /^\/a .*motif/);
  assert.match(errs({ a: 'a', z: 1 })[0], /^\/z propriété non autorisée/);
  assert.match(errs({ a: 'a', b: [1, 1] })[0], /^\/b éléments en double/);
  assert.match(errs({ a: 'a', c: 'z' })[0], /hors de la liste/);
  assert.match(errs({ a: 'a', d: { x: 1 } })[0], /^\/d\/x nom non autorisé/);
  assert.match(errs({ a: 'a', d: { k: -1 } })[0], /minimum/);
  assert.equal(errs({ a: 'a', e: 0 }).length, 1);
  assert.match(errs({ a: 'a', e: 11 })[0], /maximum/);
});

test('gabarits : attribut, table lookup, libellé dérivé, listes, alternatives', () => {
  const lookup = { bind: { salle: { label: 'Salle', required: true }, debut: { label: 'Début' } } };
  assert.equal(evalTemplate('{bind}', { bind: 'salle' }, lookup), 'salle');
  assert.equal(evalTemplate('{bind.required}', { bind: 'salle' }, lookup), true);
  assert.equal(evalTemplate('{bind.required}', { bind: 'fin' }, lookup), undefined);
  assert.equal(evalTemplate(['{label}', '{bind|label}'], { bind: 'salle' }, lookup), 'Salle');
  assert.equal(evalTemplate(['{label}', '{bind|label}'], { bind: 'demandeur.nomComplet' }, lookup), 'Nom complet');
  assert.equal(evalTemplate(['{label}', '{bind|label}'], { label: 'X', bind: 'salle' }, lookup), 'X');
  assert.deepEqual(evalTemplate('{bind|label}', { bind: ['salle', 'debut', 'fin'] }, lookup), ['Salle', 'Début', 'Fin']);
  assert.equal(evalTemplate('{screen}.html', { screen: 'detail' }), 'detail.html');
  assert.equal(evalTemplate('{screen}.html', {}), undefined);
  assert.equal(evalTemplate('input', {}), 'input');
  assert.equal(humanize('nomComplet'), 'Nom complet');
});

test('vocabulaire : fusion et contrôles de cohérence', () => {
  const merged = mergeExtensions([vocab, { attributes: { 'wf-button': { badge: { type: 'string' } } }, lookup: { bind: { x: { label: 'X' } } } }]);
  assert.ok(merged.attributes.button.transition && merged.attributes.button.badge, 'wf-button ramené à button, attributs fusionnés');
  assert.equal(merged.lookup.bind.x.label, 'X');
  const lib = new Map([['wf-button', new Set(['primary', 'icon'])], ['wf-input', new Set(['label'])], ['wf-card', new Set(['title'])]]);
  assert.deepEqual(checkExtensions(mergeExtensions([{ attributes: { button: { transition: {} } }, components: { field: { attributes: { bind: {} }, required: ['bind'] } } }]), lib), []);
  const problems = checkExtensions(mergeExtensions([{
    attributes: { inconnu: { x: {} }, button: { primary: {}, id: {} } },
    components: { card: {}, champ: { required: ['bind'] } },
    render: { nope: { a: '{b}' }, button: { badge: '{x}' } },
  }, { components: { zone: { render: { as: 'input', attributes: { label: '{x}', taille: '{x}' } } } } }]), lib);
  for (const re of [/extensions.render.button : « badge » n'est pas un attribut de wf-button/,
    /extensions.components.zone.render.attributes : « taille » n'est pas un attribut de wf-input/, /composant inconnu « inconnu »/, /« primary » est déjà un attribut de wf-button/, /« id » est un attribut HTML global/,
    /« card » est déjà un composant de wf/, /obligatoire « bind » non déclaré/, /extensions.render : composant de wf inconnu « nope »/]) {
    assert.ok(problems.some((p) => re.test(p)), `${re} dans ${problems.join(' ; ')}`);
  }
});

test('schéma composé : strict, seuls les attributs et composants déclarés sont acceptés', () => {
  const ext = mergeExtensions([vocab, example.extensions[1]]);
  assert.deepEqual(validateApp(example, base, ext), [], 'exemple du dépôt valide');
  // Sans vocabulaire, le schéma statique refuse les ajouts
  const plain = validate(base, { app: { name: 'T' }, screens: [{ file: 'a.html', title: 'A', content: [{ button: { transition: 'x' } }, { field: { bind: 'x' } }] }] });
  assert.ok(plain.some((e) => /« transition »/.test(e.message)));
  assert.ok(plain.some((e) => /« field »/.test(e.message)));
  // Le schéma statique vérifie la forme du vocabulaire
  assert.deepEqual(validate(base.$defs.extensions, vocab, { root: base }), []);
  assert.ok(validate(base.$defs.extensions, { components: { 'wf-x': {} } }, { root: base }).length);
  const errs = (content) => validateApp(app(content, vocab), base).map((e) => `${e.path} ${e.message}`);
  assert.deepEqual(errs([{ field: { bind: 'salle.nom', hint: 'Aide' } }, { button: { content: 'OK', transition: 'valider', roles: ['gestionnaire'] } }]), []);
  assert.match(errs([{ button: { operation: 'envoyer' } }])[0], /operation .*hors de la liste/);
  assert.match(errs([{ card: { transition: 'x' } }])[0], /card\/transition nom non autorisé/);
  assert.match(errs([{ field: { hint: 'sans bind' } }])[0], /obligatoire manquante : « bind »/);
  assert.match(errs([{ field: { bind: 'x', titre: 'y' } }])[0], /field\/titre nom non autorisé/);
  assert.match(errs([{ table: { bind: ['a', 'a'] } }])[0], /table\/bind/);
  // Agrégats de defar : group, measure, limit sur table, kpi et chart
  assert.deepEqual(errs([{ chart: { kind: 'bar', entity: 'DemandeConge', group: ['year:dateDebut', 'type'], measure: 'sum:joursOuvres', sort: ['-year:dateDebut'] } },
    { table: { group: 'agent.structure', measure: ['count', 'countDistinct:agent'], limit: 10 } }, { kpi: { measure: 'avg:joursOuvres' } }]), []);
  assert.match(errs([{ chart: { measure: 'total:x' } }])[0], /chart\/measure/);
  assert.match(errs([{ table: { group: ['a', 'b', 'c'], measure: 'count' } }])[0], /table\/group/);
  assert.match(errs([{ table: { measure: 'count', limit: 501 } }])[0], /maximum/);
  // Calendrier de defar : from, to, lane, color ; assistant : when sur une étape
  assert.deepEqual(errs([{ calendar: { from: 'debut', to: 'fin', lane: 'salle', color: 'statut', bind: ['objet', 'salle.nom'], filter: 'reservationsPlanifiees',
    filters: ['salle', 'statut'], screen: 'reservation-detail', view: 'week', empty: 'Aucune réservation' } },
  { wizard: { label: 'Nouvelle demande', content: [{ step: { label: 'Besoin', content: [{ field: { bind: 'objet' } }] } }, { step: { label: 'Devis', when: 'devisExige', content: [] } }],
    slots: { actions: [{ button: { primary: true, transition: 'soumettre', content: 'Soumettre' } }] } } }]), []);
  assert.match(errs([{ calendar: { from: 'salle.debut' } }])[0], /calendar\/from/);
  assert.match(errs([{ calendar: { from: 'debut', lane: ['salle'] } }])[0], /calendar\/lane/);
  assert.match(errs([{ table: { from: 'debut' } }])[0], /table\/from nom non autorisé/);
  const schema = composeSchema(base, mergeExtensions([vocab]));
  assert.match(schema.title, /\+ extensions defar$/);
  assert.ok(schema.$defs['ext:field'] && schema.$defs.component.properties.field);
  assert.ok(!base.$defs['ext:field'], 'le schéma de base n\'est pas modifié');
  assert.equal(schema.$id, undefined, 'pas l\'identifiant du schéma de wf');
});

test('exemple : app.json cite son schéma composé, à jour et qui l\'accepte', async () => {
  assert.equal(example.$schema, 'app.schema.json');
  const composed = await readJson('examples/json/plateforme/app.schema.json');
  assert.deepEqual(composed, composeSchema(base, mergeExtensions([vocab, example.extensions[1]])), 'npm run check pour le régénérer');
  assert.deepEqual(validate(composed, example), []);
});

test('générateur : repli des composants d\'extension, attributs d\'extension sans effet sur le rendu', async () => {
  const { byName, warnings } = await gen(app([
    { field: { bind: 'salle' } },
    { field: { bind: 'demandeur.nomComplet', hint: 'Lecture seule' } },
    { table: { bind: ['objet', 'salle'], sort: ['-debut'], paged: true } },
    { button: { content: 'Valider', transition: 'valider', roles: ['gestionnaire'] } },
    { button: { content: 'Nouveau', operation: 'create', screen: 'b' } },
    { field: { bind: 'salle', rows: 4 } },
  ], vocab, { lookup: { bind: { salle: { label: 'Salle', required: true, as: 'select', options: ['A', 'B'] }, objet: { label: 'Objet' } } } }));
  assert.deepEqual(warnings, [`a.html content[4] <wf-button> : lien vers b.html, qui n'est ni un écran ni un fichier existant`]);
  const a = byName['a.html'];
  assert.match(a, /<wf-select label="Salle" required options="A\|B" data-wf-ext="field" data-wf-attrs='\{"bind":"salle"\}' data-wf-derived='[^']+'><\/wf-select>/);
  assert.match(a, /<wf-input label="Nom complet" hint="Lecture seule" data-wf-ext="field" data-wf-attrs='\{"bind":"demandeur.nomComplet","hint":"Lecture seule"\}'/);
  assert.match(a, /<wf-table paged columns="Objet\|Salle" data-wf-attrs='\{"bind":\["objet","salle"\],"sort":\["-debut"\]\}'/);
  assert.match(a, /<wf-button data-wf-attrs='\{"transition":"valider","roles":\["gestionnaire"\]\}'>Valider<\/wf-button>/);
  assert.match(a, /<wf-button href="b.html" data-wf-attrs='\{"operation":"create","screen":"b"\}' data-wf-derived='\{"href":"b.html"\}'>Nouveau<\/wf-button>/);
  assert.doesNotMatch(a, / (bind|transition|roles|operation)="/, 'aucun attribut d\'extension en clair');
  // Repli choisi par gabarit (select) : les attributs qu'il ne connaît pas (rows) ne sont pas rendus, mais restent dans le JSON
  assert.match(a, /<wf-select label="Salle" required options="A\|B" data-wf-ext="field" data-wf-attrs='\{"bind":"salle","rows":4\}' data-wf-derived='\{"label":"Salle","required":true,"options":\["A","B"\]\}'>/);
});

test('générateur : avertissements du vocabulaire (valeurs, obligatoires, non déclarés, repli)', async () => {
  const { warnings } = await gen(app([
    { field: { hint: 'x' } }, { field: { bind: 'a', titre: 'b' } }, { button: { operation: 'envoyer' } },
    { card: { transition: 'x' } }, { button: { 'data-wf-attrs': '{}' } }, { autre: { bind: 'x' } },
  ], [vocab, { components: { autre: { render: { as: 'wf-inexistant' } } }, attributes: { inconnu: { x: {} } } }]));
  for (const re of [/<field> : attribut obligatoire « bind » manquant/, /<field> : attribut inconnu « titre »/, /« operation » : valeur "envoyer" hors de la liste/,
    /<wf-card> : attribut inconnu « transition »/, /attribut réservé « data-wf-attrs »/, /<autre> : composant de repli inconnu <wf-inexistant>/,
    /extensions.attributes : composant inconnu « inconnu »/]) {
    assert.ok(warnings.some((w) => re.test(w)), `${re} dans :\n${warnings.join('\n')}`);
  }
});

test('générateur : vocabulaire dans un fichier, composant sans repli, forme du vocabulaire contrôlée', async () => {
  const { byName, warnings } = await gen(app([{ zone: { nom: 'carte' } }], ['voc.json', { components: { zone: { attributes: { nom: { type: 'string' } } } } }]), { 'voc.json': vocab });
  assert.deepEqual(warnings, []);
  assert.match(byName['a.html'], /<wf-placeholder label="zone" data-wf-ext="zone" data-wf-attrs='\{"nom":"carte"\}'/);
  const bad = await gen(app([], { components: { field: { render: { como: 'input' } } } }));
  assert.ok(bad.warnings.some((w) => /extensions\/components\/field\/render\/como : propriété non autorisée/.test(w)), bad.warnings.join('\n'));
  await assert.rejects(gen(app([], 'absent.json')), /extensions : .*absent\.json illisible/);
});

test('générateur : --schema écrit le schéma composé', async () => {
  const dir = await tmp();
  const out = join(dir, 'app.schema.json');
  const r = spawnSync(process.execPath, [url('scripts/generate.mjs'), url('examples/json/plateforme/app.json'), '-o', dir, '--schema', out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const s = JSON.parse(await readFile(out, 'utf8'));
  assert.ok(s.$defs['ext:field'] && s.$defs['wf-button'].anyOf.find((x) => x.type === 'object').properties.transition);
});

// --- Aller-retour : JSON → HTML de l'aperçu → JSON, comme l'édition visuelle de wf edit ----------------------
const decode = (v) => v?.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const value = (v) => (v === '' ? true : /^-?\d+(\.\d+)?$/.test(v) && String(Number(v)) === v ? Number(v) : v);
/** Équivalent sans DOM de htmlToContent (editor.js), pour les composants (texte = chaînes). */
function toContent(text, ext) {
  const conv = (n) => {
    const [key, body] = restoreNode(n.tag, n.attrs.filter((a) => a.name !== 'slot' && a.name !== 'data-wf-src').map((a) => [a.name, decode(a.value) ?? '']), value, ext);
    const content = [], slots = {};
    let pos = n.openEnd;
    const close = text.lastIndexOf(`</${n.tag}`, n.end);
    const pushText = (t) => { const s = t.replace(/\s+/g, ' ').trim(); if (s) content.push(s); };
    for (const c of n.children) {
      pushText(text.slice(pos, c.start));
      const v = c.tag === 'span' ? text.slice(c.openEnd, text.lastIndexOf('</span', c.end)).trim() : conv(c);
      const slot = c.attrs.find((a) => a.name === 'slot')?.value;
      if (slot) (slots[slot] ||= []).push(v); else content.push(v);
      pos = c.end;
    }
    pushText(text.slice(pos, close));
    if (content.length) body.content = content.length === 1 && typeof content[0] === 'string' ? content[0] : content;
    if (Object.keys(slots).length) body.slots = slots;
    return { [key]: Object.keys(body).length ? body : null };
  };
  return parse(text).children.map(conv);
}
/** Forme normalisée d'un contenu JSON (chaîne → { content }, contenu d'un seul nœud → liste). */
function norm(n) {
  if (Array.isArray(n)) return n.map(norm);
  if (!n || typeof n !== 'object') return n;
  const [k, b] = Object.entries(n)[0];
  const body = typeof b === 'string' || Array.isArray(b) ? { content: b } : { ...(b || {}) };
  if (body.content !== undefined) body.content = typeof body.content === 'string' ? body.content : norm(Array.isArray(body.content) ? body.content : [body.content]);
  if (body.slots) body.slots = Object.fromEntries(Object.entries(body.slots).map(([s, v]) => [s, norm(Array.isArray(v) ? v : [v])]));
  return { [k.replace(/^wf-/, '')]: Object.keys(body).length ? body : null };
}
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);

test('aller-retour sans perte : écrans de l\'exemple defar → HTML de l\'aperçu → JSON', async () => {
  const r = await generateApp(url('examples/json/plateforme/app.json'), { annotate: (h) => h });
  assert.deepEqual(r.warnings, []);
  for (const s of example.screens) {
    const back = toContent(r.contents.get(s.file), r.extensions);
    assert.deepEqual(sortKeys(back), sortKeys(norm(s.content)), s.file);
  }
});

test('restoreNode : modifications faites dans l\'aperçu', () => {
  const ext = mergeExtensions([vocab]);
  const derived = JSON.stringify({ label: 'Salle', required: true });
  // Attributs du repli inchangés : ignorés ; libellé modifié : repris (déclaré par field) ; required retiré : recalculé
  assert.deepEqual(restoreNode('wf-input', [['label', 'Salle'], ['required', ''], ['data-wf-ext', 'field'], ['data-wf-attrs', '{"bind":"salle"}'], ['data-wf-derived', derived]], value, ext),
    ['field', { bind: 'salle' }]);
  assert.deepEqual(restoreNode('wf-input', [['label', 'Lieu'], ['data-wf-ext', 'field'], ['data-wf-attrs', '{"bind":"salle"}'], ['data-wf-derived', derived]], value, ext),
    ['field', { bind: 'salle', label: 'Lieu' }]);
  assert.deepEqual(restoreNode('wf-input', [['label', 'Salle'], ['placeholder', 'x'], ['id', 'z'], ['data-wf-ext', 'field'], ['data-wf-attrs', '{"bind":"salle"}'], ['data-wf-derived', derived]], value, ext),
    ['field', { bind: 'salle', placeholder: 'x', id: 'z' }]);
  // Composant de wf : attributs d'extension aux valeurs exactes (listes), repli modifié devenu explicite
  assert.deepEqual(restoreNode('wf-table', [['paged', ''], ['columns', 'Objet|Lieu'], ['data-wf-attrs', '{"bind":["objet","salle"],"sort":["-debut"]}'], ['data-wf-derived', '{"columns":["Objet","Salle"]}']], value, ext),
    ['table', { paged: true, columns: 'Objet|Lieu', bind: ['objet', 'salle'], sort: ['-debut'] }]);
  assert.deepEqual(restoreNode('wf-button', [['primary', '']], value, ext), ['button', { primary: true }]);
});
