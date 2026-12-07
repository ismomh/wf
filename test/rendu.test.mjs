// Rendu de composants sans navigateur : lib/wf.js chargé dans un bac à sable node:vm avec un DOM minimal,
// puis appel direct des fonctions render() du registre (balisage produit, accessibilité).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const charger = () => {
  const definis = new Map();
  const rien = () => {};
  const ctx = {
    console, setTimeout, Promise, URL,
    HTMLElement: class {},
    customElements: { get: (n) => definis.get(n), define: (n, c) => definis.set(n, c) },
    document: { readyState: 'complete', addEventListener: rien, baseURI: 'http://localhost/', documentElement: { dataset: {}, classList: { contains: () => false } }, querySelectorAll: () => [] },
    localStorage: { getItem: () => null, setItem: rien },
    matchMedia: () => ({ matches: false, addEventListener: rien }),
    addEventListener: rien,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../lib/wf.js', import.meta.url), 'utf8'), ctx);
  return ctx.WF;
};
const WF = charger();
/** Élément factice : attributs et contenu source, méthodes attr/bool/num/list de WF.Element */
const rendu = (nom, attrs, contenu = '') => WF.registry.get(nom).render(Object.assign(Object.create(WF.Element.prototype), { getAttribute: (n) => attrs[n] ?? null, _wfContent: contenu }));
const noms = (html) => [...html.matchAll(/<input type="checkbox" aria-label="([^"]*)"/g)].map((m) => m[1]);
const cases = (html) => [...html.matchAll(/<input type="checkbox"[^>]*>/g)].map((m) => m[0]);

test('wf-table selectable : chaque case à cocher a un nom accessible', () => {
  const html = rendu('wf-table', { columns: 'Nom|Ville|', selectable: '', link: '1' },
    ' Awa Diop@#awa | Dakar | x\n *<b>Koffi</b> « "M." » \\| K. | Lomé | y\n <wf-button icon="edit"></wf-button> | Abidjan | z');
  assert.ok(cases(html).every((c) => c.includes('aria-label="')), cases(html).join('\n'));
  assert.deepEqual(noms(html), ['Tout sélectionner', 'Sélectionner la ligne Awa Diop',
    'Sélectionner la ligne Koffi « &quot;M.&quot; » | K.', 'Sélectionner la ligne 3']);
  assert.match(html, /aria-label="Sélectionner la ligne Koffi[^"]*" checked>/, 'la rangée sélectionnée reste cochée');
});

test('wf-table selectable sans contenu : rangées fictives numérotées', () => {
  assert.deepEqual(noms(rendu('wf-table', { columns: 'A|B', selectable: '', rows: '2' })), ['Tout sélectionner', 'Sélectionner la ligne 1', 'Sélectionner la ligne 2']);
});

test('wf-table paged : boutons de pagination nommés, page courante signalée', () => {
  const html = rendu('wf-table', { columns: 'A', paged: '' }, ' a');
  assert.match(html, /<button type="button" aria-label="Page précédente">‹<\/button>/);
  assert.match(html, /<button type="button" aria-label="Page suivante">›<\/button>/);
  assert.match(html, /class="is-active" aria-current="page">1</);
});

test('wf-list : élément sélectionné en aria-current, sans aria-selected (interdit sur un élément de liste)', () => {
  const html = rendu('wf-list', {}, ' *Choisi | sous-titre\n Autre');
  assert.match(html, /<li class="wf-list-item is-selected" aria-current="true">/);
  assert.doesNotMatch(html, /aria-selected/);
});
