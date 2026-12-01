#!/usr/bin/env node
// Sert le dossier courant en HTTP avec rechargement automatique des pages à chaque modification.
// Usage : npm run serve [-- --port 3000] [--host 0.0.0.0] [--no-reload]  (ou : wf serve)
import { parseArgs } from 'node:util';
import { networkInterfaces } from 'node:os';
import { serve } from './server.mjs';

let o;
try {
  ({ values: o } = parseArgs({ options: {
    port: { type: 'string', short: 'p', default: process.env.PORT || '3000' },
    host: { type: 'string', default: '127.0.0.1' },
    'no-reload': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  } }));
} catch (e) { console.error(`✗ ${e.message}`); process.exit(2); }
if (o.help) {
  console.log(`wf serve — sert le dossier courant en HTTP

Usage : npm run serve [-- options]

  -p, --port <n>     port (défaut : 3000, ou $PORT)
      --host <ip>    adresse d'écoute (défaut : 127.0.0.1, cette machine seulement) ;
                     0.0.0.0 pour ouvrir l'aperçu au réseau local (téléphone, collègue) :
                     le pare-feu de Windows demandera alors l'autorisation
      --no-reload    sans rechargement automatique des pages
  -h, --help         affiche cette aide`);
  process.exit(0);
}
const port = Number(o.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) { console.error(`✗ port invalide : ${o.port}`); process.exit(2); }
const s = serve(process.cwd(), { port, host: o.host, livereload: !o['no-reload'] });
s.server.on('error', (e) => { console.error(`✗ ${e.code === 'EADDRINUSE' ? `le port ${port} est déjà utilisé (--port pour en choisir un autre)` : e.message}`); process.exit(1); });
s.server.on('listening', () => {
  const p = s.server.address().port;
  console.log(`wf : http://localhost:${p}/${o['no-reload'] ? '' : '  (rechargement automatique)'}`);
  if (!['127.0.0.1', 'localhost', '::1'].includes(o.host)) { // ouvert au réseau : adresses à donner aux autres appareils
    const lan = Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => `http://${a.address}:${p}/`);
    console.log(`Réseau local : ${lan.join(', ') || '(aucune adresse trouvée)'}`);
  }
  console.log('Ctrl+C pour arrêter.');
});
