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
      const schema = buildSchema(metas, await p.evaluate(() => WF.version));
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
