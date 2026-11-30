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
  for (const c of ['wf-card', 'wf-layout', 'wf-sidebar', 'wf-stepper', 'wf-flow', 'wf-marker', 'wf-device']) assert.ok(s.$defs[c], c);
});
