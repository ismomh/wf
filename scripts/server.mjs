// Outils communs aux scripts Node : petit serveur HTTP statique et lancement de Chromium.
// (<wf-import> et <wf-include> exigent HTTP : on ne charge jamais les pages en file://.)
import { createServer } from 'node:http';
import { watch } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.md': 'text/markdown', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2',
};

/** Script injecté dans les pages servies avec rechargement automatique. */
const RELOAD = '<script>new EventSource("/__wf/reload").onmessage = () => location.reload();</script>';
const IGNORED = /(^|[/\\])(node_modules|\.git|\.check|export)([/\\]|$)/;

/**
 * Sert le dossier `root` en HTTP ; renvoie { base, ready, close, server } (ready : promesse résolue à l'écoute).
 * Options : port (défaut : port libre), host (défaut : 127.0.0.1, la machine seule : aucune fenêtre du pare-feu ;
 * « 0.0.0.0 » pour le réseau local), livereload (recharge les pages quand un fichier change),
 * handler(req, res, url) : routes supplémentaires, renvoie true si la requête est traitée.
 */
export function serve(root, { port = 0, host = '127.0.0.1', livereload = false, handler } = {}) {
  const clients = new Set();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/favicon.ico') return res.writeHead(204).end();
    if (handler && (await handler(req, res, url))) return;
    if (livereload && url.pathname === '/__wf/reload') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' }).write(': wf\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    if (path.startsWith('..')) return res.writeHead(403).end('forbidden');
    try {
      if (!path || (await stat(join(root, path))).isDirectory()) path = join(path, 'index.html');
      let body = await readFile(join(root, path));
      const type = TYPES[extname(path).toLowerCase()] || 'application/octet-stream';
      if (livereload && type.startsWith('text/html')) {
        const html = body.toString('utf8');
        body = html.includes('</body>') ? html.replace('</body>', `${RELOAD}</body>`) : html + RELOAD;
      }
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
    } catch { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('introuvable'); }
  }).listen(port, host);
  let watcher = null;
  if (livereload) {
    let timer = null;
    // Chaque message porte les fichiers modifiés (séparés par des virgules) : les pages se rechargent,
    // l'éditeur s'en sert pour repérer les fichiers changés sur le disque.
    const changedFiles = new Set();
    watcher = watch(root, { recursive: true }, (_ev, file) => {
      if (file && IGNORED.test(file)) return;
      if (file) changedFiles.add(String(file).split(sep).join('/'));
      clearTimeout(timer);
      timer = setTimeout(() => {
        const msg = [...changedFiles].join(',') || 'reload';
        changedFiles.clear();
        for (const c of clients) c.write(`data: ${msg}\n\n`);
      }, 120);
    });
  }
  const close = () => { watcher?.close(); for (const c of clients) c.end(); server.close(); };
  // Adresse de la machine elle-même : 127.0.0.1 explicite (« localhost » peut désigner ::1, où rien n'écoute)
  const local = host === '127.0.0.1' ? '127.0.0.1' : 'localhost';
  // Calculée à la demande : avec une adresse précise, le port n'est connu qu'une fois le serveur à l'écoute
  const ready = new Promise((ok, ko) => { server.once('listening', ok); server.once('error', ko); });
  ready.catch(() => {}); // l'erreur reste signalée par l'événement 'error' du serveur
  return { ready, get base() { return `http://${local}:${server.address()?.port ?? port}/`; }, close, server };
}

/**
 * Lance un navigateur Chromium. Ordre d'essai :
 * 1. PW_EXECUTABLE_PATH=/chemin/vers/chromium ou PW_CHANNEL=chrome|msedge s'ils sont définis ;
 * 2. le Chromium téléchargé par Playwright (`npx playwright install chromium`) ;
 * 3. Google Chrome, puis Microsoft Edge, s'ils sont installés sur la machine.
 * En cas d'échec, l'erreur explique quoi installer (code « WF_NO_BROWSER »).
 */
export async function launch() {
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch {
    throw Object.assign(new Error('Playwright est introuvable : réinstallez wf (npm install -g github:ismomh/wf) ou lancez npm install playwright dans le projet.'), { code: 'WF_NO_BROWSER' });
  }
  if (process.env.PW_EXECUTABLE_PATH || process.env.PW_CHANNEL) {
    const opts = {};
    if (process.env.PW_CHANNEL) opts.channel = process.env.PW_CHANNEL;
    if (process.env.PW_EXECUTABLE_PATH) opts.executablePath = process.env.PW_EXECUTABLE_PATH;
    try { return await chromium.launch(opts); } catch (e) {
      throw Object.assign(new Error(`Impossible de lancer le navigateur indiqué par ${process.env.PW_EXECUTABLE_PATH ? 'PW_EXECUTABLE_PATH' : 'PW_CHANNEL'} : ${String(e.message).split('\n')[0]}`), { code: 'WF_NO_BROWSER' });
    }
  }
  const errors = [];
  for (const opts of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try { return await chromium.launch(opts); } catch (e) { errors.push(`${opts.channel || 'chromium de Playwright'} : ${String(e.message).split('\n')[0]}`); }
  }
  throw Object.assign(new Error('Aucun navigateur trouvé pour l\'export. Installez Google Chrome, ou téléchargez le Chromium de Playwright : npx playwright install chromium'
    + ` (essais : ${errors.join(' ; ')})`), { code: 'WF_NO_BROWSER' });
}

/** Lance le navigateur ou quitte avec un message clair (commandes en ligne). */
export async function launchOrExit() {
  try { return await launch(); } catch (e) {
    console.error(`✗ ${e.code === 'WF_NO_BROWSER' ? e.message.replace(/ \(essais : .*$/, '') : e.message}`);
    if (e.code === 'WF_NO_BROWSER' && /essais/.test(e.message)) console.error(`  ${e.message.match(/\(essais : (.*)\)$/)?.[1] || ''}`);
    process.exit(2);
  }
}
