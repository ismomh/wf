// Tests du serveur de wf edit (API locale), sans navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startEditor } from '../scripts/edit.mjs';

test("wf edit : interface, jeton, chemins, écriture, génération", async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wf-edit-'));
  await writeFile(join(dir, 'index.html'), '<!doctype html><html><body><wf-badge>Salut</wf-badge></body></html>');
  await writeFile(join(dir, 'app.json'), JSON.stringify({ app: { name: 'T', lib: '../lib/' }, screens: [{ file: 'a.html', title: 'A' }] }));
  const s = startEditor(dir, { port: 0 });
  await once(s.server, 'listening');
  const base = `http://127.0.0.1:${s.server.address().port}`;
  try {
    const page = await (await fetch(`${base}/__wf/editor/`)).text();
    const token = page.match(/name="wf-token" content="([0-9a-f]+)"/)?.[1];
    assert.ok(token, 'jeton injecté dans la page');
    assert.match(page, /<script type="importmap">.*"@codemirror\/view"/s, 'import map CodeMirror');
    assert.equal((await fetch(`${base}/__wf/modules/@codemirror/view/package.json`)).status, 200);
    const api = (path, opts = {}) => fetch(`${base}/__wf/api/${path}`, { ...opts, headers: { 'x-wf-token': token, ...(opts.headers || {}) } });

    assert.equal((await fetch(`${base}/__wf/api/info`)).status, 403, 'sans jeton');
    // fetch ignore l'en-tête Host : requête HTTP brute
    const foreign = await new Promise((ok, ko) => request(`${base}/__wf/editor/`, { headers: { host: 'evil.example' } }, (r) => { r.resume(); ok(r.statusCode); }).on('error', ko).end());
    assert.equal(foreign, 403, 'hôte étranger');

    const info = await (await api('info')).json();
    assert.deepEqual(info.files.map((f) => f.path), ['app.json', 'index.html']);
    assert.equal((await api('file?path=../x.html')).status, 403);
    assert.equal((await api('file?path=x.exe')).status, 400);
    assert.equal((await api('file?path=absent.html')).status, 404);

    assert.equal((await api('file?path=sous/nouveau.html', { method: 'PUT', body: '<p>ok</p>' })).status, 200);
    assert.equal(await readFile(join(dir, 'sous', 'nouveau.html'), 'utf8'), '<p>ok</p>');
    assert.equal((await api('file?path=../evil.html', { method: 'PUT', body: 'x' })).status, 403);

    const gen = await (await api('generate?path=app.json', { method: 'POST' })).json();
    assert.deepEqual(gen.files.sort(), ['a.html', 'flow.html', 'layout.html']);
    assert.match(await readFile(join(dir, 'a.html'), 'utf8'), /Généré par wf/);
    // Recherche, aperçu JSON en mémoire, renommer, supprimer
    const found = await (await api('search?q=Salut')).json();
    assert.deepEqual(found.results.map((r) => [r.path, r.line]), [['index.html', 1]]);
    const prev = await (await api('preview?path=app.json', { method: 'POST', body: JSON.stringify({ app: { name: 'Mémoire', lib: '../lib/' }, screens: [{ file: 'a.html', title: 'A' }] }) })).json();
    assert.deepEqual(prev.screens.map((x) => x.file).sort(), ['a.html', 'flow.html']);
    const generated = await (await fetch(`${base}${prev.base}a.html`)).text();
    assert.match(generated, /Mémoire/, 'page générée en mémoire');
    assert.doesNotMatch(await readFile(join(dir, 'a.html'), 'utf8'), /Mémoire/, 'disque inchangé');
    assert.equal((await fetch(`${base}${prev.base}index.html`)).status, 200, 'fichiers du projet servis sous l\'aperçu');
    assert.equal((await api('rename?from=sous/nouveau.html&to=sous/renomme.html', { method: 'POST' })).status, 200);
    assert.equal((await api('rename?from=index.html&to=sous/renomme.html', { method: 'POST' })).status, 409, 'cible existante');
    assert.equal((await api('file?path=sous/renomme.html', { method: 'DELETE' })).status, 200);
    assert.equal((await api('file?path=../x.html', { method: 'DELETE' })).status, 403);
    // Partage : lecture seule, protégé par un jeton dans le chemin
    const sh = await (await api('share?page=index.html', { method: 'POST' })).json();
    assert.ok(sh.port > 0);
    const shared = `http://127.0.0.1:${sh.port}`;
    const path = sh.url ? new URL(sh.url).pathname : null;
    if (path) {
      assert.equal((await fetch(shared + path)).status, 200);
      assert.equal((await fetch(`${shared}/mauvais-jeton/index.html`)).status, 404);
      assert.equal((await fetch(shared + path, { method: 'PUT', body: 'x' })).status, 404, 'aucune écriture');
    }
    await api('share?stop=1', { method: 'POST' });
    // Le projet est servi normalement, avec rechargement automatique
    assert.match(await (await fetch(`${base}/index.html`)).text(), /__wf\/reload/);
  } finally { s.close(); }
});
