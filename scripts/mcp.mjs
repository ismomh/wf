#!/usr/bin/env node
// Serveur MCP (Model Context Protocol) de wf, sans dépendance : JSON-RPC 2.0 sur stdio, un message par ligne.
// Donne à un assistant IA (Claude Code, Claude Desktop…) la référence des composants, la génération
// d'écrans depuis un JSON et l'export PNG / PDF. Les fichiers sont lus et écrits sous le dossier courant.
//
// Claude Code : claude mcp add wf -- wf mcp   (après npm install -g github:ismomh/wf)
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { generateApp } from './generate.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const CWD = process.cwd();
const MARK = 'Généré par wf (npm run generate)';

/** Chemin sous le dossier courant uniquement. */
function inside(p) {
  const abs = resolve(CWD, p || '.');
  if (abs !== CWD && !abs.startsWith(CWD + sep)) throw new Error(`chemin hors du dossier de travail : ${p}`);
  return abs;
}

const schema = () => JSON.parse(readFileSync(join(ROOT, 'wf-app.schema.json'), 'utf8'));

const TOOLS = [
  {
    name: 'wf_reference',
    description: 'Référence complète de wf pour écrire des wireframes : conventions, chaque composant (attributs, slots, exemple) et le format « application en JSON ». À lire avant d\'écrire une maquette.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => readFile(join(ROOT, 'wf-reference.md'), 'utf8'),
  },
  {
    name: 'wf_components',
    description: 'Liste les composants wf avec leur description, ou détaille un composant (attributs et slots).',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Nom du composant (ex. wf-card ou card) pour le détail' } }, additionalProperties: false },
    run: async ({ name } = {}) => {
      const defs = Object.entries(schema().$defs).filter(([k]) => k.startsWith('wf-'));
      if (!name) return defs.map(([k, d]) => `- ${k} : ${d.description}`).join('\n');
      const key = name.startsWith('wf-') ? name : `wf-${name}`;
      const def = schema().$defs[key];
      if (!def) throw new Error(`composant inconnu : ${name}`);
      const props = def.anyOf.find((x) => x.type === 'object')?.properties || {};
      const attrs = Object.entries(props).filter(([k]) => !['content', 'slots'].includes(k)).map(([k, v]) => `- ${k} : ${v.description || ''}`);
      const slots = Object.entries(props.slots?.properties || {}).map(([k, v]) => `- ${k} : ${v.description || ''}`);
      return `${key} — ${def.description}\n\nAttributs :\n${attrs.join('\n') || '—'}${slots.length ? `\n\nSlots :\n${slots.join('\n')}` : ''}`;
    },
  },
  {
    name: 'wf_generate',
    description: 'Écrit une application décrite en JSON (format wf : { app, screens }) dans un dossier et génère ses pages HTML (layout, écrans, carte des écrans). Renvoie les fichiers écrits et les avertissements à corriger.',
    inputSchema: {
      type: 'object', required: ['app'], additionalProperties: false,
      properties: {
        app: { type: 'object', description: 'Contenu de app.json : { "app": {...}, "screens": [...] } (voir wf_reference)' },
        dir: { type: 'string', description: 'Dossier de sortie, relatif au dossier de travail (défaut « . »)' },
        overwrite: { type: 'boolean', description: 'Remplacer un app.json existant (défaut false)' },
      },
    },
    run: async ({ app, dir = '.', overwrite = false }) => {
      const out = inside(dir);
      const file = join(out, 'app.json');
      const json = JSON.stringify(app, null, 2) + '\n';
      if (existsSync(file) && !overwrite && (await readFile(file, 'utf8')) !== json) throw new Error(`${relative(CWD, file)} existe déjà : passer overwrite: true pour le remplacer`);
      await mkdir(out, { recursive: true });
      await writeFile(file, json);
      const { files, warnings } = await generateApp(file);
      for (const f of files) {
        if (existsSync(f.path) && !(await readFile(f.path, 'utf8')).includes(MARK)) throw new Error(`${relative(CWD, f.path)} existe et n'a pas été généré par wf : rien n'a été écrit`);
      }
      for (const f of files) await writeFile(f.path, f.content);
      return [`Fichiers écrits : ${[file, ...files.map((f) => f.path)].map((p) => relative(CWD, p)).join(', ')}`,
        warnings.length ? `Avertissements :\n${warnings.map((w) => `- ${w}`).join('\n')}` : 'Aucun avertissement.'].join('\n\n');
    },
  },
  {
    name: 'wf_export',
    description: 'Exporte des pages wf en PNG et/ou PDF (Playwright et Chromium requis). Renvoie la liste des fichiers produits.',
    inputSchema: {
      type: 'object', required: ['pages'], additionalProperties: false,
      properties: {
        pages: { type: 'array', items: { type: 'string' }, description: 'Pages ou dossiers, relatifs au dossier de travail' },
        format: { type: 'string', description: 'png, pdf ou png,pdf (défaut png)' },
        theme: { type: 'string', description: 'Thème(s) : sketch, clean, … séparés par des virgules' },
        device: { type: 'string', description: 'Appareil(s) : mobile, tablet, desktop' },
        single: { type: 'boolean', description: 'Un seul PDF navigable pour toutes les pages' },
        out: { type: 'string', description: 'Dossier de sortie (défaut export)' },
      },
    },
    run: async ({ pages, format, theme, device, single, out }) => {
      const args = [join(HERE, 'export.mjs'), ...pages.map((p) => relative(CWD, inside(p)) || '.')];
      if (format) args.push('-f', format);
      if (theme) args.push('-t', theme);
      if (device) args.push('-d', device);
      if (single) args.push('--single');
      if (out) args.push('-o', relative(CWD, inside(out)) || '.');
      return new Promise((ok, ko) => {
        const child = spawn(process.execPath, args, { cwd: CWD });
        let log = '';
        child.stdout.on('data', (d) => { log += d; });
        child.stderr.on('data', (d) => { log += d; });
        child.on('exit', (code) => (code === 2 ? ko(new Error(log.trim())) : ok(log.trim())));
      });
    },
  },
];

// --- JSON-RPC sur stdio -----------------------------------------------------------
const send = (msg) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`);

async function handle(msg) {
  const { id, method, params } = msg;
  const reply = (result) => id !== undefined && send({ id, result });
  const error = (code, message) => id !== undefined && send({ id, error: { code, message } });
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params?.protocolVersion || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'wf', version: VERSION },
        instructions: 'wf : wireframes en HTML. Lire wf_reference, écrire une application en JSON (format { app, screens }) puis l\'écrire avec wf_generate ; corriger les avertissements renvoyés ; wf_export pour des PNG / PDF.',
      });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS.map(({ run, ...t }) => t) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return error(-32602, `outil inconnu : ${params?.name}`);
      try {
        const text = await tool.run(params.arguments || {});
        return reply({ content: [{ type: 'text', text: String(text) }] });
      } catch (e) {
        return reply({ content: [{ type: 'text', text: `Erreur : ${e.message}` }], isError: true });
      }
    }
    default:
      if (method?.startsWith('notifications/')) return undefined;
      return error(-32601, `méthode inconnue : ${method}`);
  }
}

const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return send({ id: null, error: { code: -32700, message: 'JSON invalide' } }); }
  handle(msg).catch((e) => send({ id: msg.id ?? null, error: { code: -32603, message: e.message } }));
});
