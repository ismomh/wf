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
    const prev = await (await api('preview?path=app.json', { method: 'POST', body: JSON.stringify({ app: { name: 'Mémoire', lib: '../lib/' }, screens: [{ file: 'a.html', title: 'A', content: [{ heading: { title: 'H' } }] }] }) })).json();
    assert.deepEqual(prev.screens.map((x) => x.file).sort(), ['a.html', 'flow.html']);
    const generated = await (await fetch(`${base}${prev.base}a.html`)).text();
    assert.match(generated, /Mémoire/, 'page générée en mémoire');
    // Édition visuelle du JSON : HTML de chaque écran renvoyé, et annoté (data-wf-src) dans la page d'aperçu
    const screenA = prev.screens.find((x) => x.file === 'a.html');
    assert.equal(screenA.content, '<wf-heading title="H"></wf-heading>\n');
    assert.match(generated, /<wf-heading title="H" data-wf-src="0">/);
    assert.equal(prev.screens.find((x) => x.file === 'flow.html').content, null, 'carte des écrans non modifiable');
    assert.doesNotMatch(await readFile(join(dir, 'a.html'), 'utf8'), /Mémoire/, 'disque inchangé');
    // Vocabulaire d'extension : repli dans l'aperçu, vocabulaire fusionné renvoyé à l'éditeur (complétion, inspecteur)
    const extPrev = await (await api('preview?path=app.json', { method: 'POST', body: JSON.stringify({
      extensions: { name: 'essai', components: { field: { description: 'Champ', attributes: { bind: { type: 'string' } }, render: { as: 'input', attributes: { label: '{bind|label}' } } } } },
      app: { name: 'Ext', lib: '../lib/' }, screens: [{ file: 'a.html', title: 'A', content: [{ field: { bind: 'nomComplet' } }] }],
    }) })).json();
    assert.deepEqual(extPrev.warnings, []);
    assert.equal(extPrev.extensions.components.field.description, 'Champ');
    assert.match(extPrev.screens.find((x) => x.file === 'a.html').content, /^<wf-input label="Nom complet" data-wf-ext="field" data-wf-attrs='\{"bind":"nomComplet"\}'/);
    assert.equal((await fetch(`${base}${prev.base}index.html`)).status, 200, 'fichiers du projet servis sous l\'aperçu');
    assert.equal((await api('rename?from=sous/nouveau.html&to=sous/renomme.html', { method: 'POST' })).status, 200);
    assert.equal((await api('rename?from=index.html&to=sous/renomme.html', { method: 'POST' })).status, 409, 'cible existante');
    assert.equal((await api('file?path=sous/renomme.html', { method: 'DELETE' })).status, 200);
    assert.equal((await api('file?path=../x.html', { method: 'DELETE' })).status, 403);
    // Dossiers : créer (visible même vide), déplacer, refuser l'auto-inclusion, supprimer avec le compte des fichiers
    assert.equal((await api('mkdir?path=ecrans/vide', { method: 'POST' })).status, 200);
    assert.equal((await api('mkdir?path=ecrans/vide', { method: 'POST' })).status, 409, 'dossier existant');
    assert.equal((await api('mkdir?path=../dehors', { method: 'POST' })).status, 403);
    assert.ok((await (await api('info')).json()).dirs.includes('ecrans/vide'), 'dossier vide listé');
    assert.equal((await api('file?path=ecrans/p.html', { method: 'PUT', body: '<p>x</p>' })).status, 200);
    assert.equal((await api('rename?from=ecrans&to=ecrans/vide/x&dir=1', { method: 'POST' })).status, 400, 'pas dans lui-même');
    assert.equal((await api('rename?from=ecrans&to=sous/ecrans&dir=1', { method: 'POST' })).status, 200);
    const moved = await (await api('info')).json();
    assert.ok(moved.files.some((f) => f.path === 'sous/ecrans/p.html') && moved.dirs.includes('sous/ecrans/vide'));
    assert.equal((await api('dir?path=', { method: 'DELETE' })).status, 400, 'racine refusée');
    assert.deepEqual(await (await api('dir?path=sous/ecrans', { method: 'DELETE' })).json(), { ok: true, files: 1 });
    assert.ok(!(await (await api('info')).json()).dirs.some((d) => d.startsWith('sous/ecrans')));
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
