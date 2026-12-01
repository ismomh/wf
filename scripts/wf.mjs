#!/usr/bin/env node
// Point d'entrée unique : wf <commande> [options]
// Installation : npm install -g github:ismomh/wf ; sans installation : npx --package github:ismomh/wf wf <commande>
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const COMMANDS = {
  init: ['init.mjs', 'crée un projet de maquettes (app.json, theme.css, pages)'],
  generate: ['generate.mjs', 'génère les pages depuis app.json / app.yaml (--watch pour suivre)'],
  serve: ['serve.mjs', 'sert le dossier courant avec rechargement automatique'],
  edit: ['edit.mjs', 'éditeur dans le navigateur : fichiers, composants, aperçu en direct'],
  export: ['export.mjs', 'exporte des pages en PNG / PDF (Playwright requis)'],
  skill: ['skill.mjs', 'ajoute le skill Claude Code de wf au projet (.claude/skills/wf/)'],
  mcp: ['mcp.mjs', 'serveur MCP (stdio) pour un assistant IA : référence, génération, export'],
};
const [cmd, ...rest] = process.argv.slice(2);
if (cmd === '--version' || cmd === '-v') {
  console.log(JSON.parse(readFileSync(join(HERE, '..', 'package.json'), 'utf8')).version);
  process.exit(0);
}
if (!cmd || cmd === '-h' || cmd === '--help' || cmd === 'help' || !COMMANDS[cmd]) {
  if (cmd && !['-h', '--help', 'help'].includes(cmd)) console.error(`✗ commande inconnue : ${cmd}\n`);
  console.log(`wf — wireframes en HTML

Usage : wf <commande> [options]    (wf <commande> --help pour le détail)

${Object.entries(COMMANDS).map(([k, [, d]]) => `  ${k.padEnd(9)} ${d}`).join('\n')}

  --version  affiche la version`);
  process.exit(cmd && !['-h', '--help', 'help'].includes(cmd) ? 2 : 0);
}
const child = spawn(process.execPath, [join(HERE, COMMANDS[cmd][0]), ...rest], { stdio: 'inherit' });
child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
