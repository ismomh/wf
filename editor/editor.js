// wf edit — logique de l'éditeur. Sans CodeMirror (import map absente), bascule sur une zone de texte.
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TOKEN = document.querySelector('meta[name="wf-token"]')?.content || '';

async function api(path, opts = {}) {
  const r = await fetch(`/__wf/api/${path}`, { ...opts, headers: { 'x-wf-token': TOKEN, ...(opts.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

const state = { files: [], path: null, saved: '', mode: 'html', lastPage: null, registry: [], loading: false, device: '', note: null };
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
const modeOf = (p) => (/\.html$/.test(p) ? 'html' : /\.json$/.test(p) ? 'json' : /\.ya?ml$/.test(p) ? 'yaml' : /\.css$/.test(p) ? 'css' : /\.js$/.test(p) ? 'js' : 'text');
const isApp = (p) => /\.(json|ya?ml)$/.test(p) && !/schema|package/.test(p);

/* ------------------------------------------------------------------------- */
/* Éditeur de code : CodeMirror si disponible, sinon zone de texte            */
/* ------------------------------------------------------------------------- */
let ed;
async function createEditor(parent) {
  try {
    const [{ EditorView, basicSetup }, { Compartment }, { html }, { json }, { css }, { javascript }] = await Promise.all([
      import('codemirror'), import('@codemirror/state'), import('@codemirror/lang-html'),
      import('@codemirror/lang-json'), import('@codemirror/lang-css'), import('@codemirror/lang-javascript'),
    ]);
    const lang = new Compartment();
    const view = new EditorView({
      parent,
      extensions: [basicSetup, EditorView.lineWrapping, lang.of(html()), EditorView.updateListener.of((u) => { if (u.docChanged) changed(); })],
    });
    return {
      kind: 'CodeMirror',
      get: () => view.state.doc.toString(),
      set: (t) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: t }, selection: { anchor: 0 } }),
      insert: (t) => {
        const { from, to } = view.state.selection.main;
        view.dispatch({ changes: { from, to, insert: t }, selection: { anchor: from + t.length } });
        view.focus();
      },
      indentAtCursor: () => {
        const line = view.state.doc.lineAt(view.state.selection.main.from);
        return line.text.match(/^\s*/)[0];
      },
      setMode: (m, tags) => view.dispatch({ effects: lang.reconfigure(
        m === 'html' ? html({ extraTags: tags || {}, autoCloseTags: true }) : m === 'json' ? json() : m === 'css' ? css() : m === 'js' ? javascript() : [],
      ) }),
      focus: () => view.focus(),
    };
  } catch {
    const ta = document.createElement('textarea');
    ta.spellcheck = false;
    parent.append(ta);
    ta.addEventListener('input', changed);
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); }
    });
    return {
      kind: 'zone de texte',
      get: () => ta.value,
      set: (t) => { ta.value = t; },
      insert: (t) => { ta.focus(); document.execCommand('insertText', false, t); },
      indentAtCursor: () => (ta.value.slice(0, ta.selectionStart).split('\n').pop().match(/^\s*/) || [''])[0],
      setMode: () => {},
      focus: () => ta.focus(),
    };
  }
}

/** Balises et attributs connus (registre de l'aperçu) pour la complétion HTML de CodeMirror. */
const extraTags = () => Object.fromEntries(state.registry.map((m) => [m.name, {
  attrs: Object.fromEntries([...Object.keys(m.attrs || {}), 'slot', 'id', 'class'].map((a) => [a, null])),
  globalAttrs: true,
}]));

/* ------------------------------------------------------------------------- */
/* Fichiers                                                                   */
/* ------------------------------------------------------------------------- */
function renderFiles() {
  let dir = null;
  $('#files').innerHTML = state.files.map((f) => {
    const d = dirOf(f.path), name = f.path.slice(d.length);
    const head = d !== dir ? `<li class="ed-dir">${esc(d || './')}</li>` : '';
    dir = d;
    return `${head}<li><button type="button" data-path="${esc(f.path)}" title="${esc(f.path)}" class="${f.path === state.path ? 'is-active' : ''}">`
      + `<span class="ed-name">${esc(name)}</span>${f.generated ? '<span class="ed-tag" title="Généré depuis un JSON">généré</span>' : isApp(f.path) ? '<span class="ed-tag">app</span>' : ''}</button></li>`;
  }).join('');
}

async function refreshFiles() {
  const info = await api('info');
  state.files = info.files;
  state.version = info.version;
  $('#project').textContent = `${info.project} · wf ${info.version}`;
  renderFiles();
  return info;
}

const dirty = () => ed && state.path && ed.get() !== state.saved;
function changed() {
  if (state.loading) return;
  $('#dirty').hidden = !dirty();
  $('#btn-save').disabled = !dirty();
  if (state.mode === 'html' && isPage(ed.get())) schedulePreview();
  if (isApp(state.path || '')) fillScreens();
}

const isPage = (t) => /<!doctype|<html[\s>]/i.test(t.slice(0, 600));

async function openFile(path) {
  if (dirty() && !confirm(`Abandonner les modifications de ${state.path} ?`)) return;
  const { content } = await api(`file?path=${encodeURIComponent(path)}`);
  state.loading = true;
  state.path = path;
  state.saved = content;
  state.mode = modeOf(path);
  ed.setMode(state.mode, extraTags());
  ed.set(content);
  state.loading = false;
  $('#filename').textContent = path;
  $('#dirty').hidden = true;
  $('#btn-save').disabled = true;
  const f = state.files.find((x) => x.path === path);
  const banner = f?.generated
    ? 'Ce fichier est généré depuis un JSON : vos modifications seront écrasées à la prochaine génération. Modifiez plutôt le JSON.'
    : isApp(path) ? 'Application en JSON : Ctrl+S enregistre et régénère les pages ; choisissez l\'écran à prévisualiser au-dessus de l\'aperçu.'
      : state.mode === 'html' && !isPage(content) ? 'Fragment (composites chargés par <wf-import>) : l\'aperçu montre la dernière page ouverte, rafraîchie à l\'enregistrement.' : '';
  $('#banner').hidden = !banner;
  $('#banner').textContent = banner;
  renderFiles();
  history.replaceState(null, '', `#${encodeURIComponent(path)}`);
  $('#screen').hidden = !isApp(path);
  if (state.mode === 'html' && isPage(content)) { state.lastPage = path; preview(); } else if (isApp(path)) { fillScreens(); previewFile(); } else previewFile();
  ed.focus();
}

async function save() {
  if (!state.path || !dirty()) return;
  const content = ed.get();
  try {
    await api(`file?path=${encodeURIComponent(state.path)}`, { method: 'PUT', body: content });
    state.saved = content;
    $('#dirty').hidden = true;
    $('#btn-save').disabled = true;
    if (isApp(state.path)) {
      try {
        const r = await api(`generate?path=${encodeURIComponent(state.path)}`, { method: 'POST' });
        await refreshFiles();
        state.note = r.warnings.length
          ? [`Enregistré et régénéré — ${r.warnings.length} avertissement(s) : ${r.warnings.join(' · ')}`, 'warn']
          : [`Enregistré et régénéré (${r.files.length} fichiers)`, 'ok'];
        state.note.t = Date.now();
        status(...state.note);
      } catch (e) { status(`Enregistré, mais génération impossible : ${e.message}`, 'error'); }
      previewFile();
    } else {
      status(`Enregistré : ${state.path}`, 'ok');
      if (!(state.mode === 'html' && isPage(content))) previewFile();
    }
  } catch (e) { status(`Échec de l'enregistrement : ${e.message}`, 'error'); }
}

/* ------------------------------------------------------------------------- */
/* Aperçu                                                                     */
/* ------------------------------------------------------------------------- */
const frame = $('#preview');
let previewTimer = null;
const schedulePreview = () => { clearTimeout(previewTimer); previewTimer = setTimeout(preview, 250); };
const CAPTURE = '<script>window.__wfErrors=[];addEventListener("error",function(e){__wfErrors.push(e.message)});'
  + '(function(){var c=console.error;console.error=function(){__wfErrors.push([].slice.call(arguments).join(" "));c.apply(console,arguments)}})();</script>';

/** Aperçu en direct de la page en cours d'édition (non enregistrée) : srcdoc + <base> vers son dossier. */
function preview() {
  const text = ed.get();
  const base = `<base href="${location.origin}/${dirOf(state.path)}">${CAPTURE}`;
  const html = /<head[^>]*>/i.test(text) ? text.replace(/<head[^>]*>/i, (m) => m + base) : base + text;
  keepScroll();
  frame.removeAttribute('src');
  frame.srcdoc = html;
  $('#btn-open').href = `/${state.path}`;
}

/** Aperçu d'un fichier enregistré : écran choisi (JSON) ou dernière page ouverte. */
function previewFile() {
  let target = state.lastPage;
  if (isApp(state.path || '')) target = $('#screen').value ? dirOf(state.path) + $('#screen').value : null;
  if (!target) { frame.srcdoc = '<p style="font:14px system-ui;color:#6b7280;padding:16px">Ouvrez une page pour l\'aperçu.</p>'; return; }
  keepScroll();
  frame.removeAttribute('srcdoc');
  frame.src = `/${target}?t=${Date.now()}`;
  $('#btn-open').href = `/${target}`;
}

let scrollY = 0;
function keepScroll() { try { scrollY = frame.contentWindow.scrollY || 0; } catch { scrollY = 0; } }

frame.addEventListener('load', async () => {
  const w = frame.contentWindow;
  try { w.scrollTo(0, scrollY); } catch { /* */ }
  if (!w?.WF) { status('Aperçu sans wf (wf.js non chargé ?).', 'warn'); return; }
  try { await w.WF.ready(); } catch { /* */ }
  const errors = (w.__wfErrors || []).slice();
  const broken = w.document.querySelectorAll('.wf-broken').length;
  const reg = [...w.WF.registry.values()].map(({ name, description, attrs, example, category }) => ({ name, description, attrs, example, category }));
  if (reg.length && reg.length !== state.registry.length) { state.registry = reg; renderPalette(); if (state.mode === 'html') ed.setMode('html', extraTags()); }
  fillThemes(w);
  // Le message de génération reste affiché quelques secondes (l'aperçu se recharge parfois deux fois)
  const note = state.note && Date.now() - state.note.t < 6000 ? state.note : null;
  if (errors.length || broken) status(`${note ? `${note[0]} · ` : ''}${broken ? `${broken} composant(s) en erreur. ` : ''}${errors.join(' · ')}`, 'error');
  else if (note) status(`${note[0]} · aperçu à jour`, note[1]);
  else status(`Aperçu à jour · ${new Date().toLocaleTimeString('fr-FR')} · éditeur : ${ed.kind}`, 'ok');
});

function fillThemes(w) {
  const cur = w.document.documentElement.dataset.wfTheme || 'clean';
  const themes = [...new Set([...w.WF.themes, cur])];
  $('#theme').innerHTML = themes.map((t) => `<option${t === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');
}
$('#theme').addEventListener('change', (e) => { try { frame.contentWindow.WF.setTheme(e.target.value); } catch { /* */ } });

function fillScreens() {
  let spec;
  try { spec = JSON.parse(ed.get()); } catch { return; }
  const screens = [...(spec.screens || []).map((s) => [s.file, s.title]), ...(spec.app?.flow === false ? [] : [['flow.html', 'Carte des écrans']])];
  const cur = $('#screen').value;
  $('#screen').innerHTML = screens.map(([f, t]) => `<option value="${esc(f)}"${f === cur ? ' selected' : ''}>${esc(t || f)}</option>`).join('');
}
$('#screen').addEventListener('change', previewFile);

// Chaque appareil est rendu à sa vraie largeur, puis réduit pour tenir dans le panneau.
function fitDevice() {
  const wrap = frame.parentElement;
  const width = Number(state.device) || 1280;
  const scale = Math.min(1, (wrap.clientWidth - (state.device ? 24 : 0)) / width);
  frame.style.width = `${width}px`;
  frame.style.height = `${(wrap.clientHeight - (state.device ? 24 : 0)) / scale}px`;
  frame.style.transform = scale < 1 ? `scale(${scale})` : '';
  wrap.classList.toggle('is-device', !!state.device);
}
document.querySelectorAll('[data-device]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-device]').forEach((x) => x.classList.toggle('is-active', x === b));
  state.device = b.dataset.device;
  fitDevice();
}));
new ResizeObserver(fitDevice).observe(frame.parentElement);

function status(msg, kind = '') {
  const s = $('#status');
  s.textContent = msg;
  s.title = msg;
  s.className = `ed-status${kind ? ` is-${kind}` : ''}`;
}

/* ------------------------------------------------------------------------- */
/* Palette de composants                                                      */
/* ------------------------------------------------------------------------- */
const GROUPS = [
  ['Mise en page', ['wf-layout', 'wf-sidebar', 'wf-nav', 'wf-breadcrumb', 'wf-heading', 'wf-columns', 'wf-col', 'wf-row', 'wf-card', 'wf-tabs', 'wf-accordion', 'wf-device']],
  ['Formulaires', ['wf-input', 'wf-select', 'wf-checkbox', 'wf-radio', 'wf-switch', 'wf-button', 'wf-dropdown', 'wf-stepper']],
  ['Contenus', ['wf-table', 'wf-list', 'wf-kpi', 'wf-badge', 'wf-avatar', 'wf-progress', 'wf-timeline', 'wf-placeholder', 'wf-empty', 'wf-icon']],
  ['Retours', ['wf-alert', 'wf-toast', 'wf-modal', 'wf-drawer', 'wf-note']],
  ['Maquettage', ['wf-marker', 'wf-specs', 'wf-states', 'wf-flow', 'wf-toolbar']],
];
const HIDDEN = new Set(['wf-define', 'wf-import', 'wf-include', 'wf-tab', 'wf-state']);

function renderPalette() {
  const q = $('#palette-filter').value.trim().toLowerCase();
  const usable = state.registry.filter((m) => m.example && !HIDDEN.has(m.name));
  const match = (m) => !q || m.name.includes(q) || (m.description || '').toLowerCase().includes(q);
  const known = new Set(GROUPS.flatMap(([, l]) => l));
  const groups = [
    ...GROUPS.map(([title, names]) => [title, names.map((n) => usable.find((m) => m.name === n)).filter(Boolean)]),
    ['Autres', usable.filter((m) => m.name.startsWith('wf-') && !known.has(m.name))],
    ['Projet', usable.filter((m) => !m.name.startsWith('wf-'))],
  ].map(([t, l]) => [t, l.filter(match)]).filter(([, l]) => l.length);
  $('#palette').innerHTML = groups.map(([t, l]) => `<h3>${esc(t)}</h3>${l.map((m) => `<button type="button" data-insert="${esc(m.name)}" title="${esc(m.description)}">`
    + `&lt;${esc(m.name)}&gt;<small>${esc(m.description)}</small></button>`).join('')}`).join('') || '<p class="ed-muted">Aucun composant.</p>';
}
$('#palette-filter').addEventListener('input', renderPalette);
$('#palette').addEventListener('click', (e) => {
  const b = e.target.closest('[data-insert]');
  if (!b || !state.path) return;
  const m = state.registry.find((x) => x.name === b.dataset.insert);
  const indent = ed.indentAtCursor();
  const code = state.mode === 'json' ? JSON.stringify(htmlToNodes(m.example).length === 1 ? htmlToNodes(m.example)[0] : htmlToNodes(m.example), null, 2) : m.example;
  ed.insert(code.split('\n').map((l, i) => (i ? indent + l : l)).join('\n') + (state.mode === 'json' ? ',\n' : '\n') + indent);
});

/** Exemple HTML → nœuds du format JSON de wf ({ "card": { attributs, content, slots } }). */
function htmlToNodes(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const conv = (n) => {
    if (n.nodeType === 3) { const t = n.textContent.trim(); return t || null; }
    if (n.nodeType !== 1) return null;
    const tag = n.localName;
    if (!tag.includes('-')) return n.outerHTML;
    const body = {};
    for (const a of n.attributes) if (a.name !== 'slot') body[a.name] = a.value === '' ? true : a.value;
    const content = [], slots = {};
    for (const c of n.childNodes) {
      const v = conv(c);
      if (v == null) continue;
      const slot = c.nodeType === 1 && c.getAttribute('slot');
      if (slot) (slots[slot] ||= []).push(v); else content.push(v);
    }
    if (content.length) body.content = content.length === 1 && typeof content[0] === 'string' ? content[0] : content;
    if (Object.keys(slots).length) body.slots = slots;
    return { [tag.startsWith('wf-') ? tag.slice(3) : tag]: Object.keys(body).length ? body : null };
  };
  return [...tpl.content.childNodes].map(conv).filter((v) => v != null && typeof v !== 'string');
}

/* ------------------------------------------------------------------------- */
/* Nouvel écran                                                               */
/* ------------------------------------------------------------------------- */
const TEMPLATES = {
  vide: (t) => `<wf-heading title="${t}"></wf-heading>\n<wf-placeholder kind="text" lines="3"></wf-placeholder>`,
  liste: (t) => `<wf-heading title="${t}" subtitle="0 éléments">\n  <wf-button primary icon="plus">Ajouter</wf-button>\n</wf-heading>
<wf-row>\n  <wf-input type="search" placeholder="Rechercher…"></wf-input>\n  <wf-select options="Tous|Actifs|Archivés"></wf-select>\n</wf-row>
<wf-table columns="Nom|Statut|Mis à jour|" selectable paged rows="5"></wf-table>`,
  formulaire: (t) => `<wf-heading title="${t}"></wf-heading>\n<wf-stepper steps="Informations|Options|Confirmation" current="1"></wf-stepper>
<wf-card title="Informations">\n  <wf-input label="Nom" required></wf-input>\n  <wf-select label="Catégorie" options="A|B|C"></wf-select>\n  <wf-input label="Commentaire" rows="3"></wf-input>
  <wf-button slot="footer">Annuler</wf-button>\n  <wf-button slot="footer" primary>Enregistrer</wf-button>\n</wf-card>`,
  detail: (t) => `<wf-heading title="${t}" subtitle="Référence 0001">\n  <wf-dropdown label="Actions" items="[edit]Modifier|[copy]Dupliquer|-|![trash]Supprimer" align="right"></wf-dropdown>\n</wf-heading>
<wf-columns cols="3">\n  <wf-col span="2">\n    <wf-card title="Informations"><wf-placeholder kind="text" lines="4"></wf-placeholder></wf-card>\n  </wf-col>
  <wf-col>\n    <wf-card title="Historique">\n      <wf-timeline>\n        Hier | Créé\n        *Aujourd'hui | En cours\n      </wf-timeline>\n    </wf-card>\n  </wf-col>\n</wf-columns>`,
  tableau: (t) => `<wf-heading title="${t}"></wf-heading>\n<wf-columns cols="3" card>
  <wf-kpi icon="users" label="Utilisateurs" value="248" trend="+12 ce mois"></wf-kpi>\n  <wf-kpi icon="file" label="Dossiers" value="37"></wf-kpi>\n  <wf-kpi icon="clock" label="En attente" value="5"></wf-kpi>\n</wf-columns>
<wf-columns cols="3">\n  <wf-col span="2"><wf-placeholder kind="chart" label="Évolution" height="200"></wf-placeholder></wf-col>\n  <wf-col><wf-list avatar rows="4"></wf-list></wf-col>\n</wf-columns>`,
};

function slug(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ecran';
}

$('#btn-new').addEventListener('click', () => {
  const f = $('#form-new');
  f.reset();
  const app = isApp(state.path || '');
  $('#new-hint').textContent = app ? 'L\'écran sera ajouté au JSON ouvert (enregistrez pour générer la page).'
    : `La page reprend l'en-tête, les imports et le layout de ${referencePage() || 'un modèle par défaut'}.`;
  $('#dlg-new').showModal();
});
$('#form-new').title.addEventListener('input', (e) => {
  const file = $('#form-new').file;
  if (!file.dataset.touched) file.value = `${slug(e.target.value)}.html`;
});
$('#form-new').file.addEventListener('input', (e) => { e.target.dataset.touched = '1'; });
$('#dlg-new').addEventListener('close', async () => {
  if ($('#dlg-new').returnValue !== 'ok') return;
  const f = $('#form-new');
  const title = f.title.value.trim(), file = f.file.value.trim(), tpl = f.template.value;
  delete f.file.dataset.touched;
  try { await createScreen(title, file, tpl); } catch (e) { status(`Création impossible : ${e.message}`, 'error'); }
});

function referencePage() {
  if (state.path && state.mode === 'html' && isPage(ed.get())) return state.path;
  return state.lastPage || state.files.find((x) => x.page && !x.generated)?.path || state.files.find((x) => x.page)?.path || null;
}

async function createScreen(title, file, tpl) {
  const content = TEMPLATES[tpl](esc(title));
  if (isApp(state.path || '')) { // ajout au JSON ouvert
    const spec = JSON.parse(ed.get());
    (spec.screens ||= []).push({ file, title, icon: 'file', content: htmlToNodes(content) });
    ed.set(JSON.stringify(spec, null, 2) + '\n');
    changed();
    status(`Écran « ${title} » ajouté au JSON : Ctrl+S pour générer la page.`, 'ok');
    return;
  }
  const refPath = referencePage();
  const target = refPath ? dirOf(refPath) + file : file;
  if (state.files.some((x) => x.path === target) && !confirm(`${target} existe déjà : le remplacer ?`)) return;
  let page;
  if (refPath) {
    const ref = refPath === state.path ? ed.get() : (await api(`file?path=${encodeURIComponent(refPath)}`)).content;
    const head = (ref.match(/^[\s\S]*?<body[^>]*>/i) || [''])[0].replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`)
      .replace(/<!--\s*Généré par wf[\s\S]*?-->\n?/, '');
    const imports = (ref.match(/^\s*<wf-import[^>]*><\/wf-import>\s*$/gm) || []).join('\n');
    const shell = ref.match(/<((?:app|x|[a-z]+)-[\w-]+)\s+active="[^"]*"/);
    const toolbar = (ref.match(/^\s*<wf-toolbar[^>]*><\/wf-toolbar>\s*$/m) || [''])[0];
    const inner = content.split('\n').map((l) => `    ${l}`).join('\n');
    page = `${head}\n${imports ? `${imports}\n\n` : ''}${shell ? `  <${shell[1]} active="${esc(title)}">\n${inner}\n  </${shell[1]}>` : inner.replace(/^ {2}/gm, '')}\n${toolbar ? `\n${toolbar}\n` : ''}</body>\n</html>\n`;
  } else {
    page = `<!doctype html>\n<html lang="fr" data-wf-theme="sketch">\n<head>\n  <meta charset="utf-8">\n  <title>${esc(title)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/ismomh/wf@${state.version}/lib/wf.css">\n  <script src="https://cdn.jsdelivr.net/gh/ismomh/wf@${state.version}/lib/wf.js" defer></script>\n</head>\n<body>\n${content}\n\n<wf-toolbar></wf-toolbar>\n</body>\n</html>\n`;
  }
  await api(`file?path=${encodeURIComponent(target)}`, { method: 'PUT', body: page });
  await refreshFiles();
  await openFile(target);
  status(`Écran créé : ${target}${refPath ? ` (d'après ${refPath})` : ''}`, 'ok');
}

/* ------------------------------------------------------------------------- */
/* Démarrage et raccourcis                                                    */
/* ------------------------------------------------------------------------- */
$('#files').addEventListener('click', (e) => { const b = e.target.closest('[data-path]'); if (b) openFile(b.dataset.path); });
$('#btn-save').addEventListener('click', save);
$('#btn-refresh').addEventListener('click', () => (state.mode === 'html' && isPage(ed.get()) ? preview() : previewFile()));
addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  else if (mod && e.key === 'Enter') { e.preventDefault(); $('#btn-refresh').click(); }
  else if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#palette-filter').focus(); }
});
addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

(async () => {
  ed = await createEditor($('#editor'));
  try {
    const info = await refreshFiles();
    const wanted = decodeURIComponent(location.hash.slice(1));
    const first = state.files.find((f) => f.path === wanted) || state.files.find((f) => f.path === 'index.html')
      || state.files.find((f) => f.page && !f.generated) || state.files.find((f) => isApp(f.path)) || state.files[0];
    if (first) await openFile(first.path);
    else status('Dossier vide : « + Nouvel écran » pour commencer.', 'warn');
    if (!info.codemirror) status('CodeMirror absent : éditeur simple (npm install codemirror pour la coloration et la complétion).', 'warn');
  } catch (e) { status(`Connexion au serveur impossible : ${e.message}`, 'error'); }
})();
