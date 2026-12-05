#!/usr/bin/env node
// Skill Claude Code pour un projet wf : .claude/skills/wf/SKILL.md + reference.md (référence de la version installée).
// Usage : wf skill [dossier] [--force]   — appelé aussi par wf init.
import { parseArgs } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const MARK = 'Écrit par wf skill';

/** Contenu de SKILL.md (instructions courtes ; le détail est dans reference.md, chargé à la demande). */
export function skillText(version = VERSION) {
  return `---
name: wf
description: Maquettes (wireframes) HTML de ce projet avec la bibliothèque wf — créer ou modifier un écran, app.json / app.yaml, composants wf-*, layout, thème, annotations, prototype cliquable, export PNG / PDF. À utiliser dès qu'il est question d'écran, de maquette, de wireframe, de parcours ou de prototype dans ce projet.
---

<!-- ${MARK} ${version} : \`wf skill --force\` le met à jour après une mise à jour de wf. -->

# Maquettes wf ${version}

Ce projet décrit ses maquettes avec [wf](https://github.com/ismomh/wf) : des Web Components HTML (\`<wf-card>\`, \`<wf-table>\`…), sans build.
**Référence complète** (conventions, chaque composant avec ses attributs, slots et un exemple, format JSON) : [reference.md](reference.md).
Lire la partie utile avant d'écrire : ne jamais inventer un composant ou un attribut ; en cas de doute, chercher dans reference.md.

## Où écrire

- **Projet en JSON** (\`app.json\` ou \`app.yaml\` présent) : modifier ce fichier, puis \`wf generate app.json\`.
  Les pages qui commencent par \`<!-- Généré par wf\` sont écrasées à chaque génération : ne jamais les modifier à la main.
  Si le JSON déclare un vocabulaire d'extension (\`extensions\` : attributs et composants d'une plateforme), n'employer que les attributs et composants qu'il déclare ; ne pas retirer les attributs d'extension (\`bind\`, \`roles\`…), même sans effet visible.
- **Pages HTML écrites à la main** : partir d'une page existante du même dossier (en-tête, \`wf.css\` / \`wf.js\`, \`<wf-import>\`, composite de layout).
- **Layout commun** : écrit une seule fois (\`layout.html\` généré, ou un composite \`<wf-define>\` importé), puis réutilisé par chaque écran.
- **Thème** : uniquement des variables \`--wf-*\` dans la CSS du projet (\`theme.css\`), jamais de styles sur les classes internes.
- **Composants du projet** : préfixe \`app-\` ; composite déclaratif \`<wf-define name="app-x" params="…"><template>…</template></wf-define>\` dans un fragment chargé par \`<wf-import src="…">\`, ou \`WF.define('app-x', …)\` dans un script.

## Boucle de travail (rapide)

1. Lire reference.md (au moins les conventions et les composants utilisés).
2. Écrire ou modifier le JSON / le HTML.
3. Projet JSON : \`wf generate app.json\` (quelques millisecondes, sans navigateur) et corriger chaque avertissement.
4. L'utilisateur regarde le résultat en direct : \`wf serve\` (rechargement automatique à chaque enregistrement) ou \`wf edit\`
   (éditeur visuel). Proposer de le lancer s'il ne tourne pas ; ne pas le relancer à chaque modification.

**Capture PNG : pas à chaque modification** (lancer un navigateur prend plusieurs secondes). Seulement si l'utilisateur le demande,
ou une fois à la fin pour une mise en page délicate (grille, layout, mobile) qu'on ne peut pas vérifier autrement :
\`wf export <page.html> -f png\` (une seule page, pas tout le dossier), puis ouvrir l'image dans \`export/\`.
Mobile : \`--device mobile\` ; variantes d'un \`<wf-states>\` : \`--all-states\`.

Si la commande \`wf\` n'est pas installée : \`npx --package github:ismomh/wf wf <commande>\`, ou \`npm install -g github:ismomh/wf\`.

## Règles de maquette

- Listes dans un attribut séparées par \`|\` ; \`*\` = élément actif ; \`Libellé@page.html\` = entrée cliquable ; booléen = présence de l'attribut. Pour écrire ces caractères en texte : \`\\|\`, \`\\@\`, \`\\*\`.
- Grilles : \`<wf-columns cols="3">\` avec \`<wf-col span="2">\` ; \`<wf-row>\` pour aligner des éléments (dans une rangée, \`wf-col span\` donne une largeur proportionnelle).
- Navigation : \`href\` sur \`wf-button\`, entrées \`Libellé@page.html\` des menus ; prototype : \`opens="id"\` / \`closes\` vers \`<wf-modal id closed>\` ou \`<wf-drawer>\`.
- Annotations des décisions : \`<wf-note>\` (post-it), \`<wf-marker n="1">\` autour d'un élément détaillé dans \`<wf-specs>\` ; états (vide, erreur, chargement) : \`<wf-states>\`.
- Contenu réaliste et en français (noms, dates, montants plausibles), pas de « Lorem ipsum ».
- Un composant interactif doit rester lisible figé : l'export montre l'état initial.
`;
}

/** Écrit le skill dans dir ; renvoie la liste des fichiers écrits (vide si déjà présent et force = false). */
export async function writeSkill(dir, { force = false } = {}) {
  const base = join(dir, '.claude', 'skills', 'wf');
  const skill = join(base, 'SKILL.md');
  if (existsSync(skill) && !force) return [];
  await mkdir(base, { recursive: true });
  await writeFile(skill, skillText());
  const ref = join(base, 'reference.md');
  await writeFile(ref, `<!-- ${MARK} ${VERSION} : copie de wf-reference.md, pour Claude Code. -->\n\n${await readFile(join(ROOT, 'wf-reference.md'), 'utf8')}`);
  return [skill, ref];
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  let args;
  try {
    args = parseArgs({ allowPositionals: true, options: {
      force: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    } });
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(2); }
  const { values: o, positionals } = args;
  if (o.help) {
    console.log(`wf skill — ajoute à un projet le skill Claude Code de wf

Usage : wf skill [dossier] [--force]      (dossier par défaut : le dossier courant)

  --force      remplace un skill existant (après une mise à jour de wf)
  -h, --help   affiche cette aide

Écrit .claude/skills/wf/SKILL.md (comment travailler avec wf dans ce projet) et
.claude/skills/wf/reference.md (référence des composants de la version ${VERSION}).
Claude Code le charge quand on lui parle de maquettes dans ce projet.`);
    process.exit(0);
  }
  const dir = resolve(positionals[0] || '.');
  const written = await writeSkill(dir, { force: o.force });
  const rel = (f) => relative(process.cwd(), f) || '.';
  if (!written.length) { console.log(`! ${rel(join(dir, '.claude/skills/wf/SKILL.md'))} existe déjà : rien n'a été écrit (--force pour le remplacer).`); process.exit(0); }
  console.log(`✓ Skill Claude Code (wf ${VERSION}) : ${written.map(rel).join(', ')}`);
}
