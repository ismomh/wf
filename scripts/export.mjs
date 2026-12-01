#!/usr/bin/env node
// Exporte des wireframes en PNG et/ou PDF.
//
// Usage : npm run export -- <page.html | dossier | URL>... [options]
//    ou : node scripts/export.mjs ...   (depuis n'importe quel projet : les pages sont servies depuis le dossier courant)
// Exemples :
//   npm run export -- examples/reservation
//   npm run export -- examples/reservation/index.html -f png,pdf -t sketch,clean
//   npm run export -- maquette.html -f pdf --paper a4 --landscape --no-notes
//   npm run export -- examples/reservation -f pdf --single     (un seul PDF navigable)
import { parseArgs } from 'node:util';
import { mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { serve, launchOrExit } from './server.mjs';

const HELP = `wf export — exporte des wireframes en PNG / PDF

Usage : npm run export -- <page.html | dossier | URL>... [options]

  -f, --format <liste>   png, pdf ou png,pdf                     (défaut : png)
  -t, --theme <liste>    sketch, clean, un thème du projet, ou plusieurs séparés par des virgules
                         (ex. sketch,clean ou "sketch marque")   (défaut : celui de la page)
  -o, --out <dossier>    dossier de sortie                       (défaut : export)
  -w, --width <px>       largeur de la fenêtre                   (défaut : 1280)
  -d, --device <liste>   mobile (390 px), tablet (768), desktop (1280), ou plusieurs séparés
                         par des virgules ; un fichier par appareil  (défaut : --width)
      --all-states       montre toutes les variantes des <wf-states> l'une sous l'autre
  -s, --scale <n>        densité des PNG (2 = rétina)            (défaut : 2)
      --paper <format>   PDF paginé : a4, a3, letter…            (défaut : une seule page à la taille du contenu)
      --landscape        PDF paginé en paysage
      --single           un seul PDF pour toutes les pages (une page PDF par écran, signets,
                         liens entre écrans cliquables à l'intérieur du PDF)
      --name <nom>       nom du PDF unique                       (défaut : maquette)
      --base-url <url>   PDF : les liens vers les pages locales pointent vers cette adresse
                         (ex. https://moi.github.io/maquettes/) ; sans elle, ils sont retirés
      --no-notes         masque les <wf-note>
      --toolbar          garde la barre <wf-toolbar> (masquée par défaut)
  -h, --help             affiche cette aide

Un dossier exporte toutes ses pages .html (récursivement, hors node_modules, dossiers cachés
et fragments sans <html> ni <!doctype>, comme ceux chargés par <wf-import>).
Les pages sont servies en HTTP depuis le dossier courant : elles doivent s'y trouver.
Navigateur : PW_CHANNEL=chrome, PW_EXECUTABLE_PATH=/chemin/vers/chromium, ou \`npx playwright install chromium\`.`;

const fail = (msg) => { console.error(`✗ ${msg}\n\nAide : npm run export -- --help`); process.exit(2); };
const list = (v) => String(v).split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      format: { type: 'string', short: 'f', default: 'png' },
      theme: { type: 'string', short: 't' },
      out: { type: 'string', short: 'o', default: 'export' },
      width: { type: 'string', short: 'w', default: '1280' },
      scale: { type: 'string', short: 's', default: '2' },
      paper: { type: 'string' },
      landscape: { type: 'boolean', default: false },
      'base-url': { type: 'string' },
      single: { type: 'boolean', default: false },
      name: { type: 'string', default: 'maquette' },
      'no-notes': { type: 'boolean', default: false },
      device: { type: 'string', short: 'd' },
      'all-states': { type: 'boolean', default: false },
      toolbar: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
} catch (e) { fail(e.message); }

const { values: o, positionals } = args;
if (o.help) { console.log(HELP); process.exit(0); }
if (!positionals.length) fail('indiquer au moins une page, un dossier ou une URL.');

const formats = list(o.format);
const themes = o.theme ? String(o.theme).split(',').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean) : [null];
const width = Number(o.width);
const DEVICE_W = { mobile: 390, tablet: 768, desktop: 1280 };
const devices = o.device ? list(o.device) : [null];
for (const d of devices) if (d && !DEVICE_W[d]) fail(`appareil inconnu : ${d} (mobile, tablet ou desktop)`);
// Variantes exportées pour chaque page : thème × appareil
const variants = themes.flatMap((theme) => devices.map((device) => ({ theme, device, width: device ? DEVICE_W[device] : width })));
const scale = Number(o.scale);
for (const f of formats) if (!['png', 'pdf'].includes(f)) fail(`format inconnu : ${f} (png ou pdf)`);
// Tout nom de thème est accepté (thèmes de projet) ; on vérifie seulement qu'il est utilisable comme valeur d'attribut et nom de fichier.
for (const t of themes) if (t && !/^[\w-]+( [\w-]+)*$/.test(t)) fail(`nom de thème invalide : ${t} (lettres, chiffres, - et _ ; espaces pour combiner)`);
if (!(width > 0)) fail(`largeur invalide : ${o.width}`);
if (!(scale > 0)) fail(`densité invalide : ${o.scale}`);
if (o.single && !formats.includes('pdf')) fail('--single produit un PDF : ajouter -f pdf (ou -f png,pdf).');
let baseUrl = null;
if (o['base-url']) {
  try { baseUrl = new URL(o['base-url'].replace(/\/?$/, '/')).href; } catch { fail(`URL invalide : ${o['base-url']}`); }
}

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ROOT = process.cwd();
const OUT = resolve(o.out);

// --- Pages à exporter : { url | file, name } -------------------------------
async function htmlFiles(dir) {
  const found = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.name.startsWith('.') || e.name === 'node_modules' || p === OUT) continue;
    if (e.isDirectory()) found.push(...await htmlFiles(p));
    // Les fragments chargés par <wf-import> (sans <html> ni <!doctype>) ne sont pas des pages.
    else if (e.name.endsWith('.html') && /<!doctype|<html[\s>]/i.test(await readFile(p, 'utf8'))) found.push(p);
  }
  return found;
}

const pages = [];
for (const arg of positionals) {
  if (/^https?:\/\//.test(arg)) {
    const u = new URL(arg);
    pages.push({ url: arg, name: join(u.hostname, u.pathname.replace(/\/$/, '/index').replace(/\.html?$/, '')) });
    continue;
  }
  const abs = resolve(arg);
  const info = await stat(abs).catch(() => null);
  if (!info) fail(`introuvable : ${arg}`);
  const files = info.isDirectory() ? (await htmlFiles(abs)).sort() : [abs];
  if (info.isDirectory() && !files.length) fail(`aucune page .html dans : ${arg}`);
  for (const file of files) {
    const rel = relative(ROOT, file);
    if (rel.startsWith('..')) fail(`${arg} est hors du dossier courant ; lancer la commande depuis un dossier parent.`);
    pages.push({ file: rel.split(sep).join('/'), name: rel.replace(/\.html$/, '') });
  }
}

// --- Export ------------------------------------------------------------------
const server = serve(ROOT);
await server.ready;
const browser = await launchOrExit();
let warnings = 0;
let count = 0;
const pageUrl = (page) => page.url || server.base + encodeURI(page.file);
// --single : écrans rendus à assembler, et adresse de chaque page → son rang (pour les liens internes)
const screens = [];
const targets = Object.fromEntries(pages.map((page, i) => [new URL(pageUrl(page)).href.replace(/#.*$/, ''), i]));

try {
  for (const [pi, page] of pages.entries()) {
    for (const [ti, { theme, device, width }] of variants.entries()) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: scale });
      await ctx.addInitScript(({ theme, hideNotes }) => {
        try {
          if (theme) localStorage.setItem('wf-theme', theme);
          localStorage.setItem('wf-hide-notes', hideNotes ? '1' : '0');
        } catch { /* stockage indisponible */ }
      }, { theme, hideNotes: o['no-notes'] });
      const p = await ctx.newPage();
      const problems = [];
      p.on('pageerror', (e) => problems.push(`erreur JS : ${e.message}`));
      p.on('console', (m) => { if (m.type() === 'error') problems.push(`console : ${m.text()}`); });

      const label = `${page.file || page.url}${[theme, device].some(Boolean) ? ` [${[theme, device].filter(Boolean).join(', ')}]` : ''}`;
      const res = await p.goto(pageUrl(page), { waitUntil: 'networkidle' }).catch((e) => e);
      if (res instanceof Error || (res && !res.ok())) {
        console.log(`✗ ${label} : ${res instanceof Error ? res.message : `HTTP ${res.status()}`}`);
        warnings++;
        await ctx.close();
        continue;
      }
      await p.evaluate(async () => { await window.WF?.ready?.(); await document.fonts.ready; });
      if (!o.toolbar) await p.addStyleTag({ content: 'wf-toolbar { display: none !important; }' });
      if (o['all-states']) await p.evaluate(() => document.documentElement.classList.add('wf-states-all'));
      await p.waitForTimeout(200);
      const broken = await p.locator('.wf-broken').count();
      if (broken) problems.push(`${broken} composant(s) en erreur (.wf-broken)`);

      const base = join(OUT, page.name + (theme ? `-${theme.replace(/ /g, '-')}` : '') + (device ? `-${device}` : ''));
      await mkdir(dirname(base), { recursive: true });
      const written = [];
      if (formats.includes('png')) {
        await p.screenshot({ path: `${base}.png`, fullPage: true });
        written.push(`${base}.png`);
      }
      if (formats.includes('pdf') && o.single) {
        const id = `wf-ecran-${pi * variants.length + ti}`;
        const screen = await p.evaluate(extractScreen, { id, local: server.base, baseUrl, targets, T: variants.length, ti, toolbar: o.toolbar });
        screens.push({ id, width, ...screen });
        written.push(`écran ${screens.length} de ${o.name}.pdf`);
      } else if (formats.includes('pdf')) {
        await p.emulateMedia({ media: 'screen' }); // garder le rendu écran (couleurs, fonds)
        // Les liens vers les pages locales visent le serveur temporaire : les réécrire vers --base-url
        // ou les retirer, pour ne pas laisser de liens morts dans le PDF. Les liens externes restent.
        const links = await p.evaluate(({ local, baseUrl }) => {
          let kept = 0;
          for (const a of document.querySelectorAll('a[href]')) {
            if (!a.href.startsWith(local)) { if (/^(https?|mailto):/.test(a.href)) kept++; continue; }
            if (baseUrl) { a.href = baseUrl + a.href.slice(local.length); kept++; } else a.removeAttribute('href');
          }
          return kept;
        }, { local: server.base, baseUrl });
        const pdf = { path: `${base}.pdf`, printBackground: true };
        if (o.paper) Object.assign(pdf, { format: o.paper, landscape: o.landscape, margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' } });
        else {
          const h = await p.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
          Object.assign(pdf, { width: `${width}px`, height: `${h + 1}px`, pageRanges: '1' });
        }
        await p.pdf(pdf);
        written.push(`${base}.pdf${links ? ` (${links} lien(s))` : ''}`);
      }
      count += written.filter((w) => !w.startsWith('écran')).length;
      console.log(`${problems.length ? '!' : '✓'} ${label} → ${written.map((w) => (w.startsWith('écran') ? w : relative(ROOT, w))).join(', ')}`);
      problems.forEach((x) => console.log(`    ${x}`));
      warnings += problems.length;
      await ctx.close();
    }
  }
  if (screens.length) {
    const file = join(OUT, `${o.name.replace(/\.pdf$/i, '')}.pdf`);
    await mkdir(dirname(file), { recursive: true });
    const ctx = await browser.newContext({ viewport: { width: Math.max(...screens.map((sc) => sc.width)), height: 900 } });
    const p = await ctx.newPage();
    await p.setContent(assemble(screens), { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    await p.emulateMedia({ media: 'screen' });
    const pdf = { path: file, printBackground: true, outline: true, tagged: true };
    if (o.paper) Object.assign(pdf, { format: o.paper, landscape: o.landscape, margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' } });
    else pdf.preferCSSPageSize = true;
    await p.pdf(pdf);
    await ctx.close();
    count++;
    const internal = screens.reduce((n, sc) => n + sc.internal, 0);
    console.log(`✓ ${screens.length} écran(s) → ${relative(ROOT, file)} (${internal} lien(s) interne(s))`);
  }
} finally {
  await browser.close();
  server.close();
}

console.log(`\n${count} fichier(s) dans ${relative(ROOT, OUT) || '.'}${warnings ? ` — ${warnings} avertissement(s)` : ''}`);
process.exit(warnings ? 1 : 0);

// --- --single : extraction d'un écran (exécutée dans la page) ----------------
// Le rendu est en light DOM avec une feuille CSS globale : le HTML rendu + les feuilles de style
// suffisent à le reproduire. On ne recharge pas wf.js (les composants se re-rendraient).
function extractScreen({ id, local, baseUrl, targets, T, ti, toolbar }) {
  const prefix = `${id}-`;
  const clone = document.body.cloneNode(true);
  clone.querySelectorAll('script, template, wf-define').forEach((e) => e.remove());
  if (!toolbar) clone.querySelectorAll('wf-toolbar').forEach((e) => e.remove());
  if (document.documentElement.classList.contains('wf-hide-notes')) clone.querySelectorAll('wf-note').forEach((e) => e.remove());
  clone.querySelectorAll('[src]').forEach((e) => e.setAttribute('src', new URL(e.getAttribute('src'), document.baseURI).href));
  // Identifiants préfixés : plusieurs écrans cohabitent dans le même document.
  clone.querySelectorAll('[id]').forEach((e) => { e.id = prefix + e.id; });
  // Références internes des SVG (flèches de wf-flow : marker-end="url(#…)")
  for (const e of clone.querySelectorAll('*')) {
    for (const a of [...e.attributes]) if (a.value.includes('url(#')) e.setAttribute(a.name, a.value.replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`));
  }
  for (const a of ['for', 'list', 'aria-labelledby', 'aria-describedby', 'aria-controls']) {
    clone.querySelectorAll(`[${a}]`).forEach((e) => e.setAttribute(a, e.getAttribute(a).trim().split(/\s+/).map((x) => prefix + x).join(' ')));
  }
  // Liens : vers un écran exporté → lien interne au PDF ; autre page locale → --base-url ou retiré ; externe → conservé.
  let internal = 0;
  for (const a of clone.querySelectorAll('a[href]')) {
    const raw = a.getAttribute('href');
    if (raw.startsWith('#')) {
      if (raw.length > 1) a.setAttribute('href', `#${prefix}${raw.slice(1)}`); else a.removeAttribute('href');
      continue;
    }
    const u = new URL(raw, document.baseURI);
    const hash = u.hash.slice(1);
    u.hash = '';
    let key = u.href;
    if (key.endsWith('/')) key += 'index.html';
    if (key in targets) {
      const target = `wf-ecran-${targets[key] * T + ti}`;
      a.setAttribute('href', `#${target}${hash ? `-${hash}` : ''}`);
      internal++;
    } else if (u.href.startsWith(local)) {
      if (baseUrl) a.setAttribute('href', baseUrl + u.href.slice(local.length) + (hash ? `#${hash}` : ''));
      else a.removeAttribute('href');
    } else a.setAttribute('href', u.href + (hash ? `#${hash}` : ''));
  }
  const cs = getComputedStyle(document.body);
  const props = ['padding', 'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat',
    'font-family', 'font-size', 'line-height', 'color'];
  return {
    html: clone.innerHTML,
    sheets: [...document.querySelectorAll('link[rel~="stylesheet"]')].map((l) => l.href),
    styles: [...document.querySelectorAll('style')].map((st) => st.textContent),
    bodyStyle: props.map((k) => `${k}: ${cs.getPropertyValue(k)}`).join('; '),
    theme: document.documentElement.dataset.wfTheme || '',
    lang: document.documentElement.lang || '',
    title: document.title,
    hasH1: !!clone.querySelector('h1'),
    height: Math.ceil(document.documentElement.scrollHeight),
    internal,
  };
}

// --- --single : document unique, une section (= une page PDF) par écran -------
function assemble(list) {
  const sheets = [...new Set(list.flatMap((sc) => sc.sheets))];
  const styles = [...new Set(list.flatMap((sc) => sc.styles))];
  const css = [
    'html, body { margin: 0 !important; padding: 0 !important; background: none !important; }',
    // Chaque écran est un conteneur : les règles @container de wf.css y appliquent la mise en page « petit écran »
    // (les @media voient la largeur du document assemblé, pas celle de l'écran). clip/contain : un débordement
    // éventuel ne doit pas faire réduire tout le document à l'impression.
    '.wf-ecran { box-sizing: border-box; position: relative; container-type: inline-size; overflow: clip; contain: paint; break-after: page; }',
    '.wf-ecran:last-child { break-after: auto; }',
    // Signet (titre de l'écran) quand l'écran n'a pas de <h1> : présent pour le plan du PDF, invisible.
    '.wf-signet { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }',
    ...(o.paper ? [] : list.map((sc) => `@page ${sc.id} { size: ${sc.width}px ${sc.height + 1}px; margin: 0; } #${sc.id} { page: ${sc.id}; width: ${sc.width}px; height: ${sc.height}px; }`)),
  ].join('\n');
  const sections = list.map((sc) => `<section class="wf-ecran" id="${sc.id}"${sc.theme ? ` data-wf-theme="${esc(sc.theme)}"` : ''}`
    + `${sc.lang ? ` lang="${esc(sc.lang)}"` : ''} style="${esc(sc.bodyStyle)}">`
    + `${sc.hasH1 ? '' : `<h1 class="wf-signet">${esc(sc.title || sc.id)}</h1>`}${sc.html}</section>`).join('\n');
  return `<!doctype html><html lang="${esc(list[0].lang || 'fr')}"${o['all-states'] ? ' class="wf-states-all"' : ''}><head><meta charset="utf-8"><title>${esc(list[0].title || 'Maquette')}</title>`
    + sheets.map((h) => `<link rel="stylesheet" href="${esc(h)}">`).join('')
    + `<style>${styles.join('\n')}</style><style>${css}</style></head><body>${sections}</body></html>`;
}
