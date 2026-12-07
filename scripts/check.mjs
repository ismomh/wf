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
  'examples/json/plateforme/reservation-validation.html', 'examples/json/plateforme/planning-salles.html',
  'examples/json/plateforme/salle-detail.html'];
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
        // Cases à cocher de selectable nommées : tête, première cellule (lien, HTML, guillemets), repli sur le numéro, rangées fictives
        const t0 = box.querySelectorAll('wf-table')[0];
        const names = (t) => [...t.querySelectorAll('input[type="checkbox"]')].map((x) => x.getAttribute('aria-label')).join(',');
        ok(names(t0) === 'Tout sélectionner,Sélectionner la ligne x,Sélectionner la ligne y', `wf-table : cases à cocher nommées (${names(t0)})`);
        const sel = document.createElement('div');
        sel.innerHTML = `<wf-table columns="A|B" selectable paged>\n <b>Awa</b> « "Dakar" » | 1\n <wf-button icon="edit"></wf-button> | 2\n</wf-table><wf-table columns="A" selectable rows="2"></wf-table>`;
        document.body.appendChild(sel);
        await new Promise((r) => setTimeout(r, 50));
        const [ts1, ts2] = sel.querySelectorAll('wf-table');
        ok(names(ts1) === 'Tout sélectionner,Sélectionner la ligne Awa « "Dakar" »,Sélectionner la ligne 2', `wf-table : nom tiré du texte de la première cellule (${names(ts1)})`);
        ok(names(ts2) === 'Tout sélectionner,Sélectionner la ligne 1,Sélectionner la ligne 2', `wf-table : rangées fictives nommées (${names(ts2)})`);
        const pager = [...ts1.querySelectorAll('.wf-pager button')];
        ok(pager[0].getAttribute('aria-label') === 'Page précédente' && pager.at(-1).getAttribute('aria-label') === 'Page suivante' && pager[1].getAttribute('aria-current') === 'page', 'wf-table : pagination nommée');
        sel.remove();
        ok(box.querySelector('.wf-list-item').classList.contains('is-selected') && box.querySelector('.wf-list-title').textContent === 'Choisi', 'wf-list : sélection');
        ok(box.querySelector('.wf-list-item').getAttribute('aria-current') === 'true' && !box.querySelector('.wf-list [aria-selected]'), 'wf-list : élément sélectionné en aria-current (aria-selected interdit sur un élément de liste)');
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
        // wf-calendar : période, jours d'un élément, ordre, empilement, lignes, couleurs, échappement, vérification
        const cals = document.createElement('div');
        cals.innerHTML = `<wf-calendar date="2027-01-04" today="2027-01-04" series="X|Y">\n 2026-12-28 | 2027-01-05 | Long | Y\n 2027-01-04T09:00 | 2027-01-05T00:00 | R &lt;b&gt;@#r | X\n 2027-01-04 | | Court | Z\n</wf-calendar>
          <wf-calendar view="week" date="2027-01-06" lanes="B|A" series="X">\n 2027-01-05 | 2027-01-07 | P | A\n 2027-01-06 | 2027-01-08 | Q | A\n 2027-01-06T10:00 | 2027-01-06T11:00 | T | B\n 2027-01-07 | | S | | X\n</wf-calendar>
          <wf-calendar view="list" date="2027-01-04">\n 2027-01-06T09:00 | 2027-01-06T12:00 | Comité\n</wf-calendar>
          <wf-calendar date="2027-01-04" empty="Rien"></wf-calendar>
          <wf-calendar date="2027-01-04">\n 2027-02-30 | | Faux\n 2027-03-01 | | Ailleurs\n</wf-calendar>`;
        document.body.appendChild(cals);
        await new Promise((r) => setTimeout(r, 50));
        const [k1, k2, k3, k4, k5] = cals.querySelectorAll('wf-calendar');
        const cell = (k, d) => [...k.querySelectorAll('td')].find((td) => td.querySelector('.wf-cal-day')?.textContent === String(d));
        ok(k1.querySelector('.wf-cal-period').textContent === 'janvier 2027' && k1.querySelectorAll('td.is-outside').length === 4 + 0, `wf-calendar : mois civil (${k1.querySelectorAll('td.is-outside').length})`);
        ok([...cell(k1, 4).querySelectorAll('.wf-cal-item [aria-hidden]')].map((x) => x.textContent).join(',') === '‹ Long ›,Court,09:00 R <b>', 'wf-calendar : ordre et marques de continuation');
        ok(!cell(k1, 5).textContent.includes('R <b>') && cell(k1, 5).textContent.includes('‹ Long'), 'wf-calendar : fin de date-heure exclue, fin de date incluse');
        ok(cell(k1, 4).getAttribute('aria-current') === 'date' && cell(k1, 4).querySelector('a.wf-cal-item')?.getAttribute('href') === '#r', 'wf-calendar : aujourd\'hui et lien');
        ok([...cell(k1, 4).querySelectorAll('.wf-cal-item')].map((x) => x.classList[1]).join(',') === 'wf-cal-c2,wf-cal-c0,wf-cal-c1', 'wf-calendar : couleur = rang de la série, neutre sinon');
        ok(cell(k1, 4).querySelector('.wf-sr').textContent === 'Long, du lundi 28 décembre 2026 au mardi 5 janvier 2027, Y', 'wf-calendar : nom accessible');
        ok([...k1.querySelectorAll('.wf-cal-key')].map((x) => x.textContent).join(',') === 'X,Y', 'wf-calendar : légende des séries présentes');
        ok(k2.querySelector('.wf-cal-period').textContent === 'semaine du 4 au 10 janvier 2027', 'wf-calendar : semaine du lundi au dimanche');
        ok([...k2.querySelectorAll('th[scope="row"]')].map((x) => `${x.textContent}:${x.rowSpan}`).join(',') === 'B:1,A:2,Non renseigné:1', 'wf-calendar : lignes, sous-rangées, « Non renseigné » en dernier');
        ok([...k2.querySelectorAll('td.wf-cal-span')].map((x) => `${x.querySelector('[aria-hidden]').textContent}:${x.colSpan}`).join(',') === 'P:3,Q:3,S:1', 'wf-calendar : barres coupées et empilées');
        ok(k3.querySelector('.wf-cal-list-day').textContent === 'mercredi 6 janvier' && k3.querySelector('.wf-cal-when').textContent === '09:00 – 12:00', 'wf-calendar : liste');
        ok(k4.querySelector('.wf-cal-empty')?.textContent === 'Rien' && !k4.querySelector('.wf-cal-item'), 'wf-calendar : état vide');
        ok(/début illisible/.test(k5.querySelector('.wf-broken')?.textContent) && /hors de la période/.test(k5.querySelector('.wf-broken')?.textContent), 'wf-calendar : date illisible et élément hors période signalés');
        cals.remove();
        // wf-wizard : une étape visible, navigation, boutons de fin à la dernière étape
        const wiz = document.createElement('div');
        wiz.innerHTML = '<wf-wizard current="2" label="A"><wf-step label="Un">1</wf-step><wf-step label="Deux" optional>2</wf-step><wf-step label="Trois">3</wf-step><wf-button slot="actions" primary>Fin</wf-button></wf-wizard>';
        document.body.appendChild(wiz);
        await new Promise((r) => setTimeout(r, 50));
        const wz = wiz.querySelector('wf-wizard');
        const shown = () => [...wz.querySelectorAll('wf-step')].filter((x) => !x.classList.contains('wf-is-hidden')).map((x) => x.getAttribute('label')).join(',');
        const hidden = (sel) => wz.querySelector(sel).classList.contains('wf-is-hidden');
        ok(shown() === 'Deux' && wz.querySelector('[aria-current="step"]')?.textContent.startsWith('2Deux') && wz.querySelector('li.is-done'), `wf-wizard : étape courante (${shown()})`);
        ok(hidden('.wf-wizard-actions') && !hidden('.wf-wizard-next') && !hidden('.wf-wizard-prev'), 'wf-wizard : Suivant avant la dernière étape');
        wz.querySelector('.wf-wizard-next').click();
        ok(shown() === 'Trois' && !hidden('.wf-wizard-actions') && hidden('.wf-wizard-next'), 'wf-wizard : actions à la dernière étape');
        wz.querySelectorAll('.wf-wizard-go')[0].click();
        ok(shown() === 'Un' && hidden('.wf-wizard-prev'), 'wf-wizard : navigation par l\'indicateur');
        ok(wz.querySelector('.wf-wizard-steps small')?.textContent === '(si nécessaire)', 'wf-wizard : étape conditionnelle');
        wiz.remove();
        // wf-sidebar : compteurs, accolade échappée, repli mémorisé, nom au survol, raccourci, événement
        const tick = () => new Promise((r) => setTimeout(r, 30));
        const bar = '<wf-sidebar collapsible remember="controle" items="# G|*[home]Accueil@#a|[inbox]Demandes@#d{!3}|[mail]Messages{12}|[user]Prix \\{x}|[flow]Nouveau{!}"></wf-sidebar>';
        localStorage.removeItem('wf-sidebar:controle');
        const sb = document.createElement('div');
        sb.innerHTML = bar;
        document.body.appendChild(sb);
        await tick();
        let s1 = sb.querySelector('wf-sidebar');
        let links = [...s1.querySelectorAll('.wf-sidebar-link')];
        ok(links[0].getAttribute('aria-current') === 'page' && !links[1].getAttribute('aria-current'), 'wf-sidebar : aria-current sur l\'entrée active');
        ok(links[1].getAttribute('href') === '#d' && links[1].getAttribute('aria-label') === 'Demandes (3)' && links[1].querySelector('.wf-sidebar-badge.is-alert')?.textContent === '3', 'wf-sidebar : pastille {!3}');
        ok(links[2].querySelector('.wf-sidebar-badge:not(.is-alert)')?.textContent === '12', 'wf-sidebar : compteur {12}');
        ok(links[3].querySelector('.wf-sidebar-label').textContent === 'Prix {x}' && !links[3].querySelector('.wf-sidebar-badge'), 'wf-sidebar : \\{ dans un libellé');
        ok(links[4].querySelector('.wf-sidebar-badge.is-dot.is-alert'), 'wf-sidebar : point {!}');
        let toggle = s1.querySelector('.wf-sidebar-toggle');
        ok(toggle?.getAttribute('aria-expanded') === 'true' && !s1.querySelector('.wf-sidebar.is-collapsed'), 'wf-sidebar : bouton de repli, déplié au départ');
        let ev = null;
        s1.addEventListener('wf-toggle', (e) => { ev = e.detail; });
        toggle.focus();
        toggle.click();
        links = [...s1.querySelectorAll('.wf-sidebar-link')];
        toggle = s1.querySelector('.wf-sidebar-toggle');
        ok(ev?.collapsed === true && s1.querySelector('.wf-sidebar.is-collapsed') && localStorage.getItem('wf-sidebar:controle') === '1', 'wf-sidebar : repli, événement wf-toggle, état mémorisé');
        ok(links[2].title === 'Messages (12)' && links[2].getAttribute('aria-label') === 'Messages (12)' && links[0].getAttribute('aria-label') === 'Accueil', 'wf-sidebar : nom au survol et aria-label en replié');
        ok(toggle.getAttribute('aria-expanded') === 'false' && toggle.getAttribute('aria-label') === 'Déplier le panneau' && document.activeElement === toggle, 'wf-sidebar : bouton « Déplier », focus conservé');
        sb.innerHTML = bar;
        await tick();
        s1 = sb.querySelector('wf-sidebar');
        ok(s1.querySelector('.wf-sidebar.is-collapsed'), 'wf-sidebar : état mémorisé repris au rendu');
        const key = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: '\\', code: 'Backslash', ctrlKey: true, bubbles: true, cancelable: true }));
        key();
        ok(!s1.querySelector('.wf-sidebar.is-collapsed') && localStorage.getItem('wf-sidebar:controle') === '0', 'wf-sidebar : raccourci Ctrl+\\ (déplie)');
        key();
        ok(s1.querySelector('.wf-sidebar.is-collapsed'), 'wf-sidebar : raccourci Ctrl+\\ (replie)');
        localStorage.removeItem('wf-sidebar:controle');
        sb.remove();
        // wf-segmented, wf-tabs : choix exclusif, aucune option choisie, clavier, wf-change ; wf-checkbox hint
        const sg = document.createElement('div');
        sg.innerHTML = `<wf-segmented label="Décision" items="[check]Garder|Écarter"></wf-segmented><wf-segmented items="A|B|C" value="B"></wf-segmented>
          <wf-tabs segmented label="Vue"><wf-tab label="Un" active>1</wf-tab><wf-tab label="Deux">2</wf-tab></wf-tabs>
          <wf-checkbox label="Titre" hint="Détail" checked></wf-checkbox>`;
        document.body.appendChild(sg);
        await tick();
        const [g1, g2] = sg.querySelectorAll('wf-segmented');
        const checked = (g) => [...g.querySelectorAll('[role="radio"]')].map((b) => b.getAttribute('aria-checked')).join(',');
        ok(g1.querySelector('[role="radiogroup"]').getAttribute('aria-label') === 'Décision' && checked(g1) === 'false,false' && g1.querySelector('[role="radio"]').tabIndex === 0, 'wf-segmented : aucune option choisie au départ');
        let ch = null;
        sg.addEventListener('wf-change', (e) => { ch = e.detail; });
        g1.querySelectorAll('[role="radio"]')[1].click();
        ok(checked(g1) === 'false,true' && ch?.index === 1 && ch?.value === 'Écarter', 'wf-segmented : clic, wf-change');
        ok(checked(g2) === 'false,true,false', 'wf-segmented : value');
        g2.querySelectorAll('[role="radio"]')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        ok(checked(g2) === 'false,false,true' && document.activeElement === g2.querySelectorAll('[role="radio"]')[2] && ch?.value === 'C', 'wf-segmented : flèches du clavier');
        const tb = sg.querySelector('wf-tabs');
        const tabs = [...tb.querySelectorAll('[role="tab"]')];
        ok(tb.querySelector('.wf-tabs-head.is-segmented[aria-label="Vue"]') && tabs[0].getAttribute('aria-selected') === 'true' && document.getElementById(tabs[0].getAttribute('aria-controls'))?.getAttribute('role') === 'tabpanel', 'wf-tabs : rôles et aria-selected');
        tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        ok(tabs[1].getAttribute('aria-selected') === 'true' && tabs[0].tabIndex === -1 && ch?.value === 'Deux' && tb.querySelectorAll('wf-tab')[0].classList.contains('wf-is-hidden'), 'wf-tabs : flèches du clavier, wf-change');
        ok(sg.querySelector('.wf-check.has-hint .wf-msg')?.textContent === 'Détail', 'wf-checkbox : hint');
        sg.remove();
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
