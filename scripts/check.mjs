// Vérifie toutes les pages dans les deux thèmes :
// - aucune erreur JavaScript ni console.error / console.warn ;
// - captures pleine page dans .check/ (ignoré par Git) ;
// - régénère wf-reference.md depuis le registre (via catalog.html).
//
// Usage : npm run check
// Navigateur : PW_CHANNEL=chrome npm run check  (pour utiliser Chrome installé),
// sinon `npx playwright install chromium` une fois.
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const PAGES = ['index.html', 'catalog.html', 'examples/reservation/index.html', 'examples/reservation/reservation.html'];
const THEMES = ['sketch', 'clean'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.md': 'text/markdown', '.svg': 'image/svg+xml', '.png': 'image/png' };

const server = createServer(async (req, res) => {
  if (req.url === '/favicon.ico') return res.writeHead(204).end();
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  try {
    const body = await readFile(join(ROOT, path || 'index.html'));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end('not found'); }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
await mkdir('.check', { recursive: true });
let failures = 0;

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
    }
    await ctx.close();
  }
}

await browser.close();
server.close();
process.exit(failures ? 1 : 0);
