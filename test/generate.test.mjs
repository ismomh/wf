// Tests du générateur d'écrans (scripts/generate.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateApp } from '../scripts/generate.mjs';

const tmp = () => mkdtemp(join(tmpdir(), 'wf-test-'));
async function gen(spec, name = 'app.json') {
  const dir = await tmp();
  const file = join(dir, name);
  await writeFile(file, typeof spec === 'string' ? spec : JSON.stringify(spec));
  const r = await generateApp(file);
  const byName = Object.fromEntries(r.files.map((f) => [f.path.slice(dir.length + 1), f.content]));
  return { ...r, byName };
}
const base = (screens, app = {}) => ({ app: { name: 'Test', lib: '../lib/', ...app }, screens });

test("l'exemple du dépôt se génère sans avertissement et à l'identique", async () => {
  const r = await generateApp(new URL('../examples/json/app.json', import.meta.url).pathname);
  assert.deepEqual(r.warnings, []);
  for (const f of r.files) assert.equal(await readFile(f.path, 'utf8'), f.content, `${f.path} pas à jour`);
});

test('produit layout, écrans et carte ; composants, booléens, listes, lignes de tableau, slots', async () => {
  const { byName, warnings } = await gen(base([
    { file: 'index.html', title: 'Accueil', icon: 'home', group: 'G', content: [
      { card: { title: 'Carte', slots: { actions: [{ button: { ghost: true, icon: 'edit' } }] }, content: [
        { select: { options: ['A', 'B'], required: true, disabled: false } },
        { table: { columns: ['X', 'Y'], content: [['1', '2']] } },
      ] } },
      { button: { href: 'b.html', content: 'Vers B' } },
    ] },
    { file: 'b.html', title: 'Page B', menu: false, content: 'Texte' },
  ]));
  assert.deepEqual(warnings, []);
  assert.deepEqual(Object.keys(byName).sort(), ['b.html', 'flow.html', 'index.html', 'layout.html']);
  const i = byName['index.html'];
  assert.match(i, /<wf-select options="A\|B" required><\/wf-select>/);
  assert.match(i, /<wf-button slot="actions" ghost icon="edit"><\/wf-button>/);
  assert.match(i, /1 \| 2/);
  assert.match(i, /<app-layout active="Accueil">/);
  assert.match(byName['layout.html'], /items="# G\|\[home\]Accueil@index.html\|# Maquette\|\[flow\]Carte des écrans@flow.html"/);
  assert.match(byName['flow.html'], /Accueil@index.html > Page B@b.html : Vers B/);
});

test('avertit : composant, attribut et lien inconnus, nœud invalide', async () => {
  const { warnings } = await gen(base([{ file: 'a.html', title: 'A', content: [
    { cardd: {} }, { card: { titel: 'x' } }, { button: { href: 'absent.html' } }, { card: {}, button: {} },
  ] }]));
  assert.equal(warnings.length, 4);
  assert.ok(warnings.some((w) => /composant inconnu/.test(w)));
  assert.ok(warnings.some((w) => /attribut inconnu « titel »/.test(w)));
  assert.ok(warnings.some((w) => /absent\.html/.test(w)));
  assert.ok(warnings.some((w) => /une seule clé/.test(w)));
});

test('refuse un JSON invalide ou incomplet', async () => {
  await assert.rejects(gen('{ pas du json'), /JSON invalide/);
  await assert.rejects(gen({ app: { name: 'x' } }), /screens/);
  await assert.rejects(gen(base([{ file: 'a.html' }])), /title/);
  await assert.rejects(gen(base([{ file: 'a.html', title: 'A' }, { file: 'a.html', title: 'B' }])), /double/);
});

test('"flow": false supprime la carte des écrans', async () => {
  const { byName } = await gen(base([{ file: 'index.html', title: 'A' }], { flow: false }));
  assert.equal(byName['flow.html'], undefined);
});

test('lit le YAML', async () => {
  const yaml = 'app:\n  name: Démo\n  lib: ../lib/\nscreens:\n  - file: index.html\n    title: Accueil\n    content:\n      - heading: { title: Bonjour }\n';
  const { byName, warnings } = await gen(yaml, 'app.yaml');
  assert.deepEqual(warnings, []);
  assert.match(byName['index.html'], /<wf-heading title="Bonjour"><\/wf-heading>/);
});

test('échappe | @ et * en tête dans les libellés du menu et les titres de la carte', async () => {
  const { byName, warnings } = await gen(base([
    { file: 'index.html', title: 'Achats | Ventes', content: [{ button: { href: 'b.html', content: 'Vers B' } }] },
    { file: 'b.html', title: '*Contact @ moi', content: 'Texte' },
  ]));
  assert.deepEqual(warnings, []);
  assert.ok(byName['layout.html'].includes('Achats \\| Ventes@index.html|\\*Contact \\@ moi@b.html'));
  assert.ok(byName['flow.html'].includes('Achats | Ventes@index.html > \\*Contact \\@ moi@b.html'));
});

test('signale une icône inconnue, sauf icônes déclarées dans app.icons ou projet avec scripts', async () => {
  const screens = [{ file: 'index.html', title: 'A', icon: 'licorne', content: [
    { button: { icon: 'edit' } }, { button: { icon: 'fusee' } }, { icon: { name: 'comete' } },
  ] }];
  const { warnings } = await gen(base(screens));
  assert.equal(warnings.length, 3, warnings.join('\n'));
  assert.ok(warnings.every((w) => /icône inconnue/.test(w)));
  assert.match(warnings.join('\n'), /« licorne »[\s\S]*« fusee »[\s\S]*« comete »/);
  assert.deepEqual((await gen(base(screens, { icons: ['licorne', 'fusee', 'comete'] }))).warnings, []);
  assert.deepEqual((await gen(base(screens, { scripts: ['app.js'] }))).warnings, []);
  const declared = await gen(base(screens, { scripts: ['app.js'], icons: ['licorne'] }));
  assert.equal(declared.warnings.length, 2);
});

test('menu latéral : compteurs (badge), accolade échappée, repli (app.collapsible)', async () => {
  const { byName, warnings } = await gen(base([
    { file: 'index.html', title: 'Demandes', icon: 'inbox', badge: '!3', content: 'A' },
    { file: 'b.html', title: 'Messages', badge: 12, content: 'B' },
    { file: 'c.html', title: 'Prix {x}', content: 'C' },
  ], { collapsible: 'studio', menu: [{ label: 'Nouveautés', href: 'b.html', badge: '!' }] }));
  assert.deepEqual(warnings, []);
  const l = byName['layout.html'];
  assert.ok(l.includes('[inbox]Demandes@index.html{!3}|Messages@b.html{12}|Prix \\{x}@c.html|Nouveautés@b.html{!}'), l);
  assert.match(l, /<wf-sidebar slot="sidebar" brand="Test" collapsible remember="studio" active=/);
  assert.match((await gen(base([{ file: 'index.html', title: 'A' }], { collapsible: true }))).byName['layout.html'], /brand="Test" collapsible active=/);
  assert.doesNotMatch((await gen(base([{ file: 'index.html', title: 'A' }]))).byName['layout.html'], /collapsible/);
});
