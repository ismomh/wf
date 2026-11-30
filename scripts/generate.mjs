#!/usr/bin/env node
// Génère les pages HTML d'une application décrite en JSON (app.json).
//
// Usage : npm run generate -- <app.json> [-o dossier] [--force]
//   - un fichier par écran + layout.html (composite de layout : menu latéral, barre du haut) ;
//   - le JSON est la source : les pages générées portent une mention et sont réécrites à chaque fois.
// Format : voir le README (« Écrans en JSON ») et wf-app.schema.json (complétion dans l'éditeur via "$schema").
import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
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
    return { components: out, version: schema.title?.match(/v([\d.]+)/)?.[1] };
  } catch { return { components: new Map(), version: null }; }
}

/**
 * Génère les fichiers d'une application.
 * @returns {Promise<{ files: Array<{ path, content }>, warnings: string[] }>}
 */
export async function generateApp(appFile, { out } = {}) {
  const warnings = [];
  const fail = (msg) => { throw new Error(msg); };
  let spec;
  try { spec = JSON.parse(await readFile(appFile, 'utf8')); } catch (e) { fail(`${appFile} : JSON invalide ou illisible (${e.message})`); }
  const app = spec.app || fail('clé « app » manquante');
  const screens = spec.screens || fail('clé « screens » manquante');
  if (!app.name) fail('app.name manquant');
  if (!Array.isArray(screens) || !screens.length) fail('« screens » doit être une liste non vide');
  const outDir = resolve(out || dirname(appFile));
  const { components: lib, version } = await libraryComponents();
  const pkgVersion = JSON.parse(await readFile(join(HERE, '..', 'package.json'), 'utf8')).version;
  const libBase = !app.lib || app.lib === 'cdn'
    ? `https://cdn.jsdelivr.net/gh/ismomh/wf@${version || pkgVersion}/lib/`
    : app.lib.replace(/\/?$/, '/');
  const shell = app.shell || 'app-layout';
  if (!/^[a-z][a-z0-9]*-[a-z0-9-]+$/.test(shell) || shell.startsWith('wf-')) fail(`app.shell invalide : ${shell} (ex. app-layout)`);

  const files = new Set();
  for (const [i, s] of screens.entries()) {
    if (!s.file || !/\.html$/.test(s.file)) fail(`screens[${i}].file manquant ou sans .html`);
    if (!s.title) fail(`screens[${i}].title manquant (${s.file})`);
    if (files.has(s.file)) fail(`écran en double : ${s.file}`);
    if (s.file === 'layout.html') fail('layout.html est réservé au layout généré');
    files.add(s.file);
  }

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
      if (typeof v === 'string' && /\.html(#|$)/.test(v) && k === 'href') checkLink(v, here);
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
    ...screens.filter((s) => s.menu !== false).map((s) => ({ label: s.label || s.title, icon: s.icon, href: s.file, group: s.group })),
    ...(app.menu || []).map((m) => { if (m.href) checkLink(m.href, `app.menu « ${m.label} »`); return m; }),
  ];
  const groups = new Map();
  for (const e of entries) {
    if (/[|@]/.test(e.label)) warnings.push(`menu : le libellé « ${e.label} » contient | ou @, qui cassent la syntaxe des listes`);
    if (!groups.has(e.group || '')) groups.set(e.group || '', []);
    groups.get(e.group || '').push(`${e.icon ? `[${e.icon}]` : ''}${e.label}${e.href ? `@${e.href}` : ''}`);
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
  for (const s of screens) {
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
${nodes(s.content, `${s.file} content`, 2)}  </${shell}>
${app.toolbar === false ? '' : '\n  <wf-toolbar></wf-toolbar>\n'}</body>
</html>
`;
    out_.push({ path: join(outDir, s.file), content: html });
  }
  return { files: out_, warnings };
}

// --- CLI ------------------------------------------------------------------------
async function main() {
  const HELP = `wf generate — génère les pages d'une application décrite en JSON

Usage : npm run generate -- <app.json> [options]

  -o, --out <dossier>   dossier de sortie            (défaut : celui du JSON)
      --force           écrase aussi des fichiers qui n'ont pas été générés par wf
  -h, --help            affiche cette aide

Produit layout.html (menu latéral + barre du haut) et une page par écran.
Format : README, section « Écrans en JSON » ; schéma : wf-app.schema.json.`;
  let args;
  try {
    args = parseArgs({ allowPositionals: true, options: {
      out: { type: 'string', short: 'o' }, force: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h', default: false },
    } });
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(2); }
  const { values: o, positionals } = args;
  if (o.help) { console.log(HELP); return; }
  if (positionals.length !== 1) { console.error('✗ indiquer un fichier app.json\n\nAide : npm run generate -- --help'); process.exit(2); }

  let result;
  try { result = await generateApp(resolve(positionals[0]), { out: o.out }); } catch (e) { console.error(`✗ ${e.message}`); process.exit(2); }
  // Ne jamais écraser un fichier écrit à la main
  for (const f of result.files) {
    if (!o.force && existsSync(f.path) && !(await readFile(f.path, 'utf8')).includes(MARK)) {
      console.error(`✗ ${relative(process.cwd(), f.path)} existe et n'a pas été généré par wf : rien n'a été écrit (--force pour l'écraser).`);
      process.exit(2);
    }
  }
  for (const f of result.files) {
    await mkdir(dirname(f.path), { recursive: true });
    await writeFile(f.path, f.content);
    console.log(`✓ ${relative(process.cwd(), f.path)}`);
  }
  result.warnings.forEach((w) => console.log(`! ${w}`));
  console.log(`\n${result.files.length} fichier(s) générés${result.warnings.length ? ` — ${result.warnings.length} avertissement(s)` : ''}`);
  process.exit(result.warnings.length ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
