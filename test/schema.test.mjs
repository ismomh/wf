// Tests du schéma JSON (scripts/schema.mjs et wf-app.schema.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildSchema } from '../scripts/schema.mjs';

test('buildSchema décrit chaque composant sous ses deux noms', () => {
  const s = buildSchema([{ name: 'wf-card', description: 'Carte', attrs: { title: 'Titre' }, slots: { footer: 'Pied' } }], '9.9.9');
  assert.equal(s.title, 'Application wf v9.9.9');
  assert.deepEqual(s.$defs.component.properties.card, { $ref: '#/$defs/wf-card' });
  assert.deepEqual(s.$defs.component.properties['wf-card'], { $ref: '#/$defs/wf-card' });
  const obj = s.$defs['wf-card'].anyOf.find((x) => x.type === 'object');
  assert.ok(obj.properties.title && obj.properties.slots.properties.footer);
  assert.ok(obj.propertyNames.anyOf[0].enum.includes('id'), 'attributs HTML globaux acceptés');
});

test('wf-app.schema.json est à jour avec la version et couvre les composants', async () => {
  const s = JSON.parse(await readFile(new URL('../wf-app.schema.json', import.meta.url), 'utf8'));
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(s.title, `Application wf v${pkg.version}`);
  for (const c of ['wf-card', 'wf-layout', 'wf-sidebar', 'wf-stepper', 'wf-flow', 'wf-marker', 'wf-device', 'wf-chart', 'wf-calendar', 'wf-wizard', 'wf-step']) assert.ok(s.$defs[c], c);
});

test('wf-chart : attributs décrits dans le schéma', async () => {
  const s = JSON.parse(await readFile(new URL('../wf-app.schema.json', import.meta.url), 'utf8'));
  const obj = s.$defs['wf-chart'].anyOf.find((x) => x.type === 'object');
  for (const a of ['kind', 'label', 'series', 'height', 'horizontal', 'stacked', 'values', 'unit', 'empty']) assert.ok(obj.properties[a], a);
});

test('wf-calendar, wf-wizard et wf-step : attributs et slots décrits dans le schéma', async () => {
  const s = JSON.parse(await readFile(new URL('../wf-app.schema.json', import.meta.url), 'utf8'));
  const obj = (c) => s.$defs[c].anyOf.find((x) => x.type === 'object');
  for (const a of ['view', 'date', 'today', 'lanes', 'series', 'label', 'empty']) assert.ok(obj('wf-calendar').properties[a], a);
  // Les ajouts de defar au calendrier (from, to, lane, color) ne doivent pas être des attributs de wf
  for (const a of ['from', 'to', 'lane', 'color']) assert.ok(!obj('wf-calendar').properties[a], a);
  for (const a of ['current', 'label', 'previous', 'next', 'expanded']) assert.ok(obj('wf-wizard').properties[a], a);
  assert.deepEqual(Object.keys(obj('wf-wizard').properties.slots.properties), ['actions']);
  for (const a of ['label', 'description', 'optional']) assert.ok(obj('wf-step').properties[a], a);
});

test('le schéma exporte la liste des icônes connues ($defs.icons)', async () => {
  assert.deepEqual(buildSchema([], '1.0.0', ['x', 'check']).$defs.icons.enum, ['check', 'x']);
  assert.equal(buildSchema([], '1.0.0').$defs.icons, undefined);
  const s = JSON.parse(await readFile(new URL('../wf-app.schema.json', import.meta.url), 'utf8'));
  for (const n of ['search', 'edit', 'lock', 'upload', 'file']) assert.ok(s.$defs.icons.enum.includes(n), n);
  assert.ok(s.properties.app.properties.icons);
});

test('wf-sidebar, wf-segmented, wf-tabs, wf-checkbox : attributs décrits ; badge et collapsible dans l\'application', async () => {
  const s = JSON.parse(await readFile(new URL('../wf-app.schema.json', import.meta.url), 'utf8'));
  const obj = (c) => s.$defs[c].anyOf.find((x) => x.type === 'object');
  for (const a of ['items', 'collapsed', 'collapsible', 'remember']) assert.ok(obj('wf-sidebar').properties[a], a);
  for (const a of ['items', 'value', 'label', 'disabled', 'block']) assert.ok(obj('wf-segmented').properties[a], a);
  for (const a of ['items', 'segmented', 'label']) assert.ok(obj('wf-tabs').properties[a], a);
  assert.ok(obj('wf-checkbox').properties.hint);
  assert.ok(s.properties.app.properties.collapsible);
  assert.ok(s.properties.screens.items.properties.badge);
  assert.ok(s.properties.app.properties.menu.items.properties.badge);
  for (const i of ['grid', 'list-check', 'box', 'monitor', 'shield', 'message', 'git-branch', 'sidebar']) assert.ok(s.$defs.icons.enum.includes(i), i);
});
