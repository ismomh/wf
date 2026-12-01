// Tests des commandes (sans navigateur) : wf, init, generate, export (erreurs d'usage), serveur MCP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = (n) => new URL(`../scripts/${n}`, import.meta.url).pathname;
const run = (n, args, opts = {}) => spawnSync(process.execPath, [script(n), ...args], { encoding: 'utf8', ...opts });
const tmp = () => mkdtemp(join(tmpdir(), 'wf-cli-'));

test('wf : aide, version, commande inconnue', () => {
  assert.equal(run('wf.mjs', []).status, 0);
  assert.match(run('wf.mjs', ['--version']).stdout, /^\d+\.\d+\.\d+/);
  assert.equal(run('wf.mjs', ['nope']).status, 2);
});

test('wf init crée un projet qui se génère sans avertissement, et ne réécrit pas app.json', async () => {
  const dir = await tmp();
  const r = run('wf.mjs', ['init', dir, '--name', 'Essai']);
  assert.equal(r.status, 0, r.stderr);
  for (const f of ['app.json', 'theme.css', 'layout.html', 'index.html', 'formulaire.html', 'flow.html']) assert.ok(existsSync(join(dir, f)), f);
  assert.match(await readFile(join(dir, 'index.html'), 'utf8'), /Généré par wf/);
  const g = run('generate.mjs', [join(dir, 'app.json')]);
  assert.equal(g.status, 0, g.stdout + g.stderr);
  assert.equal(run('wf.mjs', ['init', dir]).status, 2);
  // Skill Claude Code : instructions + référence de la version installée
  const skill = await readFile(join(dir, '.claude/skills/wf/SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: wf\ndescription: .+\n---\n/);
  assert.match(skill, /\[reference\.md\]\(reference\.md\)/);
  const version = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;
  assert.match(await readFile(join(dir, '.claude/skills/wf/reference.md'), 'utf8'), new RegExp(`Référence wf v${version.replace(/\./g, '\\.')}`));
});

test('wf skill : ajout, pas de remplacement sans --force ; wf init --no-skill', async () => {
  const dir = await tmp();
  assert.equal(run('wf.mjs', ['skill', dir]).status, 0);
  const file = join(dir, '.claude/skills/wf/SKILL.md');
  await writeFile(file, 'modifié à la main');
  assert.match(run('wf.mjs', ['skill', dir]).stdout, /existe déjà/);
  assert.equal(await readFile(file, 'utf8'), 'modifié à la main');
  assert.equal(run('wf.mjs', ['skill', dir, '--force']).status, 0);
  assert.match(await readFile(file, 'utf8'), /name: wf/);
  const bare = await tmp();
  assert.equal(run('wf.mjs', ['init', bare, '--no-skill']).status, 0);
  assert.ok(existsSync(join(bare, 'app.json')) && !existsSync(join(bare, '.claude')));
});

test("generate ne remplace jamais une page écrite à la main (sauf --force)", async () => {
  const dir = await tmp();
  await writeFile(join(dir, 'app.json'), JSON.stringify({ app: { name: 'T' }, screens: [{ file: 'index.html', title: 'A' }] }));
  await writeFile(join(dir, 'index.html'), '<p>à la main</p>');
  assert.equal(run('generate.mjs', [join(dir, 'app.json')]).status, 2);
  assert.equal(await readFile(join(dir, 'index.html'), 'utf8'), '<p>à la main</p>');
  assert.equal(run('generate.mjs', [join(dir, 'app.json'), '--force']).status, 0);
});

test("export : erreurs d'usage (code 2) sans lancer de navigateur", () => {
  assert.equal(run('export.mjs', []).status, 2);
  assert.equal(run('export.mjs', ['x.html', '-f', 'gif']).status, 2);
  assert.equal(run('export.mjs', ['x.html', '-d', 'montre']).status, 2);
  assert.equal(run('export.mjs', ['introuvable.html']).status, 2);
});

test('serveur MCP : initialisation, outils, génération', async () => {
  const dir = await tmp();
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'wf_components', arguments: { name: 'card' } } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'wf_generate', arguments: { dir: 'demo', app: { app: { name: 'D' }, screens: [{ file: 'index.html', title: 'A' }] } } } },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'wf_generate', arguments: { dir: '..', app: {} } } },
  ];
  const r = run('mcp.mjs', [], { cwd: dir, input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n' });
  const out = Object.fromEntries(r.stdout.trim().split('\n').map((l) => JSON.parse(l)).map((m) => [m.id, m]));
  assert.equal(out[1].result.serverInfo.name, 'wf');
  assert.deepEqual(out[2].result.tools.map((t) => t.name), ['wf_reference', 'wf_components', 'wf_generate', 'wf_export']);
  assert.match(out[3].result.content[0].text, /wf-card/);
  assert.ok(!out[4].result.isError, out[4].result.content[0].text);
  assert.ok(existsSync(join(dir, 'demo', 'index.html')));
  assert.ok(out[5].result.isError, 'chemin hors du dossier refusé');
});
