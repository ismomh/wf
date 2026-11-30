// Outils communs aux scripts Node : petit serveur HTTP statique et lancement de Chromium.
// (<wf-import> et <wf-include> exigent HTTP : on ne charge jamais les pages en file://.)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.md': 'text/markdown', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2',
};

/** Sert le dossier `root` sur un port libre ; renvoie { base, close }. */
export function serve(root) {
  const server = createServer(async (req, res) => {
    if (req.url === '/favicon.ico') return res.writeHead(204).end();
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    if (path.startsWith('..')) return res.writeHead(403).end('forbidden');
    try {
      const body = await readFile(join(root, path || 'index.html'));
      res.writeHead(200, { 'content-type': TYPES[extname(path).toLowerCase()] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end('not found'); }
  }).listen(0);
  return { base: `http://localhost:${server.address().port}/`, close: () => server.close() };
}

/**
 * Lance Chromium. Variables d'environnement :
 * PW_CHANNEL=chrome (Chrome installé) ou PW_EXECUTABLE_PATH=/chemin/vers/chromium ;
 * sinon le navigateur de Playwright (`npx playwright install chromium` une fois).
 */
export function launch() {
  const opts = {};
  if (process.env.PW_CHANNEL) opts.channel = process.env.PW_CHANNEL;
  if (process.env.PW_EXECUTABLE_PATH) opts.executablePath = process.env.PW_EXECUTABLE_PATH;
  return chromium.launch(opts);
}
