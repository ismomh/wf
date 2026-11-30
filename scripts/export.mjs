#!/usr/bin/env node
// Exporte des wireframes en PNG et/ou PDF.
//
// Usage : npm run export -- <page.html | dossier | URL>... [options]
//    ou : node scripts/export.mjs ...   (depuis n'importe quel projet : les pages sont servies depuis le dossier courant)
// Exemples :
//   npm run export -- examples/reservation
//   npm run export -- examples/reservation/index.html -f png,pdf -t sketch,clean
//   npm run export -- maquette.html -f pdf --paper a4 --landscape --no-notes
import { parseArgs } from 'node:util';
import { mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { serve, launch } from './server.mjs';

const HELP = `wf export — exporte des wireframes en PNG / PDF

Usage : npm run export -- <page.html | dossier | URL>... [options]

  -f, --format <liste>   png, pdf ou png,pdf                     (défaut : png)
  -t, --theme <liste>    sketch, clean ou sketch,clean           (défaut : celui de la page)
  -o, --out <dossier>    dossier de sortie                       (défaut : export)
  -w, --width <px>       largeur de la fenêtre                   (défaut : 1280)
  -s, --scale <n>        densité des PNG (2 = rétina)            (défaut : 2)
      --paper <format>   PDF paginé : a4, a3, letter…            (défaut : une seule page à la taille du contenu)
      --landscape        PDF paginé en paysage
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
      'no-notes': { type: 'boolean', default: false },
      toolbar: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
} catch (e) { fail(e.message); }

const { values: o, positionals } = args;
if (o.help) { console.log(HELP); process.exit(0); }
if (!positionals.length) fail('indiquer au moins une page, un dossier ou une URL.');

const formats = list(o.format);
const themes = o.theme ? list(o.theme) : [null];
const width = Number(o.width);
const scale = Number(o.scale);
for (const f of formats) if (!['png', 'pdf'].includes(f)) fail(`format inconnu : ${f} (png ou pdf)`);
for (const t of themes) if (t && !['sketch', 'clean'].includes(t)) fail(`thème inconnu : ${t} (sketch ou clean)`);
if (!(width > 0)) fail(`largeur invalide : ${o.width}`);
if (!(scale > 0)) fail(`densité invalide : ${o.scale}`);
let baseUrl = null;
if (o['base-url']) {
  try { baseUrl = new URL(o['base-url'].replace(/\/?$/, '/')).href; } catch { fail(`URL invalide : ${o['base-url']}`); }
}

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
const browser = await launch();
let warnings = 0;
let count = 0;

try {
  for (const page of pages) {
    for (const theme of themes) {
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

      const label = `${page.file || page.url}${theme ? ` [${theme}]` : ''}`;
      const res = await p.goto(page.url || server.base + encodeURI(page.file), { waitUntil: 'networkidle' }).catch((e) => e);
      if (res instanceof Error || (res && !res.ok())) {
        console.log(`✗ ${label} : ${res instanceof Error ? res.message : `HTTP ${res.status()}`}`);
        warnings++;
        await ctx.close();
        continue;
      }
      await p.evaluate(async () => { await window.WF?.ready?.(); await document.fonts.ready; });
      if (!o.toolbar) await p.addStyleTag({ content: 'wf-toolbar { display: none !important; }' });
      await p.waitForTimeout(200);
      const broken = await p.locator('.wf-broken').count();
      if (broken) problems.push(`${broken} composant(s) en erreur (.wf-broken)`);

      const base = join(OUT, page.name + (theme ? `-${theme}` : ''));
      await mkdir(dirname(base), { recursive: true });
      const written = [];
      if (formats.includes('png')) {
        await p.screenshot({ path: `${base}.png`, fullPage: true });
        written.push(`${base}.png`);
      }
      if (formats.includes('pdf')) {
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
      count += written.length;
      console.log(`${problems.length ? '!' : '✓'} ${label} → ${written.map((w) => relative(ROOT, w)).join(', ')}`);
      problems.forEach((x) => console.log(`    ${x}`));
      warnings += problems.length;
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}

console.log(`\n${count} fichier(s) dans ${relative(ROOT, OUT) || '.'}${warnings ? ` — ${warnings} avertissement(s)` : ''}`);
process.exit(warnings ? 1 : 0);
