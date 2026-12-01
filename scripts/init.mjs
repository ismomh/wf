#!/usr/bin/env node
// Crée un projet de maquettes prêt à l'emploi : app.json, theme.css, puis génère les pages.
// Usage : wf init [dossier] [--name "Mon app"] [--lib cdn|chemin]   (ou : npm run init -- …)
import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { generateApp } from './generate.mjs';
import { SCHEMA_URL } from './schema.mjs';
import { writeSkill } from './skill.mjs';

let args;
try {
  args = parseArgs({ allowPositionals: true, options: {
    name: { type: 'string', default: 'Mon application' },
    lib: { type: 'string', default: 'cdn' },
    'no-skill': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  } });
} catch (e) { console.error(`✗ ${e.message}`); process.exit(2); }
const { values: o, positionals } = args;
if (o.help) {
  console.log(`wf init — crée un projet de maquettes

Usage : wf init [dossier] [options]        (dossier par défaut : le dossier courant)

  --name <nom>   nom de l'application       (défaut : « Mon application »)
  --lib <lib>    "cdn" (défaut) ou chemin vers le dossier lib/ de wf
  --no-skill     sans le skill Claude Code (.claude/skills/wf/)
  -h, --help     affiche cette aide

Crée app.json (deux écrans d'exemple), theme.css (thème du projet), le skill Claude Code
(.claude/skills/wf/ : comment travailler avec wf, référence des composants), puis génère les pages.`);
  process.exit(0);
}
const dir = resolve(positionals[0] || '.');
const appFile = join(dir, 'app.json');
if (existsSync(appFile)) { console.error(`✗ ${relative(process.cwd(), appFile) || 'app.json'} existe déjà : rien n'a été créé.`); process.exit(2); }

const app = {
  $schema: SCHEMA_URL,
  app: {
    name: o.name, icon: 'home', theme: 'sketch', themes: ['projet', 'sketch projet'], user: 'A. Utilisateur', lib: o.lib,
    styles: ['theme.css'],
    header: [{ button: { ghost: true, icon: 'bell' } }],
    sidebar: [{ button: { ghost: true, icon: 'logout', content: 'Déconnexion' } }],
  },
  screens: [
    {
      file: 'index.html', title: 'Tableau de bord', icon: 'home', group: 'Général',
      content: [
        { heading: { title: 'Tableau de bord', subtitle: 'Vue d\'ensemble', content: [{ button: { primary: true, icon: 'plus', href: 'formulaire.html', content: 'Nouveau' } }] } },
        { columns: { cols: 3, card: true, content: [
          { kpi: { icon: 'users', label: 'Clients', value: '248', trend: '+12 ce mois' } },
          { kpi: { icon: 'file', label: 'Dossiers ouverts', value: '37' } },
          { kpi: { icon: 'clock', label: 'En attente', value: '5' } },
        ] } },
        { marker: { n: 1, content: [{ table: { columns: ['Nom', 'Ville', 'Statut'], paged: true, content: [
          ['Awa Diop', 'Dakar', '<wf-badge variant="success">Actif</wf-badge>'],
          ['Koffi Mensah', 'Lomé', '<wf-badge variant="warning">En attente</wf-badge>'],
        ] } }] } },
        { specs: { content: 'Liste des clients | Tri par nom ; 20 lignes par page ; clic sur une ligne = fiche client.' } },
      ],
    },
    {
      file: 'formulaire.html', title: 'Nouveau dossier', icon: 'plus', group: 'Général',
      crumbs: ['Tableau de bord@index.html', 'Nouveau dossier'],
      content: [
        { heading: { title: 'Nouveau dossier' } },
        { stepper: { steps: ['Informations', 'Pièces', 'Validation'], current: 1 } },
        { card: { title: 'Informations', content: [
          { input: { label: 'Nom', required: true } },
          { select: { label: 'Ville', options: ['Dakar', 'Lomé', 'Abidjan'] } },
        ], slots: { footer: [
          { button: { href: 'index.html', content: 'Annuler' } },
          { button: { primary: true, opens: 'confirmation', content: 'Enregistrer' } },
        ] } } },
        { modal: { id: 'confirmation', closed: true, title: 'Dossier enregistré', content: [
          'Le dossier a bien été créé.',
          { button: { slot: 'actions', href: 'index.html', content: 'Retour au tableau de bord' } },
        ] } },
      ],
    },
  ],
};
const theme = `/* Thème du projet : uniquement des variables --wf-* (liste en tête de wf.css).
   « projet » part de clean ; « sketch projet » garde le trait sketch avec ces couleurs. */
[data-wf-theme~="projet"] {
  --wf-primary: #7c3aed; --wf-primary-fg: #fff;
  --wf-info: #6d28d9; --wf-info-bg: #ede9fe;
}
`;

await mkdir(dir, { recursive: true });
await writeFile(appFile, JSON.stringify(app, null, 2) + '\n');
if (!existsSync(join(dir, 'theme.css'))) await writeFile(join(dir, 'theme.css'), theme);
const { files } = await generateApp(appFile);
for (const f of files) await writeFile(f.path, f.content);
const skill = o['no-skill'] ? [] : await writeSkill(dir);
const rel = relative(process.cwd(), dir) || '.';
console.log(`✓ Projet créé dans ${rel} : app.json, theme.css, ${files.map((f) => relative(dir, f.path)).join(', ')}${skill.length ? '\n✓ Skill Claude Code : .claude/skills/wf/ (SKILL.md, reference.md)' : ''}

Ensuite :
  ${rel === '.' ? '' : `cd ${rel} && `}wf serve                       # aperçu avec rechargement automatique
  wf generate app.json --watch   # régénère à chaque modification du JSON${skill.length ? '\n  claude                         # Claude Code utilise le skill wf pour vos demandes de maquettes' : ''}`);
