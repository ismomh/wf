#!/usr/bin/env node
// wf edit : éditeur de maquettes dans le navigateur, sur le dossier courant.
// - Interface servie depuis editor/ (wf) ; CodeMirror servi depuis node_modules par une import map (optionnel :
//   sans lui, l'éditeur passe à une zone de texte simple).
// - API locale de lecture / écriture des fichiers du projet, protégée par un jeton et limitée à 127.0.0.1.
// Usage : wf edit [--port 3100] [--open]
import { parseArgs } from 'node:util';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serve } from './server.mjs';
import { generateApp } from './generate.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WF_ROOT = join(HERE, '..');
const MARK = 'Généré par wf (npm run generate)';
const EDITABLE = new Set(['.html', '.json', '.yaml', '.yml', '.css', '.js', '.md']);
const SKIP = new Set(['node_modules', '.git', '.check', 'export']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

/* ---------------------------------------------------------------------------- */
/* CodeMirror : import map construite depuis les paquets installés               */
/* ---------------------------------------------------------------------------- */
const ROOT_PKGS = ['codemirror', '@codemirror/lang-html', '@codemirror/lang-json', '@codemirror/lang-css', '@codemirror/lang-javascript'];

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
async function listFiles(root, dir = root, out = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) await listFiles(root, p, out);
    else if (EDITABLE.has(extname(e.name).toLowerCase())) {
      const head = extname(e.name) === '.html' ? (await readFile(p, 'utf8')).slice(0, 400) : '';
      out.push({ path: relative(root, p).split(sep).join('/'), generated: head.includes(MARK), page: /<!doctype|<html[\s>]/i.test(head) });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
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
    if (!p.startsWith('/__wf/api/')) return false;
    if (req.headers['x-wf-token'] !== token) { json(res, 403, { error: 'jeton manquant ou invalide' }); return true; }
    try {
      if (p === '/__wf/api/info' && req.method === 'GET') {
        const pkg = JSON.parse(await readFile(join(WF_ROOT, 'package.json'), 'utf8'));
        json(res, 200, { project: root.split(sep).pop(), version: pkg.version, codemirror: !!cm, files: await listFiles(root) });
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
      } else json(res, 404, { error: 'route inconnue' });
    } catch (e) {
      json(res, e.status || (e.code === 'ENOENT' ? 404 : 400), { error: e.code === 'ENOENT' ? 'fichier introuvable' : e.message });
    }
    return true;
  };

  return serve(root, { port, host: '127.0.0.1', livereload: true, handler });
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
