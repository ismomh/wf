// Vérifie toutes les pages dans les deux thèmes :
// - aucune erreur JavaScript ni console.error / console.warn ;
// - captures pleine page dans .check/ (ignoré par Git) ;
// - régénère wf-reference.md et wf-app.schema.json depuis le registre (via catalog.html), ainsi que les
//   schémas composés des applications d'exemple à vocabulaire d'extension (COMPOSED) ;
// - vérifie que les applications JSON d'exemple sont générées et à jour (npm run generate).
//
// Usage : npm run check
// Navigateur : PW_CHANNEL=chrome npm run check  (pour utiliser Chrome installé),
// ou PW_EXECUTABLE_PATH=/chemin/vers/chromium, sinon `npx playwright install chromium` une fois.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { serve, launchOrExit } from './server.mjs';
import { buildSchema } from './schema.mjs';
import { generateApp } from './generate.mjs';
import { composeSchema } from './extensions.mjs';

const PAGES = ['index.html', 'start.html', 'catalog.html', 'export.html', 'generate.html',
  'examples/reservation/index.html', 'examples/reservation/reservation.html',
  'examples/json/index.html', 'examples/json/reservation.html', 'examples/json/salles.html',
  'examples/json/mobile.html', 'examples/json/flow.html',
  'examples/json/plateforme/reservation-list.html', 'examples/json/plateforme/reservation-detail.html',
  'examples/json/plateforme/reservation-validation.html', 'examples/json/plateforme/salle-detail.html'];
const APPS = ['examples/json/app.json', 'examples/json/plateforme/app.json']; // applications JSON dont les pages générées sont committées
// Schémas composés avec le vocabulaire d'extension (cités dans "$schema"), régénérés avec wf-app.schema.json
const COMPOSED = { 'examples/json/plateforme/app.json': 'examples/json/plateforme/app.schema.json' };
const vocabularies = new Map();
const THEMES = ['sketch', 'clean'];

const server = serve(process.cwd());
await server.ready;
const base = server.base;
const browser = await launchOrExit();
await mkdir('.check', { recursive: true });
let failures = 0;

// Applications JSON : pages générées à jour et sans avertissement
for (const app of APPS) {
  const { files, warnings, extensions } = await generateApp(app);
  vocabularies.set(app, extensions);
  const stale = [];
  for (const f of files) if ((await readFile(f.path, 'utf8').catch(() => '')) !== f.content) stale.push(relative(process.cwd(), f.path));
  const problems = [...warnings, ...(stale.length ? [`pages pas à jour : ${stale.join(', ')} → npm run generate -- ${app}`] : [])];
  console.log(`${problems.length ? '✗' : '✓'} [generate] ${app} → ${files.length} fichier(s)`);
  problems.forEach((x) => console.log(`    ${x}`));
  failures += problems.length;
}

for (const theme of THEMES) {
  for (const page of PAGES) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript((t) => { try { localStorage.setItem('wf-theme', t); } catch { /* */ } }, theme);
    const p = await ctx.newPage();
    const problems = [];
    p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    p.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    await p.goto(base + page);
    await p.evaluate(() => window.WF?.ready());
    await p.waitForTimeout(300);
    const broken = await p.locator('.wf-broken').count();
    if (broken) problems.push(`${broken} composant(s) en erreur (.wf-broken)`);
    if (page === 'catalog.html') {
      // Contrôles de rendu des conventions (échappement, sélection, liens de rangée, états, wf-flow)
      const errors = await p.evaluate(async () => {
        const out = [];
        const ok = (cond, msg) => { if (!cond) out.push(msg); };
        const it = WF.item('Contact \\@ moi@page.html');
        ok(it.label === 'Contact @ moi' && it.href === 'page.html', 'WF.item : \\@ échappé');
        ok(WF.item('\\*Étoile').active === false && WF.item('\\*Étoile').label === '*Étoile', 'WF.item : \\* échappé');
        ok(JSON.stringify(WF.list('A \\| B|C')) === '["A | B","C"]', 'WF.list : \\| échappé');
        const box = document.createElement('div');
        box.innerHTML = `<wf-table columns="A|B" link="1" selectable>\n x@a.html | 1 \\| 2\n *y | z@w\n</wf-table>
          <wf-table columns="A|B" href="f.html">\n u | <wf-select options="P \\| Q|R"></wf-select>\n</wf-table>
          <wf-list>\n *Choisi | sous-titre\n Autre\n</wf-list>
          <wf-input label="L" value="v" readonly></wf-input><wf-input type="file" value="a.pdf"></wf-input>
          <wf-radio options="A|B" disabled></wf-radio>
          <wf-flow>\n A > !B : fin\n \\!C\n</wf-flow>`;
        document.body.appendChild(box);
        await new Promise((r) => setTimeout(r, 50));
        const rows = box.querySelectorAll('wf-table')[0].querySelectorAll('tbody tr');
        ok(rows[0].dataset.href === 'a.html' && rows[0].cells[2].textContent === '1 | 2', 'wf-table : colonne lien et \\|');
        ok(rows[1].classList.contains('is-selected') && rows[1].querySelector('input').checked && !rows[1].dataset.href, 'wf-table : rangée sélectionnée');
        ok(rows[1].cells[2].textContent === 'z@w', 'wf-table : @ hors colonne lien');
        const hrefRow = box.querySelectorAll('wf-table')[1].querySelector('tbody tr');
        ok(hrefRow.dataset.href === 'f.html' && hrefRow.tabIndex === 0, 'wf-table : href (rangée atteignable au clavier)');
        ok(rows[0].getAttribute('tabindex') === null && rows[0].querySelector('a.wf-row-link'), 'wf-table : colonne lien sans tabindex sur la rangée');
        ok([...hrefRow.querySelectorAll('option')].map((o) => o.textContent).join(',') === 'P | Q,R', 'wf-table : \\| dans un composant imbriqué');
        ok(box.querySelector('.wf-list-item').classList.contains('is-selected') && box.querySelector('.wf-list-title').textContent === 'Choisi', 'wf-list : sélection');
        ok(box.querySelector('input[readonly]') && box.querySelector('.is-readonly .wf-input-lock'), 'wf-input : readonly');
        ok(box.querySelector('input[type="file"]') && box.querySelector('.wf-file-name').textContent === 'a.pdf', 'wf-input : file');
        ok(box.querySelector('fieldset[disabled]'), 'wf-radio : disabled');
        const nodes = [...box.querySelectorAll('.wf-flow-node')].map((n) => `${n.textContent}${n.classList.contains('is-final') ? '!' : ''}`);
        ok(nodes.join(',') === 'A,B!,!C', `wf-flow : état final (${nodes})`);
        // wf-chart : hauteurs proportionnelles, couleurs dans l'ordre des séries, légende, échappement, vide
        const charts = document.createElement('div');
        charts.innerHTML = `<wf-chart label="T" values>\n A &lt;b&gt; | 2\n B \\| C | 8\n</wf-chart>
          <wf-chart stacked series="X|Y">\n 2026 | 1 | 3\n 2027 | 2,5 | 1\n</wf-chart>
          <wf-chart kind="pie">\n P | 1\n Q | 0\n R | 3\n</wf-chart>
          <wf-chart empty="Rien"></wf-chart>`;
        document.body.appendChild(charts);
        await new Promise((r) => setTimeout(r, 50));
        const [c1, c2, c3, c4] = charts.querySelectorAll('wf-chart');
        const h = [...c1.querySelectorAll('.wf-chart-mark')].map((m) => m.getBBox().height);
        ok(h.length === 2 && Math.abs(h[1] / h[0] - 4) < 0.05, `wf-chart : hauteurs proportionnelles (${h})`);
        ok([...c1.querySelectorAll('.wf-chart-mark title')].map((t) => t.textContent).join(',') === 'A <b> : 2,B | C : 8', 'wf-chart : infobulles échappées');
        ok(!c1.querySelector('.wf-chart-legend') && c1.querySelector('figure').getAttribute('aria-label').startsWith('T — '), 'wf-chart : pas de légende pour une série, nom accessible');
        ok([...c2.querySelectorAll('.wf-chart-mark')].map((m) => m.classList[1]).join(',') === 'wf-chart-c1,wf-chart-c2,wf-chart-c1,wf-chart-c2', 'wf-chart : couleurs dans l\'ordre des séries');
        ok(c2.querySelectorAll('.wf-chart-key').length === 2, 'wf-chart : légende des séries');
        ok(c3.querySelectorAll('.wf-chart-mark').length === 2 && c3.querySelectorAll('.wf-chart-key').length === 3, 'wf-chart : secteurs (part nulle ignorée)');
        ok(c4.querySelector('.wf-chart-empty')?.textContent === 'Rien', 'wf-chart : état vide');
        charts.remove();
        box.remove();
        return out;
      });
      errors.forEach((x) => problems.push(`contrôle : ${x}`));
    }
    const shot = `.check/${theme}-${page.replace(/[/.]/g, '_')}.png`;
    await p.screenshot({ path: shot, fullPage: true });
    console.log(`${problems.length ? '✗' : '✓'} [${theme}] ${page} → ${shot}`);
    problems.forEach((x) => console.log(`    ${x}`));
    failures += problems.length;
    if (page === 'catalog.html' && theme === THEMES[0]) {
      await writeFile('wf-reference.md', await p.evaluate(() => WF.reference()) + '\n');
      console.log('  wf-reference.md régénéré');
      const metas = await p.evaluate(() => [...WF.registry.values()].filter((m) => m.name.startsWith('wf-'))
        .map(({ name, description, attrs, slots }) => ({ name, description, attrs, slots })));
      const schema = buildSchema(metas, await p.evaluate(() => WF.version), await p.evaluate(() => Object.keys(WF.icons)));
      await writeFile('wf-app.schema.json', JSON.stringify(schema, null, 2) + '\n');
      console.log('  wf-app.schema.json régénéré');
      for (const [app, target] of Object.entries(COMPOSED)) {
        await writeFile(target, JSON.stringify(composeSchema(schema, vocabularies.get(app)), null, 2) + '\n');
        console.log(`  ${target} régénéré (schéma composé)`);
      }
    }
    await ctx.close();
  }
}

await browser.close();
server.close();
process.exit(failures ? 1 : 0);
