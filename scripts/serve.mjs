#!/usr/bin/env node
// Sert le dossier courant en HTTP avec rechargement automatique des pages à chaque modification.
// Usage : npm run serve [-- --port 3000] [--no-reload]  (ou : wf serve)
import { parseArgs } from 'node:util';
import { serve } from './server.mjs';

let o;
try {
  ({ values: o } = parseArgs({ options: {
    port: { type: 'string', short: 'p', default: process.env.PORT || '3000' },
    'no-reload': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  } }));
} catch (e) { console.error(`✗ ${e.message}`); process.exit(2); }
if (o.help) {
  console.log(`wf serve — sert le dossier courant en HTTP

Usage : npm run serve [-- options]

  -p, --port <n>   port (défaut : 3000, ou $PORT)
      --no-reload  sans rechargement automatique des pages
  -h, --help       affiche cette aide`);
  process.exit(0);
}
const port = Number(o.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) { console.error(`✗ port invalide : ${o.port}`); process.exit(2); }
const s = serve(process.cwd(), { port, livereload: !o['no-reload'] });
s.server.on('error', (e) => { console.error(`✗ ${e.code === 'EADDRINUSE' ? `le port ${port} est déjà utilisé (--port pour en choisir un autre)` : e.message}`); process.exit(1); });
s.server.on('listening', () => {
  console.log(`wf : http://localhost:${s.server.address().port}/${o['no-reload'] ? '' : '  (rechargement automatique)'}\nCtrl+C pour arrêter.`);
});
