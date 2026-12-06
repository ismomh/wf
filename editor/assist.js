// Aides à la saisie de l'éditeur : vérification du HTML (composants, attributs, liens, composants cassés)
// et complétion du format JSON (noms de composants, attributs, clés de l'application et des écrans).
import { walk, isCustom, nodeByStart } from './html-tree.js';

const GLOBAL = new Set(['id', 'class', 'style', 'slot', 'title', 'lang', 'hidden', 'role', 'tabindex', 'opens', 'closes', 'data-wf-src']);
const NOT_COMPONENTS = new Set(['wf-slot']); // utilisés dans les gabarits <wf-define>

/** Liens .html d'un attribut : href="x.html" ou listes « Libellé@x.html|… ». */
function linksOf(a) {
  if (!a.value) return [];
  if (a.name === 'href') return [a.value];
  return a.value.includes('@') ? a.value.split('|').map((p) => p.slice(p.lastIndexOf('@') + 1).trim()).filter((x) => x.includes('.html')) : [];
}

/**
 * Diagnostics CodeMirror ({ from, to, severity, message }) pour une page HTML.
 * ctx : { registry: [{ name, attrs }], files: Set(chemins), dir: dossier de la page, broken: [{ start, message }] }
 */
export function htmlDiagnostics(text, tree, { registry, files, dir, broken = [] }) {
  const out = [];
  if (!registry.length) return out;
  const known = new Map(registry.map((m) => [m.name, m]));
  const inTemplate = (n) => { for (let p = n.parent; p; p = p.parent) if (p.tag === 'template') return true; return false; };
  walk(tree, (n) => {
    for (const a of n.attrs) {
      for (const href of linksOf(a)) {
        const clean = href.replace(/[#?].*$/, '');
        if (!clean.endsWith('.html') || /^([a-z]+:|\/\/)/i.test(clean)) continue;
        const target = new URL(clean, `http://x/${dir}`).pathname.slice(1);
        if (files.size && !files.has(target)) out.push({ from: a.start, to: a.end, severity: 'warning', message: `Lien vers ${target} : page introuvable dans le projet` });
      }
    }
    if (!isCustom(n) || NOT_COMPONENTS.has(n.tag)) return;
    const meta = known.get(n.tag);
    const nameRange = { from: n.start + 1, to: n.start + 1 + n.tag.length };
    if (!meta) {
      if (n.tag.startsWith('wf-')) out.push({ ...nameRange, severity: 'error', message: `Composant inconnu : <${n.tag}> (voir la palette)` });
      else if (!inTemplate(n)) out.push({ ...nameRange, severity: 'warning', message: `<${n.tag}> n'est défini ni par wf ni par le projet chargé` });
      return;
    }
    for (const a of n.attrs) {
      if (!(a.name in (meta.attrs || {})) && !GLOBAL.has(a.name) && !/^(data|aria)-/.test(a.name)) {
        out.push({ from: a.start, to: a.end, severity: 'warning', message: `Attribut inconnu pour <${n.tag}> : ${a.name}` });
      }
    }
  });
  for (const b of broken) {
    const n = nodeByStart(tree, b.start);
    if (n) out.push({ from: n.start, to: n.openEnd, severity: 'error', message: `Erreur dans l'aperçu : ${b.message}` });
  }
  return out;
}

/**
 * Nœud JSON d'un élément de l'aperçu ([nom, corps sans content ni slots]), vocabulaire d'extension compris :
 * - data-wf-ext="field" : composant d'extension rendu par son repli → on retrouve { "field": … } ;
 * - data-wf-attrs='{…}' : attributs d'extension (valeurs JSON exactes : listes, nombres) ;
 * - data-wf-derived='{…}' : attributs calculés par le repli, ignorés s'ils n'ont pas changé. Sur un composant
 *   d'extension, un attribut du repli modifié n'est repris que s'il est déclaré par le composant (sinon il se recalcule).
 * attrs : [[nom, valeur brute]] sans slot ni data-wf-src ; value : conversion d'une valeur brute ; ext : vocabulaire fusionné.
 */
export function restoreNode(tag, attrs, value, ext) {
  const get = (n) => attrs.find(([k]) => k === n)?.[1];
  const parse = (v) => { if (v == null) return null; try { const x = JSON.parse(v); return x && typeof x === 'object' && !Array.isArray(x) ? x : null; } catch { return null; } };
  const extName = get('data-wf-ext') || null;
  const extValues = parse(get('data-wf-attrs'));
  const derived = parse(get('data-wf-derived')) || {};
  const html = (v) => (v === true ? '' : Array.isArray(v) ? v.join('|') : String(v));
  const comp = extName && ext?.components?.[extName];
  const declared = comp ? new Set([...Object.keys(comp.attributes || {}), ...Object.keys(ext.attributes?.['*'] || {}), ...Object.keys(ext.attributes?.[extName] || {})]) : null;
  const body = extName ? { ...extValues } : {};
  for (const [k, raw] of attrs) {
    if (k === 'data-wf-ext' || k === 'data-wf-derived' || (k === 'data-wf-attrs' && extValues)) continue;
    if (k in derived && html(derived[k]) === (raw ?? '')) continue;
    if (extName && declared && !declared.has(k) && !GLOBAL.has(k) && !/^(data|aria)-/.test(k)) continue;
    body[k] = value(raw ?? '');
  }
  if (!extName && extValues) Object.assign(body, extValues);
  return [extName || (tag.startsWith('wf-') ? tag.slice(3) : tag), body];
}

const APP_KEYS = {
  name: 'Nom de l\'application', icon: 'Icône du logo', theme: 'Thème des pages', themes: 'Thèmes du projet', lang: 'Langue', user: 'Utilisateur connecté',
  lib: '"cdn" ou chemin de wf', styles: 'Feuilles CSS', scripts: 'Scripts', imports: 'Composites à importer', shell: 'Nom du composite de layout',
  layout: 'Attributs de wf-layout', header: 'Barre du haut (nœuds)', sidebar: 'Bas du menu (nœuds)', menu: 'Entrées de menu sans écran', toolbar: 'Barre d\'outils', flow: 'Carte des écrans',
};
const SCREEN_KEYS = {
  file: 'Fichier généré', title: 'Titre', label: 'Libellé du menu', icon: 'Icône du menu', group: 'Groupe du menu', menu: 'Afficher dans le menu',
  theme: 'Thème de l\'écran', crumbs: 'Fil d\'Ariane', lookup: 'Données des gabarits du vocabulaire d\'extension propres à l\'écran', content: 'Contenu (nœuds)',
};

/** Source de complétion CodeMirror pour app.json (s'appuie sur l'arbre syntaxique JSON de Lezer). */
export function jsonCompletionSource(getRegistry, syntaxTree, getExtensions = () => null) {
  return (ctx) => {
    const word = ctx.matchBefore(/"?[\w-]*/);
    if (!word || (word.from === word.to && !ctx.explicit)) return null;
    let obj = syntaxTree(ctx.state).resolveInner(ctx.pos, -1);
    while (obj && obj.name !== 'Object') obj = obj.parent;
    if (!obj) return null;
    // Position de clé : juste après « { » ou « , » (pas après « : »)
    if (!/[{,]\s*$/.test(ctx.state.sliceDoc(obj.from, word.from))) return null;
    const keyOf = (prop) => {
      const pn = prop?.name === 'Property' ? prop.getChild('PropertyName') : null;
      return pn ? ctx.state.sliceDoc(pn.from, pn.to).replace(/^"|"$/g, '') : null;
    };
    const ext = getExtensions() || { attributes: {}, components: {} };
    const extComps = Object.entries(ext.components || {}).map(([name, d]) => ({ name, description: d.description, attrs: {}, ext: d }));
    const reg = [...getRegistry(), ...extComps];
    const comp = (k) => k && (reg.find((m) => m.name === k && m.ext) || reg.find((m) => m.name === k || m.name === `wf-${k}`));
    const extAttrs = (c) => {
      const n = c.ext ? c.name : c.name.replace(/^wf-/, '');
      return Object.entries({ ...ext.attributes?.['*'], ...(c.ext?.attributes || {}), ...ext.attributes?.[n] })
        .filter(([a]) => !(a in (c.attrs || {}))).map(([a, sc]) => ({ label: a, info: sc?.description || 'Attribut d\'extension', detail: ext.name || 'extension', type: 'property' }));
    };
    const parent = obj.parent;
    let options = [];
    const componentNames = () => reg.filter((m) => !['wf-define', 'wf-import', 'wf-include', 'wf-tab', 'wf-step', 'wf-state'].includes(m.name)).map((m) => ({
      label: m.name.startsWith('wf-') ? m.name.slice(3) : m.name, detail: m.ext ? `${ext.name || 'extension'}` : m.name, info: m.description, type: 'class', component: true,
    }));
    if (parent?.name === 'Property') {
      const key = keyOf(parent);
      const c = comp(key);
      if (c) {
        options = [...Object.entries(c.attrs || {}).map(([a, d]) => ({ label: a, info: d, type: 'property' })), ...extAttrs(c),
          { label: 'content', info: 'Contenu : chaîne (HTML), nœud ou liste de nœuds', type: 'keyword' },
          { label: 'slots', info: 'Slots nommés : { "actions": [ … ] }', type: 'keyword' }];
      } else if (key === 'app') options = Object.entries(APP_KEYS).map(([a, d]) => ({ label: a, info: d, type: 'property' }));
      else if (key === 'slots') options = [];
    } else if (parent?.name === 'Array') {
      const prop = parent.parent;
      const key = keyOf(prop);
      const grand = prop?.parent?.parent;
      if (key === 'screens') options = Object.entries(SCREEN_KEYS).map(([a, d]) => ({ label: a, info: d, type: 'property' }));
      else if (['content', 'header', 'sidebar'].includes(key) || keyOf(grand) === 'slots') options = componentNames();
    } else if (parent?.name === 'JsonText') {
      options = [{ label: 'app', info: 'Application : nom, thème, menu…', type: 'keyword' }, { label: 'screens', info: 'Liste des écrans', type: 'keyword' }, { label: 'extensions', info: 'Vocabulaire d\'extension d\'une plateforme (objet, fichier ou liste)', type: 'keyword' }, { label: '$schema', type: 'keyword' }];
    }
    if (!options.length) return null;
    // Le libellé inclut les guillemets (le texte filtré commence par « " ») ; à l'insertion, on remplace aussi
    // le guillemet fermant ajouté automatiquement et on place le curseur au bon endroit.
    const apply = (key, component) => (view, _c, from, to) => {
      const end = view.state.sliceDoc(to, to + 1) === '"' ? to + 1 : to;
      const insert = component ? `"${key}": {  }` : `"${key}": `;
      view.dispatch({ changes: { from, to: end, insert }, selection: { anchor: from + insert.length - (component ? 2 : 0) } });
    };
    return {
      from: word.from,
      options: options.map((o) => ({ ...o, label: `"${o.label}"`, displayLabel: o.label, apply: apply(o.label, o.component) })),
      validFor: /^"?[\w-]*"?$/,
    };
  };
}


/** Chemin relatif d'un fichier du projet vu depuis le dossier d'une page (« ../json/index.html »). */
export function relPath(fromDir, target) {
  const from = fromDir.split('/').filter(Boolean), to = target.split('/');
  let i = 0;
  while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
  return `${'../'.repeat(from.length - i)}${to.slice(i).join('/')}`;
}

/**
 * Complétion des noms de pages : href="…", src="…", après « @ » dans une liste (items, crumbs…),
 * et en JSON "href": "…". getFiles() → chemins du projet ; getDir() → dossier du fichier édité.
 * Ce n'est qu'une proposition : toute autre valeur reste possible.
 */
export function fileCompletionSource(getFiles, getDir) {
  return (ctx) => {
    const line = ctx.state.doc.lineAt(ctx.pos);
    const before = line.text.slice(0, ctx.pos - line.from);
    let typed = null, kind = 'page';
    let m = before.match(/\b(href|src)\s*=\s*["']([^"']*)$/) || before.match(/"(href|src)"\s*:\s*"([^"]*)$/);
    if (m) { typed = m[2]; if (m[1] === 'src') kind = 'any'; }
    else if ((m = before.match(/=\s*"[^"]*@([^"|@]*)$/) || before.match(/:\s*"[^"]*@([^"|@]*)$/))) typed = m[1];
    if (typed === null) return null;
    const dir = getDir();
    const files = getFiles().filter((f) => f.path.endsWith('.html') && (kind === 'any' || f.page !== false));
    const options = files.map((f) => ({ label: relPath(dir, f.path), detail: f.generated ? 'généré' : '', type: 'file' }))
      .sort((a, b) => (a.label.startsWith('../') - b.label.startsWith('../')) || a.label.localeCompare(b.label));
    if (!options.length) return null;
    return { from: ctx.pos - typed.length, options, validFor: /^[\w./-]*$/ };
  };
}
