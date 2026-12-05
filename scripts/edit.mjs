#!/usr/bin/env node
// wf edit : éditeur de maquettes dans le navigateur, sur le dossier courant.
// - Interface servie depuis editor/ (wf) ; CodeMirror servi depuis node_modules par une import map (optionnel :
//   sans lui, l'éditeur passe à une zone de texte simple).
// - API locale de lecture / écriture des fichiers du projet, protégée par un jeton et limitée à 127.0.0.1.
// Usage : wf edit [--port 3100] [--open]
import { parseArgs } from 'node:util';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serve } from './server.mjs';
import { generateApp } from './generate.mjs';
import { annotate } from '../editor/html-tree.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const WF_ROOT = join(HERE, '..');
const MARK = 'Généré par wf (npm run generate)';
const EDITABLE = new Set(['.html', '.json', '.yaml', '.yml', '.css', '.js', '.md']);
const SKIP = new Set(['node_modules', '.git', '.check', 'export']);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.md': 'text/markdown; charset=utf-8',
};
/** Script ajouté aux pages d'aperçu : collecte les erreurs pour la barre d'état de l'éditeur. */
const CAPTURE = '<script>window.__wfErrors=[];addEventListener("error",function(e){__wfErrors.push(e.message)});'
  + '(function(){var c=console.error;console.error=function(){__wfErrors.push([].slice.call(arguments).join(" "));c.apply(console,arguments)}})();</script>';

/** Fichier statique du projet (lecture seule), pour l'aperçu en mémoire et le partage. */
async function sendStatic(res, root, rel) {
  let file = resolve(root, rel);
  if (file !== root && !file.startsWith(root + sep)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' }).end(await readFile(file));
  } catch { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('introuvable'); }
}

/** Adresse IPv4 du réseau local (pour l'aperçu sur téléphone). */
const lanAddress = () => Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address || null;

/* ---------------------------------------------------------------------------- */
/* CodeMirror : import map construite depuis les paquets installés               */
/* ---------------------------------------------------------------------------- */
const ROOT_PKGS = ['codemirror', '@codemirror/lang-html', '@codemirror/lang-json', '@codemirror/lang-css', '@codemirror/lang-javascript', '@codemirror/lang-yaml'];

function entryOf(pkg) {
  let e = pkg.exports;
  if (e && typeof e === 'object' && e['.']) e = e['.'];
  if (e && typeof e === 'object') e = e.import ?? e.browser ?? e.default;
  if (e && typeof e === 'object') e = e.default;
  return String(e || pkg.module || pkg.main || 'index.js').replace(/^\.\//, '');
}

/** Dossier d'un paquet installé, cherché dans les node_modules des dossiers parents (comme Node). */
function findPkg(name, fromDir) {
  for (let d = fromDir; ; d = dirname(d)) {
    const file = join(d, 'node_modules', name, 'package.json');
    if (existsSync(file)) return file;
    if (dirname(d) === d) return null;
  }
}

/** { imports: { nom: url }, dirs: Map(nom → dossier) } ou null si CodeMirror n'est pas installé. */
function codemirrorMap() {
  const dirs = new Map(), imports = {};
  const visit = (name, fromDir) => {
    if (dirs.has(name)) return true;
    const file = findPkg(name, fromDir);
    if (!file) return false;
    const pkg = JSON.parse(readFileSync(file, 'utf8'));
    dirs.set(name, dirname(file));
    imports[name] = `/__wf/modules/${name}/${entryOf(pkg)}`;
    for (const d of Object.keys(pkg.dependencies || {})) visit(d, dirname(file));
    return true;
  };
  if (!visit('codemirror', HERE)) return null;
  for (const p of ROOT_PKGS) visit(p, HERE);
  return { imports, dirs };
}

/* ---------------------------------------------------------------------------- */
/* Fichiers du projet                                                            */
/* ---------------------------------------------------------------------------- */
async function listFiles(root, dir = root, out = [], dirs = null) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) { dirs?.push(relative(root, p).split(sep).join('/')); await listFiles(root, p, out, dirs); }
    else if (EDITABLE.has(extname(e.name).toLowerCase())) {
      const head = extname(e.name) === '.html' ? (await readFile(p, 'utf8')).slice(0, 400) : '';
      out.push({ path: relative(root, p).split(sep).join('/'), generated: head.includes(MARK), page: /<!doctype|<html[\s>]/i.test(head) });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Fichier ou dossier sous le projet (sans contrôle d'extension : pages ou dossiers à exporter). */
function insideDir(root, p) {
  const abs = resolve(root, String(p || '.'));
  if (abs !== root && !abs.startsWith(root + sep)) throw Object.assign(new Error('chemin hors du projet'), { status: 403 });
  return abs;
}

/** Partage en lecture seule sur le réseau local : fichiers du projet servis sous /<jeton>/…, rien d'autre. */
function startShare(root) {
  const token = randomBytes(12).toString('hex');
  return new Promise((ok, ko) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      const parts = url.pathname.split('/');
      if (parts[1] !== token || req.method !== 'GET') return res.writeHead(404).end();
      sendStatic(res, root, decodeURIComponent(parts.slice(2).join('/')));
    }).listen(0, '0.0.0.0', () => ok({ server, token, port: server.address().port })).on('error', ko);
  });
}

function insideRoot(root, p) {
  const abs = resolve(root, String(p || ''));
  if (abs !== root && !abs.startsWith(root + sep)) throw Object.assign(new Error('chemin hors du projet'), { status: 403 });
  if (!EDITABLE.has(extname(abs).toLowerCase())) throw Object.assign(new Error(`type de fichier non modifiable : ${extname(abs) || '(aucun)'}`), { status: 400 });
  return abs;
}

const body = (req) => new Promise((ok, ko) => {
  const chunks = []; let size = 0;
  req.on('data', (c) => { size += c.length; if (size > 5e6) { ko(Object.assign(new Error('fichier trop gros'), { status: 413 })); req.destroy(); } else chunks.push(c); });
  req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
  req.on('error', ko);
});

/* ---------------------------------------------------------------------------- */
/* Serveur                                                                       */
/* ---------------------------------------------------------------------------- */
export function startEditor(root, { port = 3100 } = {}) {
  const token = randomBytes(16).toString('hex');
  const previews = new Map(); // id → Map(chemin relatif → contenu) : pages générées en mémoire (aperçu JSON / YAML)
  let share = null; // serveur de partage sur le réseau local (lecture seule)
  const cm = codemirrorMap();
  const json = (res, status, data) => res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(data));

  const handler = async (req, res, url) => {
    const p = url.pathname;
    if (!p.startsWith('/__wf/')) return false;
    // Uniquement depuis la machine locale (protection contre le « DNS rebinding »)
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '')) { res.writeHead(403).end('hôte refusé'); return true; }

    if (p === '/__wf/editor' || p === '/__wf/editor/') {
      let html = await readFile(join(WF_ROOT, 'editor', 'index.html'), 'utf8');
      html = html.replace('<!--wf:token-->', `<meta name="wf-token" content="${token}">`)
        .replace('<!--wf:importmap-->', cm ? `<script type="importmap">${JSON.stringify({ imports: cm.imports })}</script>` : '');
      res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }).end(html);
      return true;
    }
    if (p.startsWith('/__wf/editor/') || p.startsWith('/__wf/lib/')) {
      const base = p.startsWith('/__wf/lib/') ? join(WF_ROOT, 'lib') : join(WF_ROOT, 'editor');
      const file = resolve(base, decodeURIComponent(p.replace(/^\/__wf\/(editor|lib)\//, '')));
      if (!file.startsWith(base + sep) || !existsSync(file)) { res.writeHead(404).end(); return true; }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(await readFile(file));
      return true;
    }
    if (p.startsWith('/__wf/modules/')) {
      const rest = decodeURIComponent(p.slice('/__wf/modules/'.length));
      const name = rest.startsWith('@') ? rest.split('/').slice(0, 2).join('/') : rest.split('/')[0];
      const dir = cm?.dirs.get(name);
      const file = dir && resolve(dir, rest.slice(name.length + 1));
      if (!file || !file.startsWith(dir + sep) || !existsSync(file)) { res.writeHead(404).end(); return true; }
      res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'max-age=3600' }).end(await readFile(file));
      return true;
    }
    // Aperçu en mémoire d'une application JSON / YAML non enregistrée : fichiers générés, sinon fichiers du projet
    if (p.startsWith('/__wf/preview/')) {
      const [, , , id, ...rest] = p.split('/');
      const rel = decodeURIComponent(rest.join('/'));
      const files = previews.get(id);
      if (files?.has(rel)) {
        const html = files.get(rel);
        res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' })
          .end(/<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + CAPTURE) : CAPTURE + html);
      } else await sendStatic(res, root, rel);
      return true;
    }
    if (!p.startsWith('/__wf/api/')) return false;
    if (req.headers['x-wf-token'] !== token) { json(res, 403, { error: 'jeton manquant ou invalide' }); return true; }
    try {
      if (p === '/__wf/api/info' && req.method === 'GET') {
        const pkg = JSON.parse(await readFile(join(WF_ROOT, 'package.json'), 'utf8'));
        const dirs = [];
        const files = await listFiles(root, root, [], dirs);
        json(res, 200, { project: root.split(sep).pop(), version: pkg.version, codemirror: !!cm, files, dirs: dirs.sort() });
      } else if (p === '/__wf/api/file' && req.method === 'GET') {
        const file = insideRoot(root, url.searchParams.get('path'));
        json(res, 200, { path: url.searchParams.get('path'), content: await readFile(file, 'utf8') });
      } else if (p === '/__wf/api/file' && req.method === 'PUT') {
        const file = insideRoot(root, url.searchParams.get('path'));
        const content = await body(req);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, content);
        json(res, 200, { ok: true, path: relative(root, file).split(sep).join('/') });
      } else if (p === '/__wf/api/generate' && req.method === 'POST') {
        const file = insideRoot(root, url.searchParams.get('path'));
        const result = await generateApp(file);
        for (const f of result.files) {
          if (existsSync(f.path) && !(await readFile(f.path, 'utf8')).includes(MARK)) {
            return json(res, 409, { error: `${relative(root, f.path)} existe et n'a pas été généré par wf : rien n'a été écrit` }), true;
          }
          insideRoot(root, relative(root, f.path));
        }
        for (const f of result.files) { await mkdir(dirname(f.path), { recursive: true }); await writeFile(f.path, f.content); }
        json(res, 200, { files: result.files.map((f) => relative(root, f.path).split(sep).join('/')), warnings: result.warnings });
      } else if (p === '/__wf/api/file' && req.method === 'DELETE') {
        const file = insideRoot(root, url.searchParams.get('path'));
        await rm(file);
        json(res, 200, { ok: true });
      } else if (p === '/__wf/api/mkdir' && req.method === 'POST') {
        const dir = insideDir(root, url.searchParams.get('path'));
        if (dir === root || !/^[\w\- ./]+$/.test(url.searchParams.get('path') || '')) throw Object.assign(new Error('nom de dossier invalide'), { status: 400 });
        if (existsSync(dir)) throw Object.assign(new Error('ce dossier existe déjà'), { status: 409 });
        await mkdir(dir, { recursive: true });
        json(res, 200, { ok: true, path: relative(root, dir).split(sep).join('/') });
      } else if (p === '/__wf/api/dir' && req.method === 'DELETE') {
        const dir = insideDir(root, url.searchParams.get('path'));
        if (dir === root || !(await stat(dir)).isDirectory()) throw Object.assign(new Error('dossier invalide'), { status: 400 });
        const count = (await listFiles(root, dir)).length;
        await rm(dir, { recursive: true });
        json(res, 200, { ok: true, files: count });
      } else if (p === '/__wf/api/rename' && req.method === 'POST' && url.searchParams.get('dir')) {
        // Dossier : renommer ou déplacer (jamais dans lui-même)
        const from = insideDir(root, url.searchParams.get('from')), to = insideDir(root, url.searchParams.get('to'));
        if (from === root || to === root || !(await stat(from)).isDirectory()) throw Object.assign(new Error('dossier invalide'), { status: 400 });
        if (to === from || to.startsWith(from + sep)) throw Object.assign(new Error('impossible de déplacer un dossier dans lui-même'), { status: 400 });
        if (existsSync(to)) throw Object.assign(new Error('un fichier ou dossier porte déjà ce nom'), { status: 409 });
        await mkdir(dirname(to), { recursive: true });
        await rename(from, to);
        json(res, 200, { ok: true, path: relative(root, to).split(sep).join('/') });
      } else if (p === '/__wf/api/rename' && req.method === 'POST') {
        const from = insideRoot(root, url.searchParams.get('from')), to = insideRoot(root, url.searchParams.get('to'));
        if (existsSync(to)) throw Object.assign(new Error('un fichier porte déjà ce nom'), { status: 409 });
        await mkdir(dirname(to), { recursive: true });
        await rename(from, to);
        json(res, 200, { ok: true, path: relative(root, to).split(sep).join('/') });
      } else if (p === '/__wf/api/search' && req.method === 'GET') {
        const q = (url.searchParams.get('q') || '').trim();
        if (q.length < 2) return json(res, 200, { results: [] }), true;
        const needle = q.toLowerCase(), results = [];
        for (const f of await listFiles(root)) {
          const lines = (await readFile(join(root, f.path), 'utf8')).split('\n');
          lines.forEach((l, i) => { if (results.length < 300 && l.toLowerCase().includes(needle)) results.push({ path: f.path, line: i + 1, col: l.toLowerCase().indexOf(needle), text: l.trim().slice(0, 160) }); });
        }
        json(res, 200, { results, truncated: results.length >= 300 });
      } else if (p === '/__wf/api/preview' && req.method === 'POST') {
        const file = insideRoot(root, url.searchParams.get('path'));
        const text = await body(req);
        // Contenu de chaque écran annoté (data-wf-src) : l'éditeur visuel travaille sur ce HTML puis le reconvertit en JSON
        const isJson = !/\.ya?ml$/i.test(file);
        const { files, warnings, contents, extensions } = await generateApp(file, { text, annotate: isJson ? (h) => annotate(h) : undefined });
        const id = randomBytes(8).toString('hex');
        previews.set(id, new Map(files.map((f) => [relative(root, f.path).split(sep).join('/'), f.content])));
        while (previews.size > 6) previews.delete(previews.keys().next().value);
        const spec = /\.ya?ml$/i.test(file) ? null : (() => { try { return JSON.parse(text); } catch { return null; } })();
        const screens = files.filter((f) => !f.path.endsWith('layout.html')).map((f) => {
          const name = relative(dirname(file), f.path).split(sep).join('/');
          const s = spec?.screens?.find((x) => x.file === name);
          return { file: name, title: s?.title || (name === 'flow.html' ? 'Carte des écrans' : f.content.match(/<title>([^<—]+)/)?.[1]?.trim() || name), content: contents?.get(name) ?? null };
        });
        json(res, 200, { id, base: `/__wf/preview/${id}/`, screens, warnings, extensions });
      } else if (p === '/__wf/api/export' && req.method === 'POST') {
        const opts = JSON.parse((await body(req)) || '{}');
        const pages = (opts.pages || []).map((x) => relative(root, insideDir(root, x)) || '.');
        if (!pages.length) throw Object.assign(new Error('aucune page à exporter'), { status: 400 });
        const args = [join(HERE, 'export.mjs'), ...pages, '-f', opts.format === 'pdf' ? 'pdf' : 'png'];
        if (opts.single) args.push('--single', '--name', String(opts.name || 'maquette').replace(/[^\w-]/g, '-'));
        const out = await new Promise((ok) => {
          const child = spawn(process.execPath, args, { cwd: root, env: process.env });
          let log = '';
          child.stdout.on('data', (d) => { log += d; });
          child.stderr.on('data', (d) => { log += d; });
          child.on('exit', (code) => ok({ code, log }));
        });
        // Chemins affichés par export.mjs (séparateur « \\ » sous Windows) → chemins web du projet
        const files = [...out.log.matchAll(/(?:→|\u2192)\s*([^\n]+)/g)].flatMap((m) => m[1].split(', ').map((x) => x.replace(/\s*\(.*\)$/, '').trim().replace(/\\/g, '/')))
          .filter((x) => /^export\//.test(x));
        json(res, out.code === 2 ? 400 : 200, { ok: out.code !== 2, code: out.code, files, dir: join(root, 'export'), log: out.log.trim() });
      } else if (p === '/__wf/api/share' && req.method === 'POST') {
        if (url.searchParams.get('stop')) { share?.server.close(); share = null; return json(res, 200, { stopped: true }), true; }
        const page = url.searchParams.get('page') || '';
        if (!share) share = await startShare(root);
        const host = lanAddress();
        const link = host ? `http://${host}:${share.port}/${share.token}/${page}` : null;
        let svg = null;
        try { if (link) svg = (await import('uqr')).renderSVG(link, { border: 2 }); } catch { /* QR code indisponible */ }
        json(res, 200, { url: link, svg, port: share.port, lan: !!host });
      } else json(res, 404, { error: 'route inconnue' });
    } catch (e) {
      json(res, e.status || (e.code === 'ENOENT' ? 404 : 400), { error: e.code === 'ENOENT' ? 'fichier introuvable' : e.message });
    }
    return true;
  };

  const s = serve(root, { port, host: '127.0.0.1', livereload: true, handler });
  const close = s.close;
  s.close = () => { share?.server.close(); close(); };
  return s;
}

/* ---------------------------------------------------------------------------- */
/* CLI                                                                           */
/* ---------------------------------------------------------------------------- */
async function main() {
  let o;
  try {
    ({ values: o } = parseArgs({ options: {
      port: { type: 'string', short: 'p', default: '3100' },
      open: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    } }));
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(2); }
  if (o.help) {
    console.log(`wf edit — éditeur de maquettes dans le navigateur, sur le dossier courant

Usage : wf edit [options]

  -p, --port <n>   port (défaut : 3100)
      --open       ouvre l'éditeur dans le navigateur
  -h, --help       affiche cette aide

Fichiers, palette de composants, code avec complétion, aperçu en direct (thème, appareil),
nouvel écran, mode JSON (Ctrl+S régénère les pages). Accessible depuis cette machine uniquement.`);
    return;
  }
  const port = Number(o.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) { console.error(`✗ port invalide : ${o.port}`); process.exit(2); }
  const root = process.cwd();
  if (!(await stat(root)).isDirectory()) process.exit(2);
  const s = startEditor(root, { port });
  s.server.on('error', (e) => { console.error(`✗ ${e.code === 'EADDRINUSE' ? `le port ${port} est déjà utilisé (--port pour en choisir un autre)` : e.message}`); process.exit(1); });
  s.server.on('listening', () => {
    const url = `http://localhost:${s.server.address().port}/__wf/editor/`;
    console.log(`wf edit : ${url}\nDossier : ${root}${codemirrorMap() ? '' : '\n(CodeMirror absent : éditeur simple ; npm install codemirror pour la coloration et la complétion)'}\nCtrl+C pour arrêter.`);
    if (o.open) {
      const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
      spawn(cmd, process.platform === 'win32' ? ['/c', 'start', '', url] : [url], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
