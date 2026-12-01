// Serveur HTTP de wf (serve, export, check) : n'écoute que sur la machine par défaut (pas de fenêtre du pare-feu).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../scripts/server.mjs';

test('serve() écoute sur 127.0.0.1 par défaut et sert les fichiers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wf-serve-'));
  await writeFile(join(dir, 'index.html'), '<p>ok</p>');
  const s = serve(dir);
  await once(s.server, 'listening');
  try {
    assert.equal(s.server.address().address, '127.0.0.1');
    assert.match(s.base, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.equal(await (await fetch(`${s.base}index.html`)).text(), '<p>ok</p>');
  } finally { s.close(); }
});

test('serve() : host explicite pour le réseau local', async () => {
  const s = serve(await mkdtemp(join(tmpdir(), 'wf-serve-')), { host: '0.0.0.0' });
  await once(s.server, 'listening');
  try { assert.equal(s.server.address().address, '0.0.0.0'); } finally { s.close(); }
});
