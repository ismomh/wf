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
 * Sert le dossier `root` en HTTP ; renvoie { base, close }.
 * Options : port (défaut : port libre), host (défaut : toutes les interfaces), livereload (recharge les pages
 * quand un fichier change), handler(req, res, url) : routes supplémentaires, renvoie true si la requête est traitée.
 */
export function serve(root, { port = 0, host, livereload = false, handler } = {}) {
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
  return { base: `http://localhost:${server.address()?.port ?? port}/`, close, server };
}

/**
 * Lance Chromium. Variables d'environnement :
 * PW_CHANNEL=chrome (Chrome installé) ou PW_EXECUTABLE_PATH=/chemin/vers/chromium ;
 * sinon le navigateur de Playwright (`npx playwright install chromium` une fois).
 */
export async function launch() {
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch {
    console.error('✗ Playwright est nécessaire pour cette commande : npm install playwright (puis npx playwright install chromium).');
    process.exit(2);
  }
  const opts = {};
  if (process.env.PW_CHANNEL) opts.channel = process.env.PW_CHANNEL;
  if (process.env.PW_EXECUTABLE_PATH) opts.executablePath = process.env.PW_EXECUTABLE_PATH;
  return chromium.launch(opts);
}
