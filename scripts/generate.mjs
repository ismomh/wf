#!/usr/bin/env node
// Génère les pages HTML d'une application décrite en JSON (app.json).
//
// Usage : npm run generate -- <app.json | app.yaml> [-o dossier] [--watch] [--force]
//   - un fichier par écran + layout.html (composite de layout : menu latéral, barre du haut) + flow.html (carte) ;
//   - le JSON est la source : les pages générées portent une mention et sont réécrites à chaque fois.
// Format : voir le README (« Écrans en JSON ») et wf-app.schema.json (complétion dans l'éditeur via "$schema").
import { parseArgs } from 'node:util';
import { existsSync, watch } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GLOBAL_ATTRS } from './schema.mjs';

const MARK = 'Généré par wf (npm run generate)';
const HERE = dirname(fileURLToPath(import.meta.url));

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isTag = (k) => /^[a-z][a-z0-9]*(-[a-z0-9-]+)?$/.test(k);
const tagName = (k) => (k.includes('-') ? k : `wf-${k}`);

/** Composants connus de la bibliothèque et leurs attributs, lus dans wf-app.schema.json. */
async function libraryComponents() {
  try {
    const schema = JSON.parse(await readFile(join(HERE, '..', 'wf-app.schema.json'), 'utf8'));
    const out = new Map();
    for (const [name, def] of Object.entries(schema.$defs || {})) {
      if (!name.startsWith('wf-')) continue;
      const obj = def.anyOf?.find((x) => x.type === 'object');
      out.set(name, new Set(Object.keys(obj?.properties || {})));
    }
    return { components: out, version: schema.title?.match(/v([\d.]+)/)?.[1], icons: schema.$defs?.icons?.enum || [] };
  } catch { return { components: new Map(), version: null, icons: [] }; }
}

/**
 * Génère les fichiers d'une application (sans les écrire). Option text : contenu à utiliser à la place du fichier.
 * Option annotate(html) (aperçu de wf edit) : le contenu de chaque écran est produit sans indentation, passé à annotate
 * pour la page, et renvoyé dans contents (fichier → HTML de l'écran), base de l'édition visuelle du JSON.
 * @returns {Promise<{ files: Array<{ path, content }>, warnings: string[], contents?: Map<string, string> }>}
 */
export async function generateApp(appFile, { out, text: given, annotate } = {}) {
  const warnings = [];
  const fail = (msg) => { throw new Error(msg); };
  let spec;
  const isYaml = /\.ya?ml$/i.test(appFile);
  let text = given; // texte fourni (aperçu de l'éditeur, non enregistré) ou lu sur le disque
  if (text === undefined) { try { text = await readFile(appFile, 'utf8'); } catch (e) { fail(`${appFile} : illisible (${e.message})`); } }
  if (isYaml) {
    let YAML;
    try { YAML = await import('yaml'); } catch { fail('le format YAML nécessite le paquet « yaml » : npm install yaml (ou utiliser app.json)'); }
    try { spec = YAML.parse(text); } catch (e) { fail(`${appFile} : YAML invalide (${e.message})`); }
  } else {
    try { spec = JSON.parse(text); } catch (e) { fail(`${appFile} : JSON invalide (${e.message})`); }
  }
  if (!spec || typeof spec !== 'object') fail(`${appFile} : la racine doit être un objet { app, screens }`);
  const app = spec.app || fail('clé « app » manquante');
  let screens = spec.screens || fail('clé « screens » manquante');
  if (!app.name) fail('app.name manquant');
  if (!Array.isArray(screens) || !screens.length) fail('« screens » doit être une liste non vide');
  const outDir = resolve(out || dirname(appFile));
  const { components: lib, version, icons: libIcons } = await libraryComponents();
  // Icônes connues : celles de la bibliothèque + app.icons (icônes ajoutées par le projet, WF.icons.nom = …).
  // Sans app.icons, un projet qui charge ses propres scripts peut définir des icônes : pas de contrôle.
  const knownIcons = Array.isArray(app.icons) ? new Set([...libIcons, ...app.icons])
    : app.scripts?.length || !libIcons.length ? null : new Set(libIcons);
  const checkIcon = (name, where) => {
    if (knownIcons && typeof name === 'string' && name && !knownIcons.has(name)) warnings.push(`${where} : icône inconnue « ${name} » (icônes ajoutées par le projet : app.icons)`);
  };
  checkIcon(app.icon, 'app.icon');
  const pkgVersion = JSON.parse(await readFile(join(HERE, '..', 'package.json'), 'utf8')).version;
  const libBase = !app.lib || app.lib === 'cdn'
    ? `https://cdn.jsdelivr.net/gh/ismomh/wf@${version || pkgVersion}/lib/`
    : app.lib.replace(/\/?$/, '/');
  const shell = app.shell || 'app-layout';
  if (!/^[a-z][a-z0-9]*-[a-z0-9-]+$/.test(shell) || shell.startsWith('wf-')) fail(`app.shell invalide : ${shell} (ex. app-layout)`);

  // Carte des écrans (flow.html), déduite des liens entre écrans : app.flow = false pour s'en passer.
  const flowOpt = app.flow === false ? null : { file: 'flow.html', title: 'Carte des écrans', icon: 'flow', group: 'Maquette', ...(typeof app.flow === 'object' ? app.flow : {}) };
  if (flowOpt) screens = [...screens, { ...flowOpt, _flow: true }];
  const files = new Set();
  for (const [i, s] of screens.entries()) {
    if (!s.file || !/\.html$/.test(s.file)) fail(`screens[${i}].file manquant ou sans .html`);
    if (!s.title) fail(`screens[${i}].title manquant (${s.file})`);
    if (files.has(s.file)) fail(`écran en double : ${s.file}`);
    if (s.file === 'layout.html') fail('layout.html est réservé au layout généré');
    files.add(s.file);
  }

  // Liens entre écrans (pour la carte) : « source>cible » → libellé
  const edges = new Map();
  let current = null;
  const strip = (h) => String(h).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  const addEdge = (href, label) => {
    const file = String(href).replace(/#.*$/, '');
    if (!current || !files.has(file) || file === current) return;
    const key = `${current}>${file}`;
    if (!edges.has(key) || (!edges.get(key) && label)) edges.set(key, strip(label || '').slice(0, 40));
  };

  // --- Nœuds JSON → HTML ------------------------------------------------------
  const attrHtml = (k, v, where) => {
    if (v === false || v === null || v === undefined) return '';
    if (v === true) return ` ${k}`;
    if (Array.isArray(v)) v = v.join('|');
    else if (typeof v === 'object') { warnings.push(`${where} : attribut « ${k} » ignoré (objet)`); return ''; }
    return ` ${k}="${esc(v)}"`;
  };

  function nodes(value, where, depth, slot) {
    if (value === undefined || value === null) return '';
    const list = Array.isArray(value) ? value : [value];
    return list.map((n, i) => node(n, `${where}[${i}]`, depth, slot)).join('');
  }

  function node(n, where, depth, slot) {
    const pad = '  '.repeat(depth);
    if (typeof n === 'string' || typeof n === 'number') {
      return slot ? `${pad}<span slot="${esc(slot)}">${n}</span>\n` : `${pad}${n}\n`;
    }
    if (Array.isArray(n)) return `${pad}${n.join(' | ')}\n`; // ligne de tableau
    if (!n || typeof n !== 'object') { warnings.push(`${where} : nœud ignoré (${JSON.stringify(n)})`); return ''; }
    const keys = Object.keys(n);
    if (keys.length !== 1 || !isTag(keys[0])) {
      warnings.push(`${where} : un nœud doit être un objet à une seule clé (nom du composant), trouvé : ${keys.join(', ') || 'objet vide'}`);
      return '';
    }
    const tag = tagName(keys[0]);
    const here = `${where} <${tag}>`;
    let body = n[keys[0]];
    if (typeof body === 'string' || Array.isArray(body)) body = { content: body };
    else if (body === null || body === true) body = {};
    else if (typeof body !== 'object') { warnings.push(`${here} : valeur invalide`); return ''; }

    const known = lib.get(tag);
    if (tag.startsWith('wf-') && !known) warnings.push(`${here} : composant inconnu de la bibliothèque`);
    let attrs = slot ? ` slot="${esc(slot)}"` : '';
    for (const [k, v] of Object.entries(body)) {
      if (k === 'content' || k === 'slots') continue;
      if (!/^[a-z][a-z0-9-]*$/.test(k)) { warnings.push(`${here} : nom d'attribut invalide « ${k} »`); continue; }
      if (known && !known.has(k) && !GLOBAL_ATTRS.includes(k) && !/^(data|aria)-/.test(k)) warnings.push(`${here} : attribut inconnu « ${k} »`);
      if (known && (k === 'icon' || (tag === 'wf-icon' && k === 'name'))) checkIcon(v, `${here}.${k}`);
      if (typeof v === 'string' && /\.html(#|$)/.test(v) && k === 'href') {
        checkLink(v, here);
        addEdge(v, typeof body.content === 'string' ? body.content : (body.title || body.label || ''));
      }
      const sv = Array.isArray(v) ? v.join('|') : v;
      if (typeof sv === 'string' && sv.includes('@')) {
        for (const part of sv.split('|')) {
          const m = part.trim().match(/^\*?(?:\[[\w-]+\])?\s*(.*)@([^@\s]+\.html)(#.*)?$/);
          if (m) addEdge(m[2], m[1]);
        }
      }
      attrs += attrHtml(k, v, here);
    }
    let inner = '';
    for (const [name, v] of Object.entries(body.slots || {})) inner += nodes(v, `${here}.slots.${name}`, depth + 1, name);
    inner += nodes(body.content, `${here}.content`, depth + 1);
    if (!inner) return `${pad}<${tag}${attrs}></${tag}>\n`;
    // Contenu court sur une ligne, sinon indenté
    if (!inner.trim().includes('\n') && inner.trim().length < 80 && !inner.trim().startsWith('<')) return `${pad}<${tag}${attrs}>${inner.trim()}</${tag}>\n`;
    return `${pad}<${tag}${attrs}>\n${inner}${pad}</${tag}>\n`;
  }

  function checkLink(href, where) {
    const file = href.replace(/#.*$/, '');
    if (/^[a-z]+:|^\//i.test(file)) return;
    if (!files.has(file) && !existsSync(join(outDir, file))) warnings.push(`${where} : lien vers ${file}, qui n'est ni un écran ni un fichier existant`);
  }

  // --- layout.html : composite <shell> avec menu latéral et barre du haut -------
  const entries = [
    ...screens.filter((s) => s.menu !== false).map((s) => { checkIcon(s.icon, `écran ${s.file}`); return { label: s.label || s.title, icon: s.icon, href: s.file, group: s.group }; }),
    ...(app.menu || []).map((m) => { if (m.href) checkLink(m.href, `app.menu « ${m.label} »`); checkIcon(m.icon, `app.menu « ${m.label} »`); return m; }),
  ];
  const groups = new Map();
  for (const e of entries) {
    if (!groups.has(e.group || '')) groups.set(e.group || '', []);
    // | @ et * en tête sont échappés (\| \@ \*) : le libellé s'affiche tel quel
    const label = String(e.label).replace(/[|@]/g, '\\$&').replace(/^\*/, '\\*');
    groups.get(e.group || '').push(`${e.icon ? `[${e.icon}]` : ''}${label}${e.href ? `@${e.href}` : ''}`);
  }
  const items = [...groups].flatMap(([g, list]) => (g ? [`# ${g}`, ...list] : list)).join('|');
  const layoutAttrs = Object.entries(app.layout || {}).map(([k, v]) => attrHtml(k, v, 'app.layout')).join('');
  const layout = `<!-- ${MARK} depuis ${relative(outDir, appFile) || appFile} : ne pas modifier à la main. -->
<wf-define name="${shell}" params="active, crumbs"
           description="Layout de ${esc(app.name)} : menu latéral, barre du haut, fil d'Ariane, contenu (généré depuis le JSON).">
  <template>
    <wf-layout${layoutAttrs}>
      <wf-sidebar slot="sidebar"${attrHtml('brand', app.name)}${attrHtml('icon', app.icon)} active="{{active}}"
                  items="${esc(items)}">
${nodes(app.sidebar, 'app.sidebar', 4)}      </wf-sidebar>
      <wf-nav slot="header"${attrHtml('user', app.user)}>
${nodes(app.header, 'app.header', 4)}      </wf-nav>
      <wf-breadcrumb items="{{crumbs}}"></wf-breadcrumb>
      <wf-slot></wf-slot>
    </wf-layout>
  </template>
  <template data-example>
    <${shell} active="${esc(entries[0]?.label || '')}"><wf-placeholder kind="text" lines="2"></wf-placeholder></${shell}>
  </template>
</wf-define>
`;

  // --- Une page par écran -------------------------------------------------------
  const out_ = [{ path: join(outDir, 'layout.html'), content: layout }];
  const contents = annotate ? new Map() : undefined;
  for (const s of screens) {
    current = s.file;
    if (s._flow) {
      // @ et marque en tête (* + !) échappés : le titre s'affiche tel quel dans wf-flow
      const title = (f) => { const x = screens.find((y) => y.file === f); return esc(String(x.label || x.title).replace(/@/g, '\\@').replace(/^[*+!]/, '\\$&')); };
      const lines = [...edges].map(([k, label]) => { const [a, b] = k.split('>'); return `${title(a)}@${a} > ${title(b)}@${b}${label ? ` : ${esc(label)}` : ''}`; });
      const isolated = screens.filter((x) => !x._flow && ![...edges.keys()].some((k) => k.split('>').includes(x.file))).map((x) => `${title(x.file)}@${x.file}`);
      s.content = [
        { heading: { title: s.title, subtitle: 'Liens entre les écrans, déduits de leur contenu (boutons, liens, listes).' } },
        { flow: [...lines, ...isolated] },
      ];
    }
    let body;
    if (annotate) {
      const content = nodes(s.content, `${s.file} content`, 0);
      if (!s._flow) contents.set(s.file, content);
      body = annotate(content);
    } else body = nodes(s.content, `${s.file} content`, 2);
    const crumbs = Array.isArray(s.crumbs) ? s.crumbs.join('|') : (s.crumbs || '');
    const theme = s.theme || app.theme;
    const html = `<!doctype html>
<!-- ${MARK} depuis ${relative(outDir, appFile) || appFile} : modifier le JSON puis relancer la génération. -->
<html lang="${esc(app.lang || 'fr')}"${theme ? ` data-wf-theme="${esc(theme)}"` : ''}${app.themes?.length ? ` data-wf-themes="${esc(app.themes.join('|'))}"` : ''}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(s.title)} — ${esc(app.name)}</title>
  <link rel="stylesheet" href="${esc(libBase)}wf.css">
${(app.styles || []).map((h) => `  <link rel="stylesheet" href="${esc(h)}">\n`).join('')}  <script src="${esc(libBase)}wf.js" defer></script>
${(app.scripts || []).map((h) => `  <script src="${esc(h)}" defer></script>\n`).join('')}</head>
<body>
  <wf-import src="layout.html"></wf-import>
${(app.imports || []).map((h) => `  <wf-import src="${esc(h)}"></wf-import>\n`).join('')}
  <${shell} active="${esc(s.menu === false ? '' : (s.label || s.title))}"${crumbs ? ` crumbs="${esc(crumbs)}"` : ''}>
${body}  </${shell}>
${app.toolbar === false ? '' : '\n  <wf-toolbar></wf-toolbar>\n'}</body>
</html>
`;
    out_.push({ path: join(outDir, s.file), content: html });
  }
  return { files: out_, warnings, contents };
}

// --- CLI ------------------------------------------------------------------------
async function writeResult(result, force) {
  // Ne jamais écraser un fichier écrit à la main
  for (const f of result.files) {
    if (!force && existsSync(f.path) && !(await readFile(f.path, 'utf8')).includes(MARK)) {
      console.error(`✗ ${relative(process.cwd(), f.path)} existe et n'a pas été généré par wf : rien n'a été écrit (--force pour l'écraser).`);
      return 2;
    }
  }
  let changed = 0;
  for (const f of result.files) {
    if (existsSync(f.path) && (await readFile(f.path, 'utf8')) === f.content) continue;
    await mkdir(dirname(f.path), { recursive: true });
    await writeFile(f.path, f.content);
    changed++;
    console.log(`✓ ${relative(process.cwd(), f.path)}`);
  }
  result.warnings.forEach((w) => console.log(`! ${w}`));
  console.log(`${result.files.length} fichier(s), ${changed} modifié(s)${result.warnings.length ? ` — ${result.warnings.length} avertissement(s)` : ''}`);
  return result.warnings.length ? 1 : 0;
}

async function main() {
  const HELP = `wf generate — génère les pages d'une application décrite en JSON (ou YAML)

Usage : npm run generate -- <app.json | app.yaml> [options]

  -o, --out <dossier>   dossier de sortie            (défaut : celui du fichier)
  -w, --watch           régénère à chaque modification du fichier
      --force           écrase aussi des fichiers qui n'ont pas été générés par wf
  -h, --help            affiche cette aide

Produit layout.html (menu latéral + barre du haut), une page par écran et flow.html
(carte des écrans ; "flow": false dans app pour s'en passer).
YAML : nécessite le paquet « yaml » (npm install yaml).
Format : README, section « Écrans en JSON » ; schéma : wf-app.schema.json.`;
  let args;
  try {
    args = parseArgs({ allowPositionals: true, options: {
      out: { type: 'string', short: 'o' }, watch: { type: 'boolean', short: 'w', default: false },
      force: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h', default: false },
    } });
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(2); }
  const { values: o, positionals } = args;
  if (o.help) { console.log(HELP); return; }
  if (positionals.length !== 1) { console.error('✗ indiquer un fichier app.json\n\nAide : npm run generate -- --help'); process.exit(2); }
  const file = resolve(positionals[0]);

  const run = async () => {
    try { return await writeResult(await generateApp(file, { out: o.out }), o.force); } catch (e) { console.error(`✗ ${e.message}`); return 2; }
  };
  const code = await run();
  if (!o.watch) process.exit(code);

  // Surveillance : on observe le dossier (les éditeurs remplacent souvent le fichier au lieu de l'écrire).
  console.log(`\nSurveillance de ${relative(process.cwd(), file)}… (Ctrl+C pour arrêter)`);
  let timer = null;
  watch(dirname(file), (_ev, name) => {
    if (name !== basename(file)) return;
    clearTimeout(timer);
    timer = setTimeout(async () => { console.log(`\n[${new Date().toLocaleTimeString('fr-FR')}] ${basename(file)} modifié`); await run(); }, 150);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
