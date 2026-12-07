// wf edit — logique de l'éditeur. Sans CodeMirror (import map absente), bascule sur une zone de texte.
import { parse, annotate, nodeAt, nodeByStart, walk, attr, rewriteOpenTag, indentAt, reindent } from './html-tree.js';
import { htmlDiagnostics, jsonCompletionSource, fileCompletionSource, relPath, restoreNode } from './assist.js';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TOKEN = document.querySelector('meta[name="wf-token"]')?.content || '';

async function api(path, opts = {}) {
  const r = await fetch(`/__wf/api/${path}`, { ...opts, headers: { 'x-wf-token': TOKEN, ...(opts.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || data.log || `HTTP ${r.status}`);
  return data;
}

const state = {
  project: '', version: '', files: [], tabs: [], tab: null, lastPage: null, registry: [], device: '',
  selectMode: true, selected: null, tree: null, treeText: null, previewText: null, broken: [], dragName: null,
  savedAt: new Map(), note: null, jsonPreview: null, diagnostics: [], appWarnings: [],
  multi: [], guides: false,
};
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
const modeOf = (p) => (/\.html$/.test(p) ? 'html' : /\.json$/.test(p) ? 'json' : /\.ya?ml$/.test(p) ? 'yaml' : /\.css$/.test(p) ? 'css' : /\.js$/.test(p) ? 'js' : 'text');
const isApp = (p) => /\.(json|ya?ml)$/.test(p || '') && !/schema|package|extensions/.test(p);
const isPage = (t) => /<!doctype|<html[\s>]/i.test(t.slice(0, 600));
const draftKey = (p) => `wf-draft:${state.project}:${p}`;
const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* stockage indisponible */ } },
};


/* Document de l'édition visuelle : la page HTML ouverte ou, pour une application JSON, le HTML virtuel de l'écran
   affiché (produit par le générateur, annoté data-wf-src). Chaque modification de ce HTML est reconvertie en JSON. */
const isVdoc = () => !!state.vdoc && state.tab?.mode === 'json' && isApp(state.tab.path);
const visualMode = () => state.tab?.mode === 'html' || isVdoc();
const doc = {
  get: () => (isVdoc() ? state.vdoc.text : ed.get()),
  replace(from, to, text, sel) {
    if (!isVdoc()) return ed.replace(from, to, text, sel);
    const v = state.vdoc;
    v.text = v.text.slice(0, from) + text + v.text.slice(to);
    if (!v.queued) { v.queued = true; queueMicrotask(() => { v.queued = false; flushVdoc(v); }); }
  },
  insert(text) { if (!isVdoc()) return ed.insert(text); doc.replace(state.vdoc.text.length, state.vdoc.text.length, text); },
  select(from, to) { if (!isVdoc()) ed.select(from, to); },
};
/* ========================================================================= */
/* Éditeur de code                                                            */
/* ========================================================================= */
let ed;
const diagCtx = () => ({ registry: state.registry, files: new Set(state.files.map((f) => f.path)), dir: dirOf(state.tab.path), broken: state.broken });

async function createEditor(parent) {
  try {
    const [{ EditorView, basicSetup }, { EditorState, Compartment }, { html, htmlLanguage }, { json, jsonLanguage, jsonParseLinter }, { css }, { javascript }, yamlMod, lint, language] = await Promise.all([
      import('codemirror'), import('@codemirror/state'), import('@codemirror/lang-html'), import('@codemirror/lang-json'),
      import('@codemirror/lang-css'), import('@codemirror/lang-javascript'), import('@codemirror/lang-yaml').catch(() => null),
      import('@codemirror/lint'), import('@codemirror/language'),
    ]);
    const lang = new Compartment();
    const files = fileCompletionSource(() => state.files, () => dirOf(state.tab?.path || ''));
    const langFor = (mode) => (mode === 'html' ? [html({ extraTags: extraTags(), autoCloseTags: true }), htmlLanguage.data.of({ autocomplete: files })]
      : mode === 'json' ? [json(), jsonLanguage.data.of({ autocomplete: jsonCompletionSource(() => state.registry, language.syntaxTree, () => state.jsonPreview?.extensions) }), jsonLanguage.data.of({ autocomplete: files })]
        : mode === 'css' ? css() : mode === 'js' ? javascript() : mode === 'yaml' && yamlMod ? yamlMod.yaml() : []);
    const jsonLint = jsonParseLinter();
    const linterExt = lint.linter((view) => {
      const mode = state.tab?.mode;
      if (mode === 'json') return jsonLint(view);
      if (mode !== 'html') return [];
      const text = view.state.doc.toString();
      state.diagnostics = htmlDiagnostics(text, treeOf(text), diagCtx());
      updateProblems();
      return state.diagnostics;
    }, { delay: 400 });
    const extensions = (mode) => [
      basicSetup, EditorView.lineWrapping, lang.of(langFor(mode)), linterExt, lint.lintGutter(),
      EditorView.updateListener.of((u) => { if (u.docChanged) changed(); else if (u.selectionSet) selectionChanged(); }),
    ];
    const view = new EditorView({ parent });
    return {
      kind: 'CodeMirror',
      newDoc: (text, mode) => EditorState.create({ doc: text, extensions: extensions(mode) }),
      load: (tab) => { view.setState(tab.doc); },
      store: (tab) => { tab.doc = view.state; },
      docText: (tab) => tab.doc.doc.toString(),
      get: () => view.state.doc.toString(),
      setText: (t) => { const sel = Math.min(view.state.selection.main.head, t.length); view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: t }, selection: { anchor: sel } }); },
      replace: (from, to, text, sel) => view.dispatch({ changes: { from, to, insert: text }, selection: sel ? { anchor: sel[0], head: sel[1] ?? sel[0] } : undefined, scrollIntoView: !!sel }),
      cursor: () => view.state.selection.main.head,
      select: (from, to = from) => { view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true }); view.focus(); },
      insert: (t) => { const { from, to } = view.state.selection.main; view.dispatch({ changes: { from, to, insert: t }, selection: { anchor: from + t.length }, scrollIntoView: true }); view.focus(); },
      relint: () => { lint.forceLinting(view); },
      reconfigure: () => { if (state.tab) view.dispatch({ effects: lang.reconfigure(langFor(state.tab.mode)) }); },
      nextProblem: () => { view.focus(); lint.nextDiagnostic(view); },
      lineStart: (line) => view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines))).from,
      focus: () => view.focus(),
    };
  } catch (e) {
    console.warn('[wf edit] CodeMirror indisponible, zone de texte :', e?.message);
    const ta = document.createElement('textarea');
    ta.spellcheck = false;
    parent.append(ta);
    ta.addEventListener('input', changed);
    ta.addEventListener('keyup', selectionChanged);
    ta.addEventListener('click', selectionChanged);
    ta.addEventListener('keydown', (ev) => { if (ev.key === 'Tab') { ev.preventDefault(); document.execCommand('insertText', false, '  '); } });
    const setSel = (a, b = a) => { ta.focus(); ta.setSelectionRange(a, b); const line = ta.value.slice(0, a).split('\n').length; ta.scrollTop = Math.max(0, (line - 5) * 19.5); };
    return {
      kind: 'zone de texte',
      newDoc: (text) => ({ text, sel: 0 }),
      load: (tab) => { ta.value = tab.doc.text; setSel(tab.doc.sel || 0); },
      store: (tab) => { tab.doc = { text: ta.value, sel: ta.selectionStart }; },
      docText: (tab) => tab.doc.text,
      get: () => ta.value,
      setText: (t) => { ta.value = t; },
      replace: (from, to, text, sel) => { ta.setRangeText(text, from, to, 'end'); if (sel) setSel(sel[0], sel[1] ?? sel[0]); changed(); },
      cursor: () => ta.selectionStart,
      select: setSel,
      insert: (t) => { ta.focus(); document.execCommand('insertText', false, t); },
      relint: () => { if (state.tab?.mode === 'html') { const t = ta.value; state.diagnostics = htmlDiagnostics(t, treeOf(t), diagCtx()); updateProblems(); } },
      reconfigure: () => {},
      nextProblem: () => { const d = state.diagnostics?.[0]; if (d) setSel(d.from, d.to); },
      lineStart: (line) => ta.value.split('\n').slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0),
      focus: () => ta.focus(),
    };
  }
}

/** Balises et attributs connus (registre de l'aperçu) pour la complétion HTML. */
const extraTags = () => Object.fromEntries(state.registry.map((m) => [m.name, {
  attrs: Object.fromEntries([...Object.keys(m.attrs || {}), 'slot', 'id', 'class'].map((a) => [a, null])),
  globalAttrs: true,
}]));

/** Arbre du texte (mis en cache tant que le texte ne change pas). */
function treeOf(text) {
  if (state.treeText !== text) { state.tree = parse(text); state.treeText = text; }
  return state.tree;
}

/* ========================================================================= */
/* Fichiers et onglets                                                        */
/* ========================================================================= */
/* Arborescence des fichiers : dossiers repliables (état mémorisé), dossiers vides visibles,
   actions au survol, glisser-déposer d'un fichier ou d'un dossier sur un dossier pour le déplacer. */
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const baseOf = (p) => p.slice(p.lastIndexOf('/') + 1);
state.dirs = [];
state.collapsed = new Set(store.get('wf-edit-collapsed') || []);

function fileTree() {
  const root = { path: '', dirs: new Map(), files: [] };
  const dirNode = (path) => {
    if (!path) return root;
    const parent = dirNode(parentOf(path)), name = baseOf(path);
    if (!parent.dirs.has(name)) parent.dirs.set(name, { path, dirs: new Map(), files: [] });
    return parent.dirs.get(name);
  };
  for (const d of state.dirs) dirNode(d);
  for (const f of state.files) dirNode(parentOf(f.path)).files.push(f);
  return root;
}

function renderFiles() {
  const out = [];
  const walkDir = (node, depth) => {
    for (const d of [...node.dirs.values()].sort((a, b) => a.path.localeCompare(b.path))) {
      const open = !state.collapsed.has(d.path);
      out.push(`<li class="ed-dir" style="--depth:${depth}" draggable="true" data-drag="${esc(d.path)}" data-drag-dir="1" data-dir="${esc(d.path)}">`
        + `<button type="button" data-toggle="${esc(d.path)}" title="${esc(d.path)}/" aria-expanded="${open}"><span class="ed-caret">${open ? '▾' : '▸'}</span><span class="ed-name">${esc(baseOf(d.path))}/</span></button>`
        + `<span class="ed-file-actions"><button type="button" data-new-file="${esc(d.path)}" title="Nouveau fichier dans ce dossier">+</button><button type="button" data-new-dir="${esc(d.path)}" title="Nouveau sous-dossier">📁+</button>`
        + `<button type="button" data-rename-dir="${esc(d.path)}" title="Renommer ou déplacer le dossier">✎</button><button type="button" data-delete-dir="${esc(d.path)}" title="Supprimer le dossier">🗑</button></span></li>`);
      if (open) walkDir(d, depth + 1);
    }
    for (const f of node.files) {
      out.push(`<li style="--depth:${depth}" draggable="true" data-drag="${esc(f.path)}"><button type="button" data-path="${esc(f.path)}" title="${esc(f.path)}" class="${f.path === state.tab?.path ? 'is-active' : ''}">`
        + `<span class="ed-name">${esc(baseOf(f.path))}</span>${f.generated ? '<span class="ed-tag" title="Généré depuis un JSON">généré</span>' : isApp(f.path) ? '<span class="ed-tag">app</span>' : ''}</button>`
        + `<span class="ed-file-actions"><button type="button" data-rename="${esc(f.path)}" title="Renommer ou déplacer">✎</button><button type="button" data-delete="${esc(f.path)}" title="Supprimer">🗑</button></span></li>`);
    }
  };
  walkDir(fileTree(), 0);
  $('#files').innerHTML = out.join('') || '<li class="ed-muted">Aucun fichier modifiable.</li>';
}

/** Pages proposées dans l'inspecteur (href, src), en chemins relatifs au fichier ouvert. */
function renderPageList() {
  const dir = dirOf(state.tab?.path || '');
  const opts = (list) => list.map((f) => relPath(dir, f.path)).sort((a, b) => (a.startsWith('../') - b.startsWith('../')) || a.localeCompare(b))
    .map((p) => `<option value="${esc(p)}">`).join('');
  const html = state.files.filter((f) => f.path.endsWith('.html'));
  $('#ed-pages').innerHTML = opts(html.filter((f) => f.page)); // href : pages
  $('#ed-html').innerHTML = opts(html); // src (wf-import, wf-include) : pages et fragments
}

async function refreshFiles() {
  const info = await api('info');
  Object.assign(state, { files: info.files, dirs: info.dirs || [], project: info.project, version: info.version });
  $('#project').textContent = `${info.project} · wf ${info.version}`;
  renderFiles();
  renderPageList();
  return info;
}

const textOf = (t) => (t === state.tab ? ed.get() : ed.docText(t));
const isDirty = (t) => !!t && textOf(t) !== t.saved;

function renderTabs() {
  $('#tabs').innerHTML = state.tabs.map((t) => `<button type="button" class="ed-tab${t === state.tab ? ' is-active' : ''}" data-tab="${esc(t.path)}" title="${esc(t.path)}">`
    + `${esc(t.path.slice(dirOf(t.path).length))}${isDirty(t) ? '<span class="ed-dot">●</span>' : ''}<span class="ed-close" data-close="${esc(t.path)}" title="Fermer">×</span></button>`).join('');
  $('#btn-save').disabled = !isDirty(state.tab);
  document.title = `${state.tab ? `${isDirty(state.tab) ? '● ' : ''}${state.tab.path} — ` : ''}wf edit`;
}

/** JSON source d'une page générée (mention « Généré par wf … depuis app.json »), ou null. */
async function generatedSource(path) {
  try {
    const { content } = await api(`file?path=${encodeURIComponent(path)}`);
    const rel = content.slice(0, 600).match(/Généré par wf[^\n]*? depuis (\S+) :/)?.[1];
    const src = rel && new URL(rel, `http://x/${dirOf(path)}`).pathname.slice(1);
    return src && state.files.some((f) => f.path === src) ? src : null;
  } catch { return null; }
}

async function openFile(path, at, { raw = false } = {}) {
  // Page générée : on ouvre le JSON source sur cet écran (l'édition visuelle y écrit directement)
  if (!raw && !at && state.files.find((f) => f.path === path)?.generated) {
    const src = await generatedSource(path);
    if (src) {
      state.pendingScreen = path.slice(dirOf(src).length);
      await openFile(src);
      setBanner(`${path} est généré depuis ${src} : l'édition visuelle modifie directement le JSON (Ctrl+S enregistre et régénère les pages).`, [
        ['Voir le HTML généré', () => openFile(path, null, { raw: true })],
        ['Fermer', () => setBanner('')],
      ]);
      return;
    }
  }
  let tab = state.tabs.find((t) => t.path === path);
  if (!tab) {
    const { content } = await api(`file?path=${encodeURIComponent(path)}`);
    tab = { path, mode: modeOf(path), saved: content, doc: ed.newDoc(content, modeOf(path)) };
    state.tabs.push(tab);
  }
  switchTab(tab);
  if (at?.line) { const p = ed.lineStart(at.line) + (at.col || 0); ed.select(p, p + (at.length || 0)); }
  checkDraft(tab);
}

function switchTab(tab) {
  if (state.tab && state.tab !== tab) ed.store(state.tab);
  state.tab = tab;
  state.selected = null;
  state.broken = [];
  state.diagnostics = [];
  ed.load(tab);
  ed.reconfigure();
  const f = state.files.find((x) => x.path === tab.path);
  const text = ed.get();
  setBanner(f?.generated ? 'Ce fichier est généré depuis un JSON : vos modifications seront écrasées à la prochaine génération. Modifiez plutôt le JSON.'
    : isApp(tab.path) ? (tab.mode === 'json' ? 'Application en JSON : l\'aperçu suit la frappe, et l\'édition visuelle dans l\'aperçu modifie le JSON ; Ctrl+S enregistre et régénère les pages.' : 'Application en YAML : l\'aperçu suit la frappe ; Ctrl+S enregistre et régénère les pages (édition visuelle : JSON uniquement).')
      : tab.mode === 'html' && !isPage(text) ? 'Fragment (composites chargés par <wf-import>) : l\'aperçu montre la dernière page ouverte, rafraîchie à l\'enregistrement.' : '');
  renderFiles();
  renderTabs();
  renderPageList();
  renderInspector(null);
  history.replaceState(null, '', `#${encodeURIComponent(tab.path)}`);
  $('#screen').hidden = !isApp(tab.path);
  $('#btn-select').disabled = !((tab.mode === 'html' && isPage(text)) || (tab.mode === 'json' && isApp(tab.path)));
  state.vdoc = null;
  if (tab.mode === 'html' && isPage(text)) { state.lastPage = tab.path; preview(); } else if (isApp(tab.path)) appPreview(); else previewFile();
  ed.focus();
}

function closeTab(path) {
  const tab = state.tabs.find((t) => t.path === path);
  if (!tab || (isDirty(tab) && !confirm(`Fermer ${path} sans enregistrer ?`))) return;
  const i = state.tabs.indexOf(tab);
  state.tabs.splice(i, 1);
  store.del(draftKey(path));
  if (tab === state.tab) {
    state.tab = null;
    const next = state.tabs[i] || state.tabs[i - 1];
    if (next) switchTab(next); else { ed.load({ doc: ed.newDoc('', 'text') }); renderTabs(); renderFiles(); setBanner(''); renderInspector(null); }
  } else renderTabs();
}

let draftTimer = null;
function changed() {
  const tab = state.tab;
  if (!tab) return;
  renderTabs();
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => { // brouillon automatique dans le navigateur
    if (isDirty(tab)) store.set(draftKey(tab.path), { content: textOf(tab), t: Date.now() }); else store.del(draftKey(tab.path));
  }, 600);
  if (tab.mode === 'html' && isPage(ed.get())) schedulePreview();
  else if (isApp(tab.path)) scheduleAppPreview();
}

function checkDraft(tab) {
  const d = store.get(draftKey(tab.path));
  if (!d || d.content === tab.saved || d.content === textOf(tab)) return;
  setBanner(`Brouillon non enregistré du ${new Date(d.t).toLocaleString('fr-FR')} trouvé pour ce fichier.`, [
    ['Restaurer', () => { ed.setText(d.content); setBanner(''); changed(); }],
    ['Ignorer', () => { store.del(draftKey(tab.path)); setBanner(''); }],
  ]);
}

function setBanner(text, actions = []) {
  const b = $('#banner');
  b.hidden = !text;
  b.innerHTML = `<span>${esc(text)}</span>`;
  for (const [label, fn] of actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.addEventListener('click', fn);
    b.append(btn);
  }
}

const save = () => saveTab(state.tab);

/** Enregistre un onglet (courant ou non) ; auto : enregistrement automatique (silencieux, JSON invalide ignoré). */
async function saveTab(tab, { auto = false } = {}) {
  if (!tab || !isDirty(tab) || tab.saving) return;
  const content = textOf(tab);
  if (auto && tab.mode === 'json') { try { JSON.parse(content); } catch { return; } }
  tab.saving = true;
  try {
    state.savedAt.set(tab.path, Date.now());
    await api(`file?path=${encodeURIComponent(tab.path)}`, { method: 'PUT', body: content });
    tab.saved = content;
    store.del(draftKey(tab.path));
    renderTabs();
    const when = new Date().toLocaleTimeString('fr-FR');
    if (isApp(tab.path)) {
      try {
        const r = await api(`generate?path=${encodeURIComponent(tab.path)}`, { method: 'POST' });
        r.files.forEach((f) => state.savedAt.set(f, Date.now()));
        await refreshFiles();
        state.note = r.warnings.length ? [`${auto ? `Enregistré automatiquement (${when})` : 'Enregistré'} et régénéré — ${r.warnings.length} avertissement(s) : ${r.warnings.join(' · ')}`, 'warn']
          : [`${auto ? `Enregistré automatiquement (${when})` : 'Enregistré'} et régénéré (${r.files.length} fichiers)`, 'ok'];
        state.note.t = Date.now();
        if (tab === state.tab) status(...state.note);
      } catch (e) { status(`${tab.path} enregistré, mais génération impossible : ${e.message}`, 'error'); }
    } else {
      if (!auto || tab === state.tab) status(auto ? `Enregistré automatiquement : ${tab.path} (${when})` : `Enregistré : ${tab.path}`, 'ok');
      if (tab === state.tab && !(tab.mode === 'html' && isPage(content))) previewFile();
    }
  } catch (e) { status(`Échec de l'enregistrement de ${tab.path} : ${e.message}`, 'error'); }
  finally { tab.saving = false; }
}

/* Enregistrement automatique toutes les 10 s (activé par défaut, réglage mémorisé) */
const AUTOSAVE_MS = 10000;
state.autosave = store.get('wf-edit-autosave') !== false;
function renderAutosave() {
  const b = $('#btn-autosave');
  b.classList.toggle('is-active', state.autosave);
  b.title = state.autosave ? 'Enregistrement automatique toutes les 10 secondes : activé (cliquer pour désactiver)' : 'Enregistrement automatique : désactivé (cliquer pour activer)';
}
$('#btn-autosave').addEventListener('click', () => {
  state.autosave = !state.autosave;
  store.set('wf-edit-autosave', state.autosave);
  renderAutosave();
  status(state.autosave ? 'Enregistrement automatique activé (toutes les 10 secondes).' : 'Enregistrement automatique désactivé : Ctrl+S pour enregistrer.', 'ok');
});
setInterval(() => { if (state.autosave) state.tabs.filter(isDirty).forEach((t) => saveTab(t, { auto: true })); }, AUTOSAVE_MS);
renderAutosave();

/* Renommer / supprimer / ouvrir */
/** Met à jour les onglets ouverts (et brouillons) après un renommage / déplacement de fichier ou de dossier. */
function retargetTabs(from, to, isDir) {
  const map = (p) => (p === from ? to : isDir && p.startsWith(`${from}/`) ? to + p.slice(from.length) : null);
  for (const t of state.tabs) {
    const np = map(t.path);
    if (np) { store.del(draftKey(t.path)); t.path = np; }
  }
  if (state.lastPage && map(state.lastPage)) state.lastPage = map(state.lastPage);
  if (isDir) state.collapsed = new Set([...state.collapsed].map((d) => map(d) || d));
}

/** Renomme ou déplace un fichier / dossier, puis signale les liens qui mentionnaient l'ancien nom. */
async function movePath(from, to, isDir) {
  to = to.replace(/^\/+|\/+$/g, '');
  if (!to || to === from) return;
  if (isDir && (to === from || to.startsWith(`${from}/`))) { status('Impossible de déplacer un dossier dans lui-même.', 'warn'); return; }
  try {
    await api(`rename?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${isDir ? '&dir=1' : ''}`, { method: 'POST' });
  } catch (err) { status(`Déplacement impossible : ${err.message}`, 'error'); return; }
  retargetTabs(from, to, isDir);
  await refreshFiles();
  renderTabs();
  status(`${isDir ? 'Dossier déplacé' : 'Déplacé'} : ${from} → ${to}`, 'ok');
  // Liens à vérifier : mentions de l'ancien nom dans les autres fichiers
  const name = baseOf(from);
  if (!isDir && !/\.(html|css|js|json|ya?ml)$/i.test(name)) return;
  try {
    const { results } = await api(`search?q=${encodeURIComponent(name)}`);
    const inside = (p) => (isDir ? p.startsWith(`${to}/`) : p === to);
    const hits = results.filter((r) => !inside(r.path));
    const depthChanged = parentOf(from).split('/').length !== parentOf(to).split('/').length || !parentOf(from) !== !parentOf(to);
    const own = depthChanged && (isDir || /\.html$/i.test(to)) ? ' Les liens relatifs du contenu déplacé (wf.css, wf.js, imports) peuvent aussi devoir être ajustés.' : '';
    if (hits.length) {
      const files = new Set(hits.map((r) => r.path)).size;
      setBanner(`${hits.length} mention(s) de « ${name} » dans ${files} fichier(s) : vérifiez les liens qui pointaient vers l'ancien chemin.${own}`, [
        ['Voir', () => { $('#search').value = name; $('#search').dispatchEvent(new Event('input')); $('#search').focus(); }],
        ['Masquer', () => setBanner('')],
      ]);
    } else if (own) setBanner(own.trim(), [['Masquer', () => setBanner('')]]);
  } catch { /* recherche indisponible : sans conséquence */ }
}

async function newFolder(parent = '') {
  const name = prompt(`Nom du nouveau dossier${parent ? ` dans ${parent}/` : ' (à la racine)'} :`, '');
  if (!name?.trim()) return;
  const path = parent ? `${parent}/${name.trim()}` : name.trim();
  try {
    await api(`mkdir?path=${encodeURIComponent(path)}`, { method: 'POST' });
    for (let d = parent; d; d = parentOf(d)) state.collapsed.delete(d);
    store.set('wf-edit-collapsed', [...state.collapsed]);
    await refreshFiles();
    status(`Dossier créé : ${path}/`, 'ok');
  } catch (err) { status(`Création du dossier impossible : ${err.message}`, 'error'); }
}

async function deleteFolder(dir) {
  const inside = state.files.filter((f) => f.path.startsWith(`${dir}/`));
  const sub = state.dirs.filter((d) => d.startsWith(`${dir}/`)).length;
  const what = inside.length ? `ses ${inside.length} fichier(s)${sub ? ` et ${sub} sous-dossier(s)` : ''}` : sub ? `ses ${sub} sous-dossier(s) vide(s)` : 'ce dossier vide';
  if (!confirm(`Supprimer définitivement le dossier ${dir}/ et ${what} ?\nLes fichiers non modifiables par l'éditeur (images…) seront aussi supprimés.`)) return;
  try {
    const r = await api(`dir?path=${encodeURIComponent(dir)}`, { method: 'DELETE' });
    for (const t of state.tabs.filter((x) => x.path.startsWith(`${dir}/`))) { t.saved = textOf(t); closeTab(t.path); }
    if (state.lastPage?.startsWith(`${dir}/`)) state.lastPage = null;
    await refreshFiles();
    status(`Dossier supprimé : ${dir}/ (${r.files} fichier(s))`, 'ok');
  } catch (err) { status(`Suppression impossible : ${err.message}`, 'error'); }
}

$('#files').addEventListener('click', async (e) => {
  const q = (a) => e.target.closest(`[${a}]`)?.getAttribute(a);
  let v;
  if ((v = q('data-new-file')) != null) openNewFile({ dir: v });
  else if ((v = q('data-new-dir')) != null) newFolder(v);
  else if ((v = q('data-rename-dir')) != null) {
    const to = prompt('Nouveau chemin du dossier :', v);
    if (to) movePath(v, to, true);
  } else if ((v = q('data-delete-dir')) != null) deleteFolder(v);
  else if ((v = q('data-toggle')) != null) {
    if (state.collapsed.has(v)) state.collapsed.delete(v); else state.collapsed.add(v);
    store.set('wf-edit-collapsed', [...state.collapsed]);
    renderFiles();
  } else if ((v = q('data-rename')) != null) {
    const to = prompt('Nouveau chemin (un dossier inexistant est créé) :', v);
    if (to) movePath(v, to, false);
  } else if ((v = q('data-delete')) != null) {
    if (!confirm(`Supprimer définitivement ${v} ?`)) return;
    try {
      await api(`file?path=${encodeURIComponent(v)}`, { method: 'DELETE' });
      const tab = state.tabs.find((t) => t.path === v);
      if (tab) { tab.saved = textOf(tab); closeTab(v); }
      await refreshFiles();
      status(`Supprimé : ${v}`, 'ok');
    } catch (err) { status(`Suppression impossible : ${err.message}`, 'error'); }
  } else if ((v = q('data-path')) != null) openFile(v);
});

// Glisser-déposer dans l'arborescence : sur un dossier = dedans ; sur un fichier = dans son dossier ;
// sur l'en-tête « Fichiers » ou le vide de la liste = à la racine.
const DRAG_TYPE = 'application/x-wf-path';
let dragged = null;
const dropDir = (e) => {
  const li = e.target.closest('#files li');
  if (!li) return '';
  return li.dataset.dir ?? parentOf(li.dataset.drag || '');
};
const clearDrop = () => document.querySelectorAll('.is-drop').forEach((x) => x.classList.remove('is-drop'));
$('#files').addEventListener('dragstart', (e) => {
  const li = e.target.closest('li[data-drag]');
  if (!li) return;
  dragged = { path: li.dataset.drag, dir: !!li.dataset.dragDir };
  e.dataTransfer.setData(DRAG_TYPE, dragged.path);
  e.dataTransfer.effectAllowed = 'move';
});
$('#files').addEventListener('dragend', () => { dragged = null; clearDrop(); });
for (const zone of [$('#files'), $('#files-head')]) {
  zone.addEventListener('dragover', (e) => {
    if (!dragged) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    clearDrop();
    const d = zone.id === 'files-head' ? '' : dropDir(e);
    (d ? $('#files').querySelector(`li[data-dir="${CSS.escape(d)}"]`) : $('#files-head'))?.classList.add('is-drop');
  });
  zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) clearDrop(); });
  zone.addEventListener('drop', (e) => {
    if (!dragged) return;
    e.preventDefault();
    clearDrop();
    const target = zone.id === 'files-head' ? '' : dropDir(e);
    const { path, dir } = dragged;
    dragged = null;
    if (parentOf(path) === target) return;
    movePath(path, target ? `${target}/${baseOf(path)}` : baseOf(path), dir);
  });
}

$('#tabs').addEventListener('click', (e) => {
  const close = e.target.closest('[data-close]');
  if (close) { e.stopPropagation(); closeTab(close.dataset.close); return; }
  const t = e.target.closest('[data-tab]');
  if (t) switchTab(state.tabs.find((x) => x.path === t.dataset.tab));
});
$('#tabs').addEventListener('auxclick', (e) => { const t = e.target.closest('[data-tab]'); if (t && e.button === 1) closeTab(t.dataset.tab); });

/* Recherche dans le projet */
let searchTimer = null;
$('#search').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    const q = e.target.value.trim();
    const box = $('#results');
    if (q.length < 2) { box.hidden = true; return; }
    const { results, truncated } = await api(`search?q=${encodeURIComponent(q)}`);
    let file = null;
    const re = new RegExp(esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    box.innerHTML = results.map((r) => {
      const head = r.path !== file ? `<li class="ed-res-file">${esc(r.path)}</li>` : '';
      file = r.path;
      return `${head}<li><button type="button" data-res="${esc(r.path)}" data-line="${r.line}"><span class="ed-line">${r.line}</span>${esc(r.text).replace(re, (m) => `<b>${m}</b>`)}</button></li>`;
    }).join('') + (results.length ? (truncated ? '<li class="ed-muted">… résultats tronqués</li>' : '') : '<li class="ed-muted">Aucun résultat.</li>');
    box.hidden = false;
  }, 250);
});
$('#results').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-res]');
  if (!b) return;
  await openFile(b.dataset.res);
  const q = $('#search').value.trim().toLowerCase();
  const text = ed.get();
  const start = ed.lineStart(Number(b.dataset.line));
  const end = text.indexOf('\n', start);
  const col = text.slice(start, end < 0 ? undefined : end).toLowerCase().indexOf(q);
  ed.select(start + Math.max(0, col), start + Math.max(0, col) + (col >= 0 ? q.length : 0));
});

/* Modifications faites sur le disque (Git, Claude, autre éditeur…) */
function watchDisk() {
  const es = new EventSource('/__wf/reload');
  let filesTimer = null;
  es.onmessage = async (e) => {
    clearTimeout(filesTimer);
    filesTimer = setTimeout(() => refreshFiles().catch(() => {}), 300);
    for (const path of String(e.data).split(',')) {
      const tab = state.tabs.find((t) => t.path === path);
      if (!tab || Date.now() - (state.savedAt.get(path) || 0) < 2000) continue;
      let content;
      try { ({ content } = await api(`file?path=${encodeURIComponent(path)}`)); } catch { continue; }
      if (content === tab.saved) continue;
      if (!isDirty(tab)) {
        tab.saved = content;
        if (tab === state.tab) { ed.setText(content); status(`${path} rechargé : modifié sur le disque.`, 'warn'); } else tab.doc = ed.newDoc(content, tab.mode);
        renderTabs();
      } else if (tab === state.tab) {
        setBanner(`${path} a été modifié sur le disque pendant que vous l'éditiez.`, [
          ['Recharger (perdre mes modifications)', () => { tab.saved = content; ed.setText(content); setBanner(''); renderTabs(); }],
          ['Garder mes modifications', () => { tab.saved = content; setBanner(''); renderTabs(); }],
        ]);
      }
    }
  };
}

/* ========================================================================= */
/* Aperçu                                                                     */
/* ========================================================================= */
const frame = $('#preview');
let previewTimer = null, appTimer = null;
const schedulePreview = () => { clearTimeout(previewTimer); previewTimer = setTimeout(preview, 250); };
const scheduleAppPreview = () => { clearTimeout(appTimer); appTimer = setTimeout(appPreview, 500); };
const CAPTURE = '<script>window.__wfErrors=[];addEventListener("error",function(e){__wfErrors.push(e.message)});'
  + '(function(){var c=console.error;console.error=function(){__wfErrors.push([].slice.call(arguments).join(" "));c.apply(console,arguments)}})();</script>';

/** Aperçu en direct de la page éditée (non enregistrée) : copie annotée (data-wf-src) + <base> vers son dossier. */
function preview() {
  if (!state.tab) return;
  const text = ed.get();
  const base = `<base href="${location.origin}/${dirOf(state.tab.path)}">${CAPTURE}`;
  const annotated = annotate(text, treeOf(text));
  state.previewText = text;
  keepScroll();
  frame.removeAttribute('src');
  frame.srcdoc = /<head[^>]*>/i.test(annotated) ? annotated.replace(/<head[^>]*>/i, (m) => m + base) : base + annotated;
  $('#btn-open').href = `/${state.tab.path}`;
}

/** Aperçu d'un fichier enregistré : dernière page ouverte (CSS, JS, fragment). */
function previewFile() {
  const target = state.lastPage;
  state.previewText = null;
  if (!target) { frame.srcdoc = '<p style="font:14px system-ui;color:#6b7280;padding:16px">Ouvrez une page pour l\'aperçu.</p>'; return; }
  keepScroll();
  frame.removeAttribute('srcdoc');
  frame.src = `/${target}?t=${Date.now()}`;
  $('#btn-open').href = `/${target}`;
}

/** Aperçu d'une application JSON / YAML : génération en mémoire côté serveur, sans enregistrer. */
async function appPreview() {
  const tab = state.tab;
  if (!tab || !isApp(tab.path)) return;
  const text = ed.get();
  if (tab.mode === 'json') { // JSON en cours de frappe : on attend qu'il soit valide (l'erreur est soulignée dans le code)
    try { JSON.parse(text); } catch (e) { status(`JSON invalide : ${e.message}`, 'warn'); return; }
  }
  try {
    const r = await api(`preview?path=${encodeURIComponent(tab.path)}`, { method: 'POST', body: text });
    if (tab !== state.tab) return;
    r.text = text;
    state.jsonPreview = r;
    state.appWarnings = r.warnings;
    const cur = r.screens.some((x) => x.file === state.pendingScreen) ? state.pendingScreen : $('#screen').value;
    state.pendingScreen = null;
    $('#screen').innerHTML = r.screens.map((s) => `<option value="${esc(s.file)}"${s.file === cur ? ' selected' : ''}>${esc(s.title)}</option>`).join('');
    showAppScreen();
  } catch (e) { status(`Aperçu impossible : ${e.message}`, 'error'); }
}
function showAppScreen() {
  if (!state.jsonPreview || !state.tab) return;
  const file = $('#screen').value;
  const scr = state.jsonPreview.screens.find((x) => x.file === file);
  const old = state.vdoc;
  state.vdoc = null;
  state.previewText = null;
  if (state.tab.mode === 'json' && scr?.content != null) {
    try {
      const spec = JSON.parse(state.jsonPreview.text);
      const index = spec.screens.findIndex((x) => x.file === file);
      if (index >= 0) {
        state.vdoc = { file, index, text: scr.content, reuse: buildReuse(htmlToContent(scr.content), spec.screens[index].content ?? []) };
        state.previewText = scr.content;
        // Sélection conservée : même position dans l'arbre après régénération (le HTML a pu être reformaté)
        if (old?.file === file && old.text !== scr.content && state.selected != null) {
          const before = treeOf(old.text), after = treeOf(scr.content);
          const map = (st) => nodeByPath(after, pathOf(before, st))?.start ?? null;
          state.selected = map(state.selected);
          state.multi = state.multi.map(map).filter((x) => x != null);
          renderInspector(state.selected != null ? nodeByStart(after, state.selected) : null);
        } else if (old?.file !== file) { state.selected = null; state.multi = []; renderInspector(null); }
      }
    } catch { /* JSON envoyé illisible : pas d'édition visuelle */ }
  }
  keepScroll();
  frame.removeAttribute('srcdoc');
  frame.src = `${state.jsonPreview.base}${dirOf(state.tab.path)}${$('#screen').value}`;
  $('#btn-open').href = `/${dirOf(state.tab.path)}${$('#screen').value}`;
}
$('#screen').addEventListener('change', showAppScreen);

let scrollY = 0;
function keepScroll() { try { scrollY = frame.contentWindow.scrollY || 0; } catch { scrollY = 0; } }

frame.addEventListener('load', async () => {
  const w = frame.contentWindow;
  try { w.scrollTo(0, scrollY); } catch { /* */ }
  if (!w?.WF) { if (state.tab) status('Aperçu sans wf (wf.js non chargé ?).', 'warn'); return; }
  try { await w.WF.ready(); } catch { /* */ }
  const errors = (w.__wfErrors || []).slice();
  state.broken = [...w.document.querySelectorAll('.wf-broken')]
    .map((b) => ({ start: Number(b.closest('[data-wf-src]')?.dataset.wfSrc), message: b.textContent.trim() })).filter((b) => Number.isFinite(b.start));
  const reg = [...w.WF.registry.values()].map(({ name, description, attrs, example, category }) => ({ name, description, attrs, example, category }));
  if (reg.length && reg.map((m) => m.name).join() !== state.registry.map((m) => m.name).join()) {
    state.registry = reg;
    renderPalette();
    ed.reconfigure();
  }
  fillThemes(w);
  if (state.previewText !== null) setupFrame(w);
  ed.relint();
  const note = state.note && Date.now() - state.note.t < 6000 ? state.note : null;
  const brokenCount = w.document.querySelectorAll('.wf-broken').length;
  const warns = isApp(state.tab?.path) && state.appWarnings?.length ? `${state.appWarnings.length} avertissement(s) : ${state.appWarnings.join(' · ')}` : '';
  if (errors.length || brokenCount) status(`${note ? `${note[0]} · ` : ''}${brokenCount ? `${brokenCount} composant(s) en erreur. ` : ''}${errors.join(' · ')}`, 'error');
  else if (note) status(`${note[0]} · aperçu à jour`, note[1]);
  else if (warns) status(warns, 'warn');
  else status(`Aperçu à jour · ${new Date().toLocaleTimeString('fr-FR')} · éditeur : ${ed.kind}`, 'ok');
  state.guides = !!store.get('wf-edit-guides');
  applyGuides();
  applyNotes();
  highlight(state.selected, 'sel');
  renderMulti();
});

function fillThemes(w) {
  const cur = w.document.documentElement.dataset.wfTheme || 'clean';
  const themes = [...new Set([...w.WF.themes, cur])];
  $('#theme').innerHTML = themes.map((t) => `<option${t === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');
}
$('#theme').addEventListener('change', (e) => { try { frame.contentWindow.WF.setTheme(e.target.value); } catch { /* */ } });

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

/* Barre d'état et problèmes */
function status(msg, kind = '') {
  const s = $('#status');
  s.textContent = msg;
  s.title = msg;
  s.className = `ed-status${kind ? ` is-${kind}` : ''}`;
  updateProblems();
}
function updateProblems() {
  const s = $('#status');
  s.querySelector('.ed-problems')?.remove();
  const n = state.diagnostics?.length || 0;
  if (!n || state.tab?.mode !== 'html') return;
  const errs = state.diagnostics.filter((d) => d.severity === 'error').length;
  const span = document.createElement('span');
  span.className = 'ed-problems';
  span.textContent = ` · ${n} problème${n > 1 ? 's' : ''}${errs ? ` dont ${errs} erreur${errs > 1 ? 's' : ''}` : ''} ›`;
  span.title = 'Aller au problème suivant (F8)';
  span.style.cssText = 'cursor:pointer;text-decoration:underline dotted;font-weight:600';
  span.addEventListener('click', () => ed.nextProblem());
  s.append(span);
}

/* ========================================================================= */
/* Sélection aperçu ↔ code                                                    */
/* ========================================================================= */
const OVERLAY = {
  hover: 'display:none;position:absolute;pointer-events:none;z-index:2147483646;outline:2px dashed #2563eb;outline-offset:1px;border-radius:3px',
  sel: 'display:none;position:absolute;pointer-events:none;z-index:2147483647;outline:2px solid #2563eb;outline-offset:1px;border-radius:3px;background:rgba(37,99,235,.06)',
  drop: 'display:none;position:absolute;pointer-events:none;z-index:2147483647;height:3px;background:#db2777;border-radius:2px',
  dropin: 'display:none;position:absolute;pointer-events:none;z-index:2147483646;outline:2px dashed #db2777;outline-offset:2px;border-radius:4px;background:rgba(219,39,119,.06)',
  tools: 'display:none;position:absolute;z-index:2147483647;gap:2px;padding:2px;border-radius:6px;background:#1f2937;box-shadow:0 2px 8px rgba(0,0,0,.25);font:12px/1 system-ui,sans-serif',
};
const TOOL_BTN = 'border:0;border-radius:4px;padding:4px 7px;background:transparent;color:#fff;cursor:pointer;font:inherit;white-space:nowrap';
function overlay(kind) {
  const d = frame.contentDocument;
  if (!d?.body) return null;
  let o = d.getElementById(`__wf-${kind}`);
  if (!o) { o = d.createElement('div'); o.id = `__wf-${kind}`; o.setAttribute('style', OVERLAY[kind]); d.body.append(o); }
  return o;
}
function boxOf(el) {
  const w = frame.contentWindow, r = el.getBoundingClientRect();
  return { left: r.left + w.scrollX, top: r.top + w.scrollY, width: r.width, height: r.height };
}
const px = (b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, `${v}px`]));
function highlight(start, kind) {
  let o;
  try { o = overlay(kind); } catch { return; }
  if (!o) return;
  const el = start != null && state.previewText !== null ? frame.contentDocument.querySelector(`[data-wf-src="${start}"]`) : null;
  if (!el) { o.style.display = 'none'; return; }
  // Hôte sans boîte propre : on prend son premier enfant visible
  const target = el.getBoundingClientRect().height ? el : el.firstElementChild || el;
  Object.assign(o.style, { display: 'block', ...px(boxOf(target)) });
  if (kind === 'sel' && !inView(target)) target.scrollIntoView({ block: 'center' });
  if (kind === 'sel') placeTools(el, target);
}

/** Mini-barre au-dessus de la sélection : ajouter avant / dedans / après, déplacer (poignée), sélectionner le parent. */
function placeTools(el, target) {
  const t = overlay('tools');
  if (!t) return;
  const node = state.previewText !== null ? nodeByStart(treeOf(state.previewText), Number(el.dataset.wfSrc)) : null;
  if (!node || !state.selectMode) { t.style.display = 'none'; return; }
  const btn = (tool, label, title, extra = '') => `<button type="button" data-wf-tool="${tool}" title="${title}" style="${TOOL_BTN}"${extra}>${label}</button>`;
  const multi = state.multi.length > 1;
  const inLine = ['wf-columns', 'wf-row'].includes(node.parent?.tag); // colonnes / rangée : ordre horizontal
  t.innerHTML = btn('move', '⠿', 'Glisser pour déplacer ce bloc', ' draggable="true"')
    + btn('up', inLine ? '←' : '↑', inLine ? 'Vers la gauche' : 'Monter')
    + btn('down', inLine ? '→' : '↓', inLine ? 'Vers la droite' : 'Descendre')
    + btn('wrap', multi ? `▣ Envelopper (${state.multi.length})` : '▣', 'Envelopper dans une rangée, des colonnes, une carte… (Maj / Ctrl+clic : plusieurs blocs)')
    + (node.tag === 'wf-columns' ? btn('addcol', '+ colonne', 'Ajouter une colonne à cette grille') : '')
    + (isContainer(node) && node.tag !== 'body' && !node.tag.startsWith('app-') ? btn('unwrap', '⊟', 'Dégrouper : retirer ce conteneur en gardant son contenu') : '')
    + btn('before', '+ avant', 'Ajouter un composant avant')
    + (isContainer(node) ? btn('inside', '+ dedans', 'Ajouter un composant à la fin de ce bloc') : '')
    + btn('after', '+ après', 'Ajouter un composant après')
    + btn('dup', '⧉', 'Dupliquer ce bloc (Ctrl+D)')
    + btn('del', '✕', 'Supprimer ce bloc (Suppr)')
    + (node.parent && node.parent.tag !== '#root' && node.parent.tag !== 'body' ? btn('parent', '↥', 'Sélectionner le bloc parent') : '');
  t.style.display = 'flex';
  // L'aperçu peut être réduit (appareil rendu à sa vraie largeur) : la mini-barre garde sa taille à l'écran
  const scale = Number((frame.style.transform.match(/scale\(([\d.]+)\)/) || [])[1]) || 1;
  const h = 30 / scale;
  const b = boxOf(target);
  const top = b.top - h < frame.contentWindow.scrollY ? b.top + 4 : b.top - h;
  Object.assign(t.style, { left: `${Math.max(2, b.left)}px`, top: `${top}px`, transform: scale < 1 ? `scale(${1 / scale})` : '', transformOrigin: 'left top' });
  t.dataset.start = node.start;
}

/* ------------------------------------------------------------------------- */
/* Sélection multiple (blocs voisins) et regroupement                         */
/* ------------------------------------------------------------------------- */
/** Maj+clic : tous les blocs entre la sélection et celui-ci ; Ctrl+clic : ajoute / retire un bloc. Même parent seulement. */
function extendSelection(node, mode) {
  const tree = treeOf(doc.get());
  const primary = nodeByStart(tree, state.selected);
  if (!primary || primary.parent !== node.parent) {
    status('Sélection multiple : seulement des blocs voisins (même parent). Nouvelle sélection.', 'warn');
    selectNode(node, true);
    return;
  }
  const sibs = primary.parent.children;
  if (mode === 'range') {
    const [a, b] = [sibs.indexOf(primary), sibs.indexOf(node)].sort((x, y) => x - y);
    state.multi = sibs.slice(a, b + 1).map((n) => n.start);
  } else {
    const set = new Set(state.multi.length ? state.multi : [primary.start]);
    if (set.has(node.start) && set.size > 1) set.delete(node.start); else set.add(node.start);
    state.multi = sibs.filter((n) => set.has(n.start)).map((n) => n.start);
    if (!state.multi.includes(state.selected)) state.selected = state.multi[0];
  }
  renderMulti();
  highlight(state.selected, 'sel');
  renderInspector(nodeByStart(tree, state.selected));
  status(`${state.multi.length} bloc(s) sélectionné(s) : « ▣ Envelopper » pour les regrouper.`, 'ok');
}

/** Cadres des blocs sélectionnés en plus du principal. */
function renderMulti() {
  const d = frame.contentDocument;
  if (!d?.body) return;
  d.querySelectorAll('.__wf-msel').forEach((x) => x.remove());
  if (state.previewText === null || state.multi.length < 2) return;
  for (const start of state.multi) {
    if (start === state.selected) continue;
    const el = d.querySelector(`[data-wf-src="${start}"]`);
    if (!el) continue;
    const target = el.getBoundingClientRect().height ? el : el.firstElementChild || el;
    const o = d.createElement('div');
    o.className = '__wf-msel';
    o.setAttribute('style', OVERLAY.sel.replace('display:none;', ''));
    Object.assign(o.style, px(boxOf(target)));
    d.body.append(o);
  }
}

const WRAPS = [
  ['row', 'Rangée', 'les éléments côte à côte (wf-row)'],
  ['columns', 'Colonnes', 'une colonne par élément (wf-columns + wf-col)'],
  ['col', 'Colonne', 'dans une seule colonne (wf-col)'],
  ['card', 'Carte', 'dans une carte (wf-card)'],
  ['tabs', 'Onglets', 'un onglet par élément (wf-tabs + wf-tab)'],
  ['wizard', 'Assistant', 'une étape par élément (wf-wizard + wf-step)'],
  ['accordion', 'Accordéon', 'une section repliable par élément (wf-accordion)'],
  ['section', 'Section repliable', 'tous dans une seule section (wf-accordion)'],
  ['states', 'États', 'un état par élément (wf-states + wf-state)'],
  ['marker', 'Annotation', 'dans une annotation numérotée (wf-marker)'],
];
function openWrap() {
  const n = Math.max(1, state.multi.length);
  $('#wrap-title').textContent = `Envelopper ${n > 1 ? `les ${n} blocs sélectionnés` : 'le bloc sélectionné'} dans…`;
  $('#wrap-list').innerHTML = WRAPS.map(([k, label, hint]) => `<button type="button" data-wrap="${k}"><b>${label}</b><small>${hint}</small></button>`).join('');
  $('#dlg-wrap').showModal();
  $('#wrap-list button').focus();
}
$('#wrap-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-wrap]');
  if (!b) return;
  $('#dlg-wrap').close();
  wrapSelection(b.dataset.wrap);
});

/** Enveloppe les blocs sélectionnés (voisins) dans un composant de regroupement. */
function wrapSelection(kind) {
  const text = doc.get();
  const tree = treeOf(text);
  const nodes = (state.multi.length ? state.multi : [state.selected]).map((s0) => nodeByStart(tree, s0)).filter(Boolean).sort((a, b) => a.start - b.start);
  if (!nodes.length) return;
  const first = nodes[0], last = nodes[nodes.length - 1];
  const indent = indentAt(text, first.start), in1 = `${indent}  `, in2 = `${indent}    `;
  const one = (n, to) => reindent(text.slice(n.start, n.end), indentAt(text, n.start), to);
  const range = reindent(text.slice(first.start, last.end), indent, in1);
  let max = 0;
  walk(tree, (n) => { if (n.tag === 'wf-marker') max = Math.max(max, Number(attr(n, 'n')) || 0); });
  const each = (open, close) => nodes.map((n, i) => `${in1}${open(i)}\n${in2}${one(n, in2)}\n${in1}${close}`).join('\n');
  const out = {
    row: `<wf-row>\n${in1}${range}\n${indent}</wf-row>`,
    col: `<wf-col>\n${in1}${range}\n${indent}</wf-col>`,
    card: `<wf-card title="Titre">\n${in1}${range}\n${indent}</wf-card>`,
    marker: `<wf-marker n="${max + 1}">\n${in1}${range}\n${indent}</wf-marker>`,
    columns: `<wf-columns cols="${nodes.length}">\n${nodes.map((n) => (n.tag === 'wf-col' ? `${in1}${one(n, in1)}` : `${in1}<wf-col>\n${in2}${one(n, in2)}\n${in1}</wf-col>`)).join('\n')}\n${indent}</wf-columns>`,
    tabs: `<wf-tabs>\n${each((i) => `<wf-tab label="Onglet ${i + 1}"${i ? '' : ' active'}>`, '</wf-tab>')}\n${indent}</wf-tabs>`,
    wizard: `<wf-wizard>\n${each((i) => `<wf-step label="Étape ${i + 1}">`, '</wf-step>')}\n${indent}</wf-wizard>`,
    accordion: each((i) => `<wf-accordion title="Section ${i + 1}"${i ? '' : ' open'}>`, '</wf-accordion>').replace(new RegExp(`^${in1}`, 'gm'), indent).replace(/^\s+/, ''),
    section: `<wf-accordion title="Section" open>\n${in1}${range}\n${indent}</wf-accordion>`,
    states: `<wf-states>\n${each((i) => `<wf-state label="État ${i + 1}"${i ? '' : ' active'}>`, '</wf-state>')}\n${indent}</wf-states>`,
  }[kind];
  doc.replace(first.start, last.end, out);
  state.multi = [];
  reselectAt(first.start);
  renderMulti();
  status(`${nodes.length} bloc(s) enveloppé(s) dans <wf-${{ accordion: 'accordion', section: 'accordion' }[kind] || kind}>.`, 'ok');
}

/* Repères : contours et étiquettes des rangées et colonnes dans l'aperçu */
const GUIDES_CSS = `
wf-row, wf-columns, wf-col { position: relative; }
wf-row > .wf-row { outline: 1.5px dashed #9333ea; outline-offset: 4px; min-height: 34px; }
wf-columns > .wf-columns { outline: 1.5px dashed #0284c7; outline-offset: 5px; }
wf-col { outline: 1.5px dashed #16a34a; outline-offset: 1px; min-height: 44px; }
wf-row::before, wf-columns::before, wf-col::before { position: absolute; z-index: 5; top: -13px; left: 6px; padding: 0 5px; border-radius: 3px;
  font: 600 10px/14px system-ui, sans-serif; color: #fff; pointer-events: none; white-space: nowrap; }
wf-row::before { content: "rangée"; background: #9333ea; top: -15px; }
wf-columns::before { content: "colonnes"; background: #0284c7; top: -17px; }
wf-columns[cols]::before { content: "colonnes " attr(cols); }
wf-col::before { content: "col"; background: #16a34a; }
wf-col[span]::before { content: "col ×" attr(span); }
wf-col:not(:has(> :not(.wf-col-title)))::after { content: "colonne vide : déposez un composant ici"; display: flex; align-items: center; justify-content: center;
  min-height: 44px; color: #16a34a; font: 12px system-ui, sans-serif; opacity: .8; }
wf-columns, wf-row { margin-top: 18px; }`;
function applyGuides() {
  $('#btn-guides').classList.toggle('is-active', state.guides);
  const d = frame.contentDocument;
  if (!d?.head) return;
  let st = d.getElementById('__wf-guides');
  if (state.guides && !st) { st = d.createElement('style'); st.id = '__wf-guides'; st.textContent = GUIDES_CSS; d.head.append(st); }
  if (!state.guides && st) st.remove();
  requestAnimationFrame(() => { highlight(state.selected, 'sel'); renderMulti(); });
}
$('#btn-guides').addEventListener('click', () => { state.guides = !state.guides; store.set('wf-edit-guides', state.guides); applyGuides(); });

/* Notes : même préférence que la case « Notes » de <wf-toolbar> (localStorage « wf-hide-notes », même origine que l'aperçu). */
const notesHidden = () => { try { return localStorage.getItem('wf-hide-notes') === '1'; } catch { return false; } };
function applyNotes() {
  const hide = notesHidden();
  $('#btn-notes').classList.toggle('is-active', !hide);
  $('#btn-notes').setAttribute('aria-pressed', String(!hide));
  const d = frame.contentDocument;
  if (!d?.documentElement) return;
  d.documentElement.classList.toggle('wf-hide-notes', hide);
  for (const box of d.querySelectorAll('wf-toolbar input[type=checkbox]')) box.checked = !hide;
  requestAnimationFrame(() => { highlight(state.selected, 'sel'); renderMulti(); });
}
$('#btn-notes').addEventListener('click', () => {
  const hide = !notesHidden();
  try { localStorage.setItem('wf-hide-notes', hide ? '1' : '0'); } catch { /* stockage indisponible */ }
  applyNotes();
});
// Case « Notes » cochée dans l'aperçu (wf-toolbar) : le bouton suit
addEventListener('storage', (e) => { if (e.key === 'wf-hide-notes') applyNotes(); });

/* ------------------------------------------------------------------------- */
/* Placement : avant, dedans (conteneurs), après                              */
/* ------------------------------------------------------------------------- */
const CONTAINERS = new Set(['body', 'wf-card', 'wf-col', 'wf-columns', 'wf-row', 'wf-tab', 'wf-tabs', 'wf-step', 'wf-wizard', 'wf-state', 'wf-states', 'wf-layout',
  'wf-modal', 'wf-drawer', 'wf-accordion', 'wf-device', 'wf-marker', 'wf-heading', 'wf-sidebar', 'wf-nav', 'wf-toast', 'wf-empty']);
const isContainer = (n) => !!n && n.end > n.openEnd && !n.selfClosing && (CONTAINERS.has(n.tag) || (n.tag.includes('-') && !n.tag.startsWith('wf-') && n.children.length > 0));

/** Zone de dépôt selon la position verticale du pointeur dans le bloc visé. */
function zoneFor(node, box, y) {
  const rel = (y - box.top) / (box.height || 1);
  if (isContainer(node)) return rel < 0.25 ? 'before' : rel > 0.75 ? 'after' : 'inside';
  return rel < 0.5 ? 'before' : 'after';
}

function showDrop(el, where) {
  const line = overlay('drop'), box = overlay('dropin');
  if (!el || !where) { line.style.display = 'none'; box.style.display = 'none'; return; }
  const target = el.getBoundingClientRect().height ? el : el.firstElementChild || el;
  const b = boxOf(target);
  if (where === 'inside') { line.style.display = 'none'; Object.assign(box.style, { display: 'block', ...px(b) }); return; }
  box.style.display = 'none';
  Object.assign(line.style, { display: 'block', left: `${b.left}px`, width: `${b.width}px`, top: `${where === 'after' ? b.top + b.height + 3 : b.top - 6}px` });
}

/**
 * Texte à insérer pour placer un bloc par rapport à un nœud.
 * Renvoie { pos, insert, offset } : offset = position du bloc dans le texte inséré (pour le resélectionner).
 */
function insertionFor(text, node, where, block, blockIndent = '') {
  if (where === 'inside') {
    const close = text.lastIndexOf('</', node.end - 1);
    const lineStart = text.lastIndexOf('\n', close - 1) + 1;
    const ownLine = !text.slice(lineStart, close).trim();
    const first = node.children.find((c) => c.start >= node.openEnd);
    const inner = first ? indentAt(text, first.start) : `${indentAt(text, node.start)}  `;
    const code = reindent(block, blockIndent, inner);
    return ownLine ? { pos: lineStart, insert: `${inner}${code}\n`, offset: inner.length } : { pos: close, insert: `\n${inner}${code}\n${indentAt(text, node.start)}`, offset: 1 + inner.length };
  }
  const indent = indentAt(text, node.start);
  const code = reindent(block, blockIndent, indent);
  return where === 'after' ? { pos: node.end, insert: `\n${indent}${code}`, offset: 1 + indent.length } : { pos: node.start, insert: `${code}\n${indent}`, offset: 0 };
}

/** Insère un composant (exemple de la palette) avant / dedans / après un bloc, puis le sélectionne. */
function placeBlock(example, node, where) {
  const text = doc.get();
  if (!node) { doc.insert(`${example}\n`); return; }
  const { pos, insert, offset } = insertionFor(text, node, where, example);
  doc.replace(pos, pos, insert, [pos + offset]);
  reselectAt(pos + offset);
  status('Composant ajouté.', 'ok');
}

/** Déplace un bloc existant avant / dedans / après un autre (glisser-déposer dans l'aperçu). */
function moveBlock(src, target, where) {
  if (!src || !target || src === target) return;
  if (target.start >= src.start && target.end <= src.end) { status('Impossible de déplacer un bloc à l\'intérieur de lui-même.', 'warn'); return; }
  const text = doc.get();
  // Retrait du bloc source (avec sa ligne si elle ne contient que lui)
  const lineStart = text.lastIndexOf('\n', src.start - 1) + 1;
  const from = text.slice(lineStart, src.start).trim() ? src.start : lineStart;
  const nl = text.indexOf('\n', src.end);
  const to = nl >= 0 && !text.slice(src.end, nl).trim() ? nl + 1 : src.end;
  const ins = insertionFor(text, target, where, text.slice(src.start, src.end), indentAt(text, src.start));
  let pos = ins.pos;
  if (pos > from && pos < to) return;
  if (pos >= to) pos -= to - from;
  const without = text.slice(0, from) + text.slice(to);
  const next = without.slice(0, pos) + ins.insert + without.slice(pos);
  doc.replace(0, text.length, next);
  reselectAt(pos + ins.offset);
  status('Bloc déplacé.', 'ok');
}

function reselectAt(start) {
  const n = nodeByStart(treeOf(doc.get()), start);
  if (!n) return;
  state.selected = n.start;
  renderInspector(n);
  doc.select(n.start, n.openEnd);
}
const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < frame.contentWindow.innerHeight; };

function setupFrame(w) {
  const d = w.document;
  const srcOf = (t) => (t && t.closest ? t.closest('[data-wf-src]') : null);
  const inTools = (t) => !!(t && t.closest && t.closest('#__wf-tools'));
  d.addEventListener('mousemove', (e) => { if (state.selectMode && !inTools(e.target)) highlight(srcOf(e.target)?.dataset.wfSrc, 'hover'); });
  d.addEventListener('mouseleave', () => highlight(null, 'hover'));
  d.addEventListener('click', (e) => {
    if (!state.selectMode) return;
    e.preventDefault();
    e.stopPropagation();
    const tool = e.target.closest?.('[data-wf-tool]');
    if (tool) { toolAction(tool.dataset.wfTool, Number(overlay('tools').dataset.start)); return; }
    const el = srcOf(e.target);
    if (!el) return;
    if (doc.get() !== state.previewText) { status('Aperçu en cours de mise à jour : recliquez dans un instant.', 'warn'); if (isVdoc()) appPreview(); else preview(); return; }
    const node = nodeByStart(treeOf(state.previewText), Number(el.dataset.wfSrc));
    if (node && (e.shiftKey || e.ctrlKey || e.metaKey) && state.selected != null) extendSelection(node, e.shiftKey ? 'range' : 'toggle');
    else if (node) selectNode(node, true);
  }, true);
  d.addEventListener('keydown', keyActions);
  w.addEventListener('scroll', () => { highlight(state.selected, 'sel'); renderMulti(); highlight(null, 'hover'); });

  // Déplacer un bloc : poignée ⠿ de la mini-barre, ou glisser directement un bloc sélectionné
  d.addEventListener('mousedown', (e) => {
    if (!state.selectMode || inTools(e.target)) return;
    const el = srcOf(e.target);
    if (el && Number(el.dataset.wfSrc) === state.selected) el.setAttribute('draggable', 'true');
  }, true);
  d.addEventListener('dragstart', (e) => {
    if (!state.selectMode) return;
    const handle = e.target.closest?.('[data-wf-tool="move"]');
    const el = handle ? null : srcOf(e.target);
    const start = handle ? Number(overlay('tools').dataset.start) : el ? Number(el.dataset.wfSrc) : NaN;
    if (!Number.isFinite(start) || doc.get() !== state.previewText) { e.preventDefault(); return; }
    state.moveStart = start;
    e.dataTransfer.setData('text/plain', 'wf-move');
    e.dataTransfer.effectAllowed = 'move';
    overlay('tools').style.display = 'none';
  });
  d.addEventListener('dragend', () => { state.moveStart = null; showDrop(null); d.querySelectorAll('[draggable="true"][data-wf-src]').forEach((x) => x.removeAttribute('draggable')); highlight(state.selected, 'sel'); });

  d.addEventListener('dragover', (e) => {
    if (!state.dragName && state.moveStart == null) return;
    e.preventDefault();
    const el = srcOf(e.target);
    const node = el && nodeByStart(treeOf(state.previewText), Number(el.dataset.wfSrc));
    if (!node) { showDrop(null); state.dropAt = null; return; }
    const target = el.getBoundingClientRect().height ? el : el.firstElementChild || el;
    const where = zoneFor(node, boxOf(target), e.clientY + w.scrollY);
    state.dropAt = { start: node.start, where };
    showDrop(el, where);
  });
  d.addEventListener('drop', (e) => {
    if (!state.dragName && state.moveStart == null) return;
    e.preventDefault();
    showDrop(null);
    const at = state.dropAt;
    const name = state.dragName, moving = state.moveStart;
    state.dragName = null; state.moveStart = null;
    if (!at || doc.get() !== state.previewText) return;
    const tree = treeOf(doc.get());
    const target = nodeByStart(tree, at.start);
    if (moving != null) moveBlock(nodeByStart(tree, moving), target, at.where);
    else { const m = state.registry.find((x) => x.name === name); if (m) placeBlock(m.example, target, at.where); }
  });
}

/** Boutons de la mini-barre : ouvrir le sélecteur de composants à l'endroit voulu, ou remonter au parent. */
function toolAction(tool, start) {
  const node = nodeByStart(treeOf(doc.get()), start);
  if (!node) return;
  if (tool === 'parent') {
    let p = node.parent;
    while (p && p.tag !== '#root' && !p.tag.includes('-')) p = p.parent;
    if (p && p.tag !== '#root') selectNode(p, true);
    return;
  }
  if (tool === 'move') return;
  if (['dup', 'del', 'up', 'down', 'unwrap', 'addcol'].includes(tool)) { renderInspector(node); blockAction(tool); return; }
  if (tool === 'wrap') { openWrap(); return; }
  openPicker(node, tool);
}

function selectNode(node, fromPreview) {
  state.selected = node.start;
  state.multi = [node.start];
  renderMulti();
  if (fromPreview) doc.select(node.start, node.openEnd);
  highlight(node.start, 'sel');
  renderInspector(node);
}

let selTimer = null;
function selectionChanged() {
  clearTimeout(selTimer);
  selTimer = setTimeout(() => {
    if (state.tab?.mode !== 'html') return;
    const text = ed.get();
    const node = nodeAt(treeOf(text), ed.cursor());
    if (node && node.start === state.selected && !$('#inspector').hidden) return;
    if (!state.selectMode) return; // mode interaction : pas de sélection
    state.selected = node?.start ?? null;
    state.multi = node ? [node.start] : [];
    if (text === state.previewText) renderMulti();
    if (text === state.previewText) highlight(state.selected, 'sel');
    renderInspector(node);
  }, 80);
}

$('#btn-select').addEventListener('click', (e) => {
  state.selectMode = !state.selectMode;
  e.currentTarget.classList.toggle('is-active', state.selectMode);
  highlight(null, 'hover');
  if (!state.selectMode) { // mode interaction : on efface la sélection en cours (cadre, mini-barre, inspecteur)
    state.selected = null;
    state.multi = [];
    renderMulti();
    highlight(null, 'sel');
    try { overlay('tools').style.display = 'none'; } catch { /* aperçu sans wf */ }
    renderInspector(null);
  }
  status(state.selectMode ? 'Sélection : cliquez un composant dans l\'aperçu.' : 'Mode interaction : les clics agissent dans le prototype (modales, onglets…).');
});

/* ========================================================================= */
/* Inspecteur et actions sur un bloc                                          */
/* ========================================================================= */
/** Valeurs proposées par la description d'un attribut (« info (défaut), success, warning »). */
function optionsOf(desc) {
  const head = String(desc || '').split(/[:;.]/)[0];
  const tokens = head.split(/,|\sou\s/).map((t) => t.replace(/\(défaut\)/, '').trim()).filter(Boolean);
  return tokens.length >= 2 && tokens.every((t) => /^[\w-]+$/.test(t)) ? tokens : null;
}

function renderInspector(node) {
  const box = $('#inspector');
  if (!node || !visualMode()) { box.hidden = true; delete box.dataset.start; return; }
  const meta = state.registry.find((m) => m.name === node.tag);
  const known = Object.entries(meta?.attrs || {});
  // Vocabulaire d'extension : data-wf-ext / data-wf-derived restent cachés ; data-wf-attrs = attributs d'extension (JSON)
  const extName = node.attrs.find((a) => a.name === 'data-wf-ext')?.value;
  const extra = node.attrs.filter((a) => !['data-wf-src', 'data-wf-ext', 'data-wf-derived'].includes(a.name) && !(meta?.attrs && a.name in meta.attrs))
    .map((a) => [a.name, a.name === 'data-wf-attrs' ? 'Attributs d\'extension (JSON), gardés dans le JSON sans effet sur le rendu' : '']);
  const rows = [...known, ...extra].map(([name, desc]) => {
    const a = node.attrs.find((x) => x.name === name);
    const opts = optionsOf(desc);
    const value = a?.value ?? '';
    const input = opts
      ? `<select data-attr="${esc(name)}"><option value=""></option>${opts.map((o) => `<option${o === value ? ' selected' : ''}>${esc(o)}</option>`).join('')}${value && !opts.includes(value) ? `<option selected>${esc(value)}</option>` : ''}</select>`
      : `<input type="text" data-attr="${esc(name)}" value="${esc(value)}" placeholder="${a && a.value === null ? '(présent)' : name === 'href' || name === 'src' ? 'page.html' : ''}"${name === 'href' ? ' list="ed-pages" autocomplete="off"' : name === 'src' ? ' list="ed-html" autocomplete="off"' : ''}>`;
    return `<div class="ed-attr${a ? '' : ' is-off'}"><label><input type="checkbox" data-present="${esc(name)}"${a ? ' checked' : ''}>${esc(name)}</label>${input}${desc ? `<small>${esc(desc)}</small>` : ''}</div>`;
  }).join('');
  const extDesc = extName && state.jsonPreview?.extensions?.components?.[extName]?.description;
  box.innerHTML = `<h2>Propriétés</h2><div class="ed-insp-head">${extName ? `<code>${esc(extName)}</code> <span class="ed-muted">(extension, rendu par &lt;${esc(node.tag)}&gt;)</span>${extDesc ? `<p>${esc(extDesc)}</p>` : ''}` : `<code>&lt;${esc(node.tag)}&gt;</code>${meta?.description ? `<p>${esc(meta.description)}</p>` : ''}`}</div>`
    + '<div class="ed-insp-actions"><button type="button" data-act="up" title="Monter (Alt+↑ dans l\'aperçu)">↑</button><button type="button" data-act="down" title="Descendre (Alt+↓)">↓</button>'
    + '<button type="button" data-act="dup" title="Dupliquer (Ctrl+D dans l\'aperçu)">Dupliquer</button><button type="button" data-act="del" title="Supprimer (Suppr dans l\'aperçu)">Supprimer</button>'
    + '<button type="button" data-act="card" title="Envelopper dans une carte">Carte</button><button type="button" data-act="note" title="Ajouter une annotation numérotée">① Annoter</button></div>'
    + `<div class="ed-insp-actions"><button type="button" data-act="wrap" title="Envelopper dans une rangée, des colonnes… (Maj / Ctrl+clic dans l'aperçu : plusieurs blocs)">▣ Envelopper${state.multi.length > 1 ? ` (${state.multi.length})` : ''}</button>${isContainer(node) && node.tag !== 'body' ? '<button type="button" data-act="unwrap" title="Retirer ce conteneur en gardant son contenu">⊟ Dégrouper</button>' : ''}${node.tag === 'wf-columns' ? '<button type="button" data-act="addcol">+ colonne</button>' : ''}</div>`
    + `<div class="ed-insp-actions"><span class="ed-muted">Ajouter :</span><button type="button" data-add="before">avant</button>${isContainer(node) ? '<button type="button" data-add="inside">dedans</button>' : ''}<button type="button" data-add="after">après</button></div>`
    + (rows || '<p class="ed-muted">Aucun attribut.</p>');
  box.hidden = false;
  box.dataset.start = node.start;
}

function currentNode() {
  const start = Number($('#inspector').dataset.start);
  return Number.isFinite(start) ? nodeByStart(treeOf(doc.get()), start) : null;
}

function setAttr(name, value) {
  const node = currentNode();
  if (!node) return;
  doc.replace(node.start, node.openEnd, rewriteOpenTag(doc.get(), node, name, value));
  const fresh = nodeByStart(treeOf(doc.get()), node.start);
  if (fresh) { state.selected = fresh.start; renderInspector(fresh); }
}

$('#inspector').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.present) {
    const input = $('#inspector').querySelector(`[data-attr="${CSS.escape(t.dataset.present)}"]`);
    setAttr(t.dataset.present, t.checked ? (input?.value ? input.value : null) : undefined);
  } else if (t.dataset.attr) setAttr(t.dataset.attr, t.value === '' ? null : t.value);
});
$('#inspector').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.attr) { e.preventDefault(); e.target.blur(); } });
$('#inspector').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) { if (b.dataset.act === 'wrap') openWrap(); else blockAction(b.dataset.act); }
  const add = e.target.closest('[data-add]');
  if (add) openPicker(currentNode(), add.dataset.add);
});

function keyActions(e) {
  if (!state.selectMode || state.selected == null || !visualMode()) return;
  if (e.key === 'Escape' && state.multi.length > 1) { const n = nodeByStart(treeOf(doc.get()), state.selected); if (n) selectNode(n, false); return; }
  let act = { Delete: 'del', Backspace: 'del' }[e.key];
  if (e.altKey && e.key === 'ArrowUp') act = 'up';
  if (e.altKey && e.key === 'ArrowDown') act = 'down';
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') act = 'dup';
  if (!act) return;
  e.preventDefault();
  const n = nodeByStart(treeOf(doc.get()), state.selected);
  if (n) { renderInspector(n); blockAction(act); }
}

/** Monter, descendre, dupliquer, supprimer, envelopper, annoter : réécrit le code puis resélectionne. */
function blockAction(act) {
  const node = currentNode();
  if (!node) return;
  const text = doc.get();
  const indent = indentAt(text, node.start);
  const block = text.slice(node.start, node.end);
  const siblings = node.parent.children;
  const i = siblings.indexOf(node);
  const reselect = (start) => {
    const n = nodeByStart(treeOf(doc.get()), start);
    if (n) { state.selected = n.start; renderInspector(n); doc.select(n.start, n.openEnd); }
  };
  if (act === 'unwrap') {
    if (!isContainer(node) || node.tag === 'body') return;
    const close = text.lastIndexOf('</', node.end - 1);
    const inner = text.slice(node.openEnd, close).replace(/^\s*\n/, '').replace(/\n\s*$/, '');
    const childIndent = node.children[0] ? indentAt(text, node.children[0].start) : `${indent}  `;
    const body = reindent(inner.replace(new RegExp(`^${childIndent}`), ''), childIndent, indent);
    doc.replace(node.start, node.end, body.trim() ? body : '');
    reselectAt(node.start);
    status(`<${node.tag}> retiré, contenu conservé.`, 'ok');
    return;
  }
  if (act === 'addcol' && node.tag === 'wf-columns') {
    const cols = Number(attr(node, 'cols')) || 2;
    const kids = node.children.length;
    const ins = insertionFor(text, node, 'inside', '<wf-col>\n  <wf-placeholder kind="text" lines="2"></wf-placeholder>\n</wf-col>');
    const tag = rewriteOpenTag(text, node, 'cols', String(Math.max(cols, kids + 1)));
    // De la fin vers le début : nouvelle colonne puis balise ouvrante (cols)
    doc.replace(ins.pos, ins.pos, ins.insert);
    doc.replace(node.start, node.openEnd, tag);
    reselectAt(node.start);
    status(`Colonne ajoutée (${Math.max(cols, kids + 1)} colonnes).`, 'ok');
    return;
  }
  if (act === 'up' || act === 'down') {
    const other = siblings[act === 'up' ? i - 1 : i + 1];
    if (!other) { status(act === 'up' ? 'Déjà en premier.' : 'Déjà en dernier.', 'warn'); return; }
    const [a, b] = act === 'up' ? [other, node] : [node, other];
    const between = text.slice(a.end, b.start);
    doc.replace(a.start, b.end, text.slice(b.start, b.end) + between + text.slice(a.start, a.end));
    reselect(act === 'up' ? a.start : a.start + (b.end - b.start) + between.length);
  } else if (act === 'dup') {
    doc.replace(node.end, node.end, `\n${indent}${block}`);
    reselect(node.end + 1 + indent.length);
  } else if (act === 'del') {
    const lineStart = text.lastIndexOf('\n', node.start - 1) + 1;
    const from = text.slice(lineStart, node.start).trim() ? node.start : lineStart;
    const nl = text.indexOf('\n', node.end);
    const to = nl >= 0 && !text.slice(node.end, nl).trim() ? nl + 1 : node.end;
    doc.replace(from, to, '');
    state.selected = null;
    renderInspector(null);
    highlight(null, 'sel');
  } else if (act === 'card' || act === 'note') {
    let open = '<wf-card title="Titre">', close = '</wf-card>', spec = null;
    if (act === 'note') {
      let max = 0;
      walk(treeOf(text), (n) => { if (n.tag === 'wf-marker') max = Math.max(max, Number(attr(n, 'n')) || 0); });
      open = `<wf-marker n="${max + 1}">`;
      close = '</wf-marker>';
      const label = (attr(node, 'title') || attr(node, 'label') || node.tag.replace(/^wf-/, '')).replace(/\s*[:：|]\s*$/, '');
      spec = { n: max + 1, line: `${label} | À détailler` };
    }
    const wrapped = `${open}\n${indent}  ${reindent(block, indent, `${indent}  `)}\n${indent}${close}`;
    const edits = [];
    if (spec) {
      let sp = null;
      walk(treeOf(text), (n) => { if (n.tag === 'wf-specs' && !sp) sp = n; });
      if (sp && (sp.end <= node.start || sp.start >= node.end)) {
        const closeAt = text.lastIndexOf('</wf-specs', sp.end);
        const at = text.lastIndexOf('\n', closeAt - 1) + 1;
        edits.push([at, at, `${indentAt(text, sp.start)}  ${spec.line}\n`]);
        edits.push([node.start, node.end, wrapped]);
      } else edits.push([node.start, node.end, `${wrapped}\n${indent}<wf-specs>\n${indent}  ${spec.line}\n${indent}</wf-specs>`]);
    } else edits.push([node.start, node.end, wrapped]);
    for (const [from, to, ins] of edits.sort((x, y) => y[0] - x[0])) doc.replace(from, to, ins); // de la fin vers le début
    reselect(node.start);
    if (spec) status(`Annotation ${spec.n} ajoutée : complétez sa ligne dans <wf-specs>.`, 'ok');
  }
}

/* ========================================================================= */
/* Palette de composants                                                      */
/* ========================================================================= */
const GROUPS = [
  ['Mise en page', ['wf-layout', 'wf-sidebar', 'wf-nav', 'wf-breadcrumb', 'wf-heading', 'wf-columns', 'wf-col', 'wf-row', 'wf-card', 'wf-tabs', 'wf-wizard', 'wf-accordion', 'wf-device']],
  ['Formulaires', ['wf-input', 'wf-select', 'wf-checkbox', 'wf-radio', 'wf-switch', 'wf-segmented', 'wf-button', 'wf-dropdown', 'wf-stepper']],
  ['Contenus', ['wf-table', 'wf-list', 'wf-kpi', 'wf-chart', 'wf-calendar', 'wf-badge', 'wf-avatar', 'wf-progress', 'wf-timeline', 'wf-placeholder', 'wf-empty', 'wf-icon']],
  ['Retours', ['wf-alert', 'wf-toast', 'wf-modal', 'wf-drawer', 'wf-note']],
  ['Maquettage', ['wf-marker', 'wf-specs', 'wf-states', 'wf-flow', 'wf-toolbar']],
];
const HIDDEN = new Set(['wf-define', 'wf-import', 'wf-include', 'wf-tab', 'wf-step', 'wf-state']);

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
  $('#palette').innerHTML = groups.map(([t, l]) => `<h3>${esc(t)}</h3>${l.map((m) => `<div class="ed-pal-item"><button type="button" draggable="true" data-insert="${esc(m.name)}" title="${esc(m.description)}">`
    + `&lt;${esc(m.name)}&gt;<small>${esc(m.description)}</small></button><button type="button" class="ed-peek-btn" data-peek="${esc(m.name)}" title="Aperçu du composant">👁</button></div>`).join('')}`).join('') || '<p class="ed-muted">Aucun composant.</p>';
}
$('#palette-filter').addEventListener('input', renderPalette);
const exampleFor = (m) => {
  if (state.tab?.mode !== 'json') return m.example;
  const nodes = htmlToNodes(m.example);
  return JSON.stringify(nodes.length === 1 ? nodes[0] : nodes, null, 2);
};
$('#palette').addEventListener('click', (e) => {
  const peek = e.target.closest('[data-peek]');
  if (peek) { togglePeek(peek.dataset.peek, peek); return; }
  const b = e.target.closest('[data-insert]');
  if (!b || !state.tab) return;
  const m = state.registry.find((x) => x.name === b.dataset.insert);
  const indent = indentAt(ed.get(), ed.cursor());
  ed.insert(reindent(exampleFor(m), '', indent) + (state.tab.mode === 'json' ? ',\n' : '\n') + indent);
});
$('#palette').addEventListener('dragstart', (e) => {
  const b = e.target.closest('[data-insert]');
  if (!b) return;
  state.dragName = b.dataset.insert;
  e.dataTransfer.setData('text/plain', exampleFor(state.registry.find((x) => x.name === b.dataset.insert))); // dépôt possible aussi dans le code
  e.dataTransfer.effectAllowed = 'copy';
});
$('#palette').addEventListener('dragend', () => { state.dragName = null; try { overlay('drop').style.display = 'none'; } catch { /* */ } });

/* ------------------------------------------------------------------------- */
/* Aperçu d'un composant (palette, sélecteur)                                 */
/* ------------------------------------------------------------------------- */
/** En-tête, imports et attributs <html> de la page de référence : le composant s'affiche avec les styles, thèmes et composites du projet. */
async function componentShell() {
  const ref = referencePage();
  const shell = { head: '<link rel="stylesheet" href="/__wf/lib/wf.css"><script src="/__wf/lib/wf.js" defer></script>', imports: '', dir: '', html: '' };
  if (ref) {
    const refTab = state.tabs.find((t) => t.path === ref);
    const text = refTab ? textOf(refTab) : (await api(`file?path=${encodeURIComponent(ref)}`).catch(() => ({ content: '' }))).content;
    shell.head = (text.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] || shell.head).replace(/<title>[\s\S]*?<\/title>/i, '');
    shell.imports = (text.match(/<wf-import[^>]*><\/wf-import>/g) || []).join('');
    shell.dir = dirOf(ref);
    shell.html = (text.match(/<html([^>]*)>/i)?.[1] || '').replace(/\sdata-wf-theme="[^"]*"/, '');
  }
  let theme = '';
  try { theme = frame.contentDocument.documentElement.dataset.wfTheme || ''; } catch { /* */ }
  return { ...shell, theme };
}

async function renderComponentPreview(box, meta) {
  if (!meta) { box.innerHTML = ''; return; }
  const sh = await componentShell();
  const doc = `<!doctype html><html${sh.html}${sh.theme ? ` data-wf-theme="${esc(sh.theme)}"` : ''}><head><base href="${location.origin}/${sh.dir}">${sh.head}`
    + '<style>html,body{margin:0}body{padding:16px;max-width:none}wf-toolbar{display:none!important}</style></head>'
    + `<body>${sh.imports}${meta.example}</body></html>`;
  box.innerHTML = `<iframe class="ed-peek-frame" title="Aperçu de ${esc(meta.name)}"></iframe>`;
  const f = box.firstElementChild;
  f.addEventListener('load', async () => {
    try {
      await f.contentWindow.WF?.ready?.();
      await new Promise((r) => setTimeout(r, 60));
      f.style.height = `${Math.min(440, Math.max(60, f.contentDocument.documentElement.scrollHeight))}px`;
    } catch { /* */ }
  });
  f.srcdoc = doc;
}

function togglePeek(name, anchorEl) {
  const peek = $('#peek');
  if (!peek.hidden && peek.dataset.name === name) { peek.hidden = true; return; }
  const m = state.registry.find((x) => x.name === name);
  if (!m) return;
  peek.dataset.name = name;
  peek.innerHTML = `<header><code>&lt;${esc(m.name)}&gt;</code><button type="button" data-peek-close title="Fermer (Échap)">×</button></header>`
    + `<p>${esc(m.description)}</p><div class="ed-peek-box"></div><pre>${esc(m.example)}</pre>`
    + '<menu><button type="button" data-peek-insert class="ed-primary">Insérer au curseur</button><button type="button" data-peek-copy>Copier le code</button></menu>';
  peek.hidden = false;
  const r = anchorEl.getBoundingClientRect(), side = $('.ed-side').getBoundingClientRect();
  peek.style.left = `${side.right + 8}px`;
  peek.style.top = `${Math.max(56, Math.min(r.top - 20, innerHeight - 520))}px`;
  renderComponentPreview(peek.querySelector('.ed-peek-box'), m);
}
$('#peek').addEventListener('click', async (e) => {
  const name = $('#peek').dataset.name;
  const m = state.registry.find((x) => x.name === name);
  if (e.target.closest('[data-peek-close]')) $('#peek').hidden = true;
  else if (e.target.closest('[data-peek-insert]') && m && state.tab) { const indent = indentAt(ed.get(), ed.cursor()); ed.insert(reindent(exampleFor(m), '', indent) + (state.tab.mode === 'json' ? ',\n' : '\n') + indent); }
  else if (e.target.closest('[data-peek-copy]') && m) { try { await navigator.clipboard.writeText(exampleFor(m)); status('Code copié.', 'ok'); } catch { status('Copie impossible.', 'warn'); } }
});
addEventListener('mousedown', (e) => { if (!$('#peek').hidden && !e.target.closest('#peek, [data-peek]')) $('#peek').hidden = true; });

/* Sélecteur de composants : « + avant / dedans / après » à un endroit précis */
const WHERE = { before: 'avant', inside: 'à la fin de', after: 'après' };
let pick = null;
function openPicker(node, where) {
  if (!node || !visualMode()) return;
  pick = { start: node.start, where, items: [], index: 0 };
  $('#pick-title').textContent = `Ajouter ${WHERE[where]} <${node.tag}>`;
  $('#pick-filter').value = '';
  renderPicker();
  $('#dlg-pick').showModal();
  $('#pick-filter').focus();
}
function renderPicker() {
  const q = $('#pick-filter').value.trim().toLowerCase();
  pick.items = state.registry.filter((m) => m.example && !HIDDEN.has(m.name) && (!q || m.name.includes(q) || (m.description || '').toLowerCase().includes(q)));
  pick.index = Math.min(pick.index, Math.max(0, pick.items.length - 1));
  $('#pick-list').innerHTML = pick.items.map((m, i) => `<li><button type="button" data-pick="${i}" class="${i === pick.index ? 'is-active' : ''}">&lt;${esc(m.name)}&gt;<small>${esc(m.description)}</small></button></li>`).join('')
    || '<li class="ed-muted">Aucun composant.</li>';
  schedulePickPreview();
}
let pickTimer = null;
function schedulePickPreview() {
  clearTimeout(pickTimer);
  pickTimer = setTimeout(() => renderComponentPreview($('#pick-preview'), pick?.items[pick.index]), 150);
}
function choosePick(i) {
  const m = pick?.items[i];
  if (!m) return;
  $('#dlg-pick').close();
  placeBlock(m.example, nodeByStart(treeOf(doc.get()), pick.start), pick.where);
}
$('#pick-filter').addEventListener('input', () => { pick.index = 0; renderPicker(); });
$('#pick-filter').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    pick.index = Math.max(0, Math.min(pick.items.length - 1, pick.index + (e.key === 'ArrowDown' ? 1 : -1)));
    $('#pick-list').querySelectorAll('[data-pick]').forEach((b, i) => b.classList.toggle('is-active', i === pick.index));
    $('#pick-list .is-active')?.scrollIntoView({ block: 'nearest' });
    schedulePickPreview();
  } else if (e.key === 'Enter') { e.preventDefault(); choosePick(pick.index); }
});
$('#pick-list').addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) choosePick(Number(b.dataset.pick)); });
$('#pick-list').addEventListener('mouseover', (e) => {
  const b = e.target.closest('[data-pick]');
  if (!b || Number(b.dataset.pick) === pick.index) return;
  pick.index = Number(b.dataset.pick);
  $('#pick-list').querySelectorAll('[data-pick]').forEach((x, i) => x.classList.toggle('is-active', i === pick.index));
  schedulePickPreview();
});

/* ------------------------------------------------------------------------- */
/* Panneaux : redimensionner, masquer, afficher (mémorisé)                    */
/* ------------------------------------------------------------------------- */
const LAYOUT_KEY = 'wf-edit-layout';
const layout = { side: 250, ratio: 0.5, hidden: { side: false, code: false, preview: false }, ...(store.get(LAYOUT_KEY) || {}) };
function applyLayout() {
  const b = document.body.style, h = layout.hidden;
  if (h.code && h.preview) h.preview = false; // au moins une zone de travail
  b.setProperty('--side-w', h.side ? '0px' : `${layout.side}px`);
  b.setProperty('--g1', h.side ? '0px' : '5px');
  // Zone seule : 1fr (une somme de fractions inférieure à 1 ne remplirait pas la largeur)
  b.setProperty('--code-fr', h.code ? '0fr' : h.preview ? '1fr' : `${layout.ratio}fr`);
  b.setProperty('--prev-fr', h.preview ? '0fr' : h.code ? '1fr' : `${1 - layout.ratio}fr`);
  b.setProperty('--g2', h.code || h.preview ? '0px' : '5px');
  for (const k of ['side', 'code', 'preview']) {
    document.body.classList.toggle(`no-${k}`, !!h[k]);
    document.querySelector(`[data-panel="${k}"]`)?.classList.toggle('is-active', !h[k]);
  }
  store.set(LAYOUT_KEY, layout);
}
document.querySelectorAll('[data-panel]').forEach((b) => b.addEventListener('click', () => { layout.hidden[b.dataset.panel] = !layout.hidden[b.dataset.panel]; applyLayout(); }));
function dragGutter(id, onMove) {
  const g = $(id);
  g.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    g.setPointerCapture(e.pointerId);
    document.body.classList.add('is-resizing');
    const move = (ev) => onMove(ev);
    const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); document.body.classList.remove('is-resizing'); applyLayout(); };
    g.addEventListener('pointermove', move);
    g.addEventListener('pointerup', up);
  });
  g.addEventListener('dblclick', () => { Object.assign(layout, { side: 250, ratio: 0.5 }); applyLayout(); });
}
dragGutter('#g1', (e) => { layout.side = Math.max(170, Math.min(560, e.clientX)); applyLayout(); });
dragGutter('#g2', (e) => {
  const code = $('.ed-code').getBoundingClientRect(), prev = $('.ed-preview').getBoundingClientRect();
  layout.ratio = Math.max(0.15, Math.min(0.85, (e.clientX - code.left) / (prev.right - code.left)));
  applyLayout();
});
applyLayout();

/** HTML d'un écran → contenu JSON (nœuds, chaînes HTML et textes conservés ; nombres entiers ou décimaux convertis). */
function htmlToContent(htmlText) {
  const tpl = document.createElement('template');
  tpl.innerHTML = htmlText;
  const value = (v) => (v === '' ? true : /^-?\d+(\.\d+)?$/.test(v) && String(Number(v)) === v ? Number(v) : v);
  const conv = (n) => {
    if (n.nodeType === 3) { const t = n.textContent.trim(); return t || null; }
    if (n.nodeType !== 1) return null;
    const tag = n.localName;
    if (!tag.includes('-')) return tag === 'span' && n.getAttribute('slot') && n.attributes.length === 1 ? n.innerHTML.trim() : n.outerHTML;
    // Vocabulaire d'extension : composant d'extension (data-wf-ext) et attributs d'extension (data-wf-attrs) retrouvés
    const [key, body] = restoreNode(tag, [...n.attributes].filter((a) => a.name !== 'slot' && a.name !== 'data-wf-src').map((a) => [a.name, a.value]), value, state.jsonPreview?.extensions);
    const content = [], slots = {};
    for (const c of n.childNodes) {
      const v = conv(c);
      if (v == null) continue;
      const slot = c.nodeType === 1 && c.getAttribute('slot');
      if (slot) (slots[slot] ||= []).push(v); else content.push(v);
    }
    if (content.length) body.content = content.length === 1 && typeof content[0] === 'string' ? content[0] : content;
    if (Object.keys(slots).length) body.slots = slots;
    return { [key]: Object.keys(body).length ? body : null };
  };
  return [...tpl.content.childNodes].map(conv).filter((v) => v != null);
}

/** Nœuds d'origine retrouvés par leur forme convertie : on les garde tels quels (style du JSON préservé). */
const nodeKey = (n) => JSON.stringify(n);
const childLists = (n) => {
  if (!n || typeof n !== 'object' || Array.isArray(n)) return [];
  const b = Object.values(n)[0];
  if (!b || typeof b !== 'object' || Array.isArray(b)) return Array.isArray(b) ? [['content', b]] : [];
  return [['content', b.content], ...Object.entries(b.slots || {}).map(([k, v]) => [`slots.${k}`, v])].filter(([, v]) => v != null);
};
function buildReuse(converted, original, map = new Map()) {
  const a = Array.isArray(converted) ? converted : [converted], b = Array.isArray(original) ? original : [original];
  if (a.length !== b.length) return map;
  a.forEach((n, i) => {
    if (n && typeof n === 'object') map.set(nodeKey(n), b[i]);
    const ca = new Map(childLists(n)), cb = new Map(childLists(b[i]));
    for (const [k, v] of ca) if (cb.has(k)) buildReuse(v, cb.get(k), map);
  });
  return map;
}
function reuseNodes(list, map) {
  return list.map((n) => {
    if (!n || typeof n !== 'object') return n;
    if (map.has(nodeKey(n))) return map.get(nodeKey(n));
    const body = Object.values(n)[0];
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      if (Array.isArray(body.content)) body.content = reuseNodes(body.content, map);
      for (const k of Object.keys(body.slots || {})) body.slots[k] = reuseNodes(body.slots[k], map);
    }
    return n;
  });
}

/** Écrit dans le JSON le contenu de l'écran modifié visuellement, puis relance l'aperçu. */
function flushVdoc(v) {
  if (v !== state.vdoc || !isVdoc()) return;
  let spec;
  try { spec = JSON.parse(ed.get()); } catch (e) { status(`JSON invalide : corrigez-le avant d'éditer visuellement (${e.message}).`, 'error'); return; }
  const screen = spec.screens?.[v.index];
  if (!screen || screen.file !== v.file) { status(`Écran ${v.file} introuvable dans le JSON : rafraîchissez l'aperçu.`, 'error'); return; }
  screen.content = reuseNodes(htmlToContent(v.text), v.reuse);
  ed.setText(`${JSON.stringify(spec, null, 2)}\n`);
  changed();
  clearTimeout(appTimer);
  appPreview();
}

/** Chemin (indices des enfants) d'un nœud de l'arbre HTML, pour retrouver la sélection après régénération. */
const pathOf = (tree, start) => { const n = nodeByStart(tree, start); const out = []; for (let x = n; x && x.parent; x = x.parent) out.unshift(x.parent.children.indexOf(x)); return n ? out : null; };
const nodeByPath = (tree, path) => path?.reduce((n, i) => n?.children[i], tree) || null;

/** Exemple HTML → nœuds du format JSON de wf ({ "card": { attributs, content, slots } }). */
function htmlToNodes(htmlText) {
  const tpl = document.createElement('template');
  tpl.innerHTML = htmlText;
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

/* ========================================================================= */
/* Nouvel écran                                                               */
/* ========================================================================= */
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
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ecran';

$('#btn-new').addEventListener('click', () => {
  const f = $('#form-new');
  f.reset();
  delete f.file.dataset.touched;
  const tab = state.tab;
  $('#new-hint').textContent = tab?.mode === 'yaml' ? 'Fichier YAML ouvert : l\'écran sera créé comme page HTML ; ajoutez-le au YAML à la main.'
    : tab?.mode === 'json' && isApp(tab.path) ? 'L\'écran sera ajouté au JSON ouvert (aperçu immédiat ; Ctrl+S pour générer la page).'
      : `La page reprend l'en-tête, les imports et le layout de ${referencePage() || 'un modèle par défaut'}.`;
  $('#dlg-new').showModal();
});
$('#form-new').title.addEventListener('input', (e) => { const file = $('#form-new').file; if (!file.dataset.touched) file.value = `${slug(e.target.value)}.html`; });
$('#form-new').file.addEventListener('input', (e) => { e.target.dataset.touched = '1'; });
$('#dlg-new').addEventListener('close', async () => {
  if ($('#dlg-new').returnValue !== 'ok') return;
  const f = $('#form-new');
  try { await createScreen(f.title.value.trim(), f.file.value.trim(), f.template.value); } catch (e) { status(`Création impossible : ${e.message}`, 'error'); }
});

/* Nouveau fichier : page, fragment, CSS, JS, application JSON / YAML, Markdown, dans le dossier choisi. */
const FILE_KINDS = {
  page: { ext: '.html', name: 'nouvelle-page' },
  fragment: { ext: '.html', name: 'composants', hint: 'À charger dans les pages avec <wf-import src="…">.',
    content: () => `<!--\n  Composites du projet : à importer avec <wf-import src="composants.html"></wf-import>.\n  Un gabarit, des {{paramètres}} et des <wf-slot>.\n-->\n\n<wf-define name="app-encart" params="titre" description="Encart titré.">\n  <template>\n    <wf-card title="{{titre}}">\n      <wf-slot></wf-slot>\n    </wf-card>\n  </template>\n</wf-define>\n` },
  css: { ext: '.css', name: 'theme', hint: 'À référencer avec <link rel="stylesheet"> après wf.css.',
    content: () => `/* Styles du projet : redéfinir les variables --wf-* (voir lib/wf.css). */\n:root {\n  /* --wf-accent: #2563eb; */\n}\n` },
  js: { ext: '.js', name: 'app', hint: 'À charger avec <script defer> après wf.js.',
    content: () => `// Composants du projet : WF.define('app-xxx', { description, attrs, example, render }).\nWF.define('app-exemple', {\n  description: 'Exemple de composant de projet.',\n  attrs: { label: 'Libellé' },\n  example: '<app-exemple label="Bonjour"></app-exemple>',\n  render: (el) => \`<wf-card title="\${WF.esc(el.attr('label', 'Exemple'))}">\${el.content}</wf-card>\`,\n});\n` },
  json: { ext: '.json', name: 'app', hint: 'Application décrite en JSON : Ctrl+S génère les pages.',
    content: () => `${JSON.stringify({ app: { name: 'Mon application', lib: 'cdn', theme: 'sketch' }, screens: [{ file: 'index.html', title: 'Accueil', icon: 'home', content: [{ heading: { title: 'Accueil' } }] }] }, null, 2)}\n` },
  yaml: { ext: '.yaml', name: 'app', hint: 'Application décrite en YAML : Ctrl+S génère les pages.',
    content: () => `app:\n  name: Mon application\n  lib: cdn\n  theme: sketch\nscreens:\n  - file: index.html\n    title: Accueil\n    icon: home\n    content:\n      - heading: { title: Accueil }\n` },
  md: { ext: '.md', name: 'notes', content: () => '# Notes\n\n' },
};

function openNewFile({ dir = null, kind = 'page' } = {}) {
  const f = $('#form-file');
  f.reset();
  const cur = dir ?? (state.tab ? parentOf(state.tab.path) : '');
  f.dir.innerHTML = ['', ...state.dirs].map((d) => `<option value="${esc(d)}"${d === cur ? ' selected' : ''}>${esc(d ? `${d}/` : './ (racine)')}</option>`).join('');
  f.kind.value = kind;
  delete f.name.dataset.touched;
  syncNewFile();
  $('#dlg-file').showModal();
}
function syncNewFile() {
  const f = $('#form-file'), k = FILE_KINDS[f.kind.value];
  for (const el of f.querySelectorAll('.ed-page-only')) el.hidden = f.kind.value !== 'page';
  f.title.required = f.kind.value === 'page';
  if (!f.name.dataset.touched) f.name.value = `${f.kind.value === 'page' && f.title.value.trim() ? slug(f.title.value) : k.name}${k.ext}`;
  $('#file-hint').textContent = f.kind.value === 'page' ? 'La page reprend l\'en-tête et le layout d\'une page du même dossier, sinon un modèle par défaut (CDN).' : k.hint || '';
}
$('#btn-new-file').addEventListener('click', (e) => { e.stopPropagation(); openNewFile(); });
$('#btn-new-dir').addEventListener('click', (e) => { e.stopPropagation(); newFolder(''); });
$('#form-file').kind.addEventListener('change', syncNewFile);
$('#form-file').title.addEventListener('input', syncNewFile);
$('#form-file').name.addEventListener('input', (e) => { e.target.dataset.touched = '1'; });
$('#dlg-file').addEventListener('close', async () => {
  if ($('#dlg-file').returnValue !== 'ok') return;
  const f = $('#form-file'), k = FILE_KINDS[f.kind.value], dir = f.dir.value;
  let name = f.name.value.trim().replace(/^\/+/, '');
  if (!/^[\w\- ./]+$/.test(name) || name.includes('..')) { status(`Nom de fichier invalide : ${name}`, 'error'); return; }
  if (!/\.[a-z]+$/i.test(name)) name += k.ext;
  try {
    if (f.kind.value === 'page') { await createScreen(f.title.value.trim() || name.replace(/\.html$/, ''), name, f.template.value, dir); return; }
    const path = dir ? `${dir}/${name}` : name;
    if (state.files.some((x) => x.path === path) && !confirm(`${path} existe déjà : le remplacer ?`)) return;
    state.savedAt.set(path, Date.now());
    await api(`file?path=${encodeURIComponent(path)}`, { method: 'PUT', body: k.content() });
    await refreshFiles();
    await openFile(path);
    status(`Fichier créé : ${path}`, 'ok');
  } catch (err) { status(`Création impossible : ${err.message}`, 'error'); }
});

function referencePage() {
  if (state.tab?.mode === 'html' && isPage(ed.get())) return state.tab.path;
  return state.lastPage || state.files.find((x) => x.page && !x.generated)?.path || state.files.find((x) => x.page)?.path || null;
}

async function createScreen(title, file, tpl, dir = null) {
  const content = TEMPLATES[tpl](esc(title));
  if (dir === null && state.tab?.mode === 'json' && isApp(state.tab.path)) { // ajout au JSON ouvert
    const spec = JSON.parse(ed.get());
    (spec.screens ||= []).push({ file, title, icon: 'file', content: htmlToNodes(content) });
    ed.setText(`${JSON.stringify(spec, null, 2)}\n`);
    changed();
    setTimeout(() => { $('#screen').value = file; showAppScreen(); }, 1200);
    status(`Écran « ${title} » ajouté au JSON : Ctrl+S pour générer la page.`, 'ok');
    return;
  }
  // Page de référence (en-tête, imports, layout) : dans le dossier imposé s'il y en a une, sinon modèle CDN
  const inDir = dir === null ? null : state.files.filter((x) => x.page && dirOf(x.path) === (dir ? `${dir}/` : ''));
  const refPath = dir === null ? referencePage() : (inDir.find((x) => !x.generated) || inDir[0])?.path || null;
  const target = dir !== null ? (dir ? `${dir}/${file}` : file) : refPath ? dirOf(refPath) + file : file;
  if (state.files.some((x) => x.path === target) && !confirm(`${target} existe déjà : le remplacer ?`)) return;
  let page;
  if (refPath) {
    const refTab = state.tabs.find((t) => t.path === refPath);
    const ref = refTab ? textOf(refTab) : (await api(`file?path=${encodeURIComponent(refPath)}`)).content;
    const head = (ref.match(/^[\s\S]*?<body[^>]*>/i) || [''])[0].replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`).replace(/<!--\s*Généré par wf[\s\S]*?-->\n?/, '');
    const imports = (ref.match(/^\s*<wf-import[^>]*><\/wf-import>\s*$/gm) || []).join('\n');
    const shell = ref.match(/<((?:app|x|[a-z]+)-[\w-]+)\s+active="[^"]*"/);
    const toolbar = (ref.match(/^\s*<wf-toolbar[^>]*><\/wf-toolbar>\s*$/m) || [''])[0];
    const inner = content.split('\n').map((l) => `    ${l}`).join('\n');
    page = `${head}\n${imports ? `${imports}\n\n` : ''}${shell ? `  <${shell[1]} active="${esc(title)}">\n${inner}\n  </${shell[1]}>` : inner.replace(/^ {2}/gm, '')}\n${toolbar ? `\n${toolbar}\n` : ''}</body>\n</html>\n`;
  } else {
    // wf du projet s'il en contient une copie (lib/wf.js), sinon le CDN de la version en cours
    const local = state.files.find((x) => /(^|\/)wf\.js$/.test(x.path) && state.files.some((y) => y.path === x.path.replace(/js$/, 'css')));
    const lib = local ? relPath(dirOf(target), dirOf(local.path)) : `https://cdn.jsdelivr.net/gh/ismomh/wf@${state.version}/lib/`;
    page = `<!doctype html>\n<html lang="fr" data-wf-theme="sketch">\n<head>\n  <meta charset="utf-8">\n  <title>${esc(title)}</title>
  <link rel="stylesheet" href="${lib}wf.css">\n  <script src="${lib}wf.js" defer></script>\n</head>\n<body>\n${content}\n\n<wf-toolbar></wf-toolbar>\n</body>\n</html>\n`;
  }
  state.savedAt.set(target, Date.now());
  await api(`file?path=${encodeURIComponent(target)}`, { method: 'PUT', body: page });
  await refreshFiles();
  await openFile(target);
  status(`Écran créé : ${target}${refPath ? ` (d'après ${refPath})` : ''}`, 'ok');
}

/* ========================================================================= */
/* Export et partage                                                          */
/* ========================================================================= */
const currentPage = () => (state.tab && isApp(state.tab.path) ? `${dirOf(state.tab.path)}${$('#screen').value}` : state.lastPage);

// Résultat dans le bandeau (il reste affiché ; la ligne d'état est réécrite à chaque rafraîchissement de l'aperçu)
const showLog = (log) => { const w = open('', '_blank'); if (w) { w.document.title = 'Journal de l\'export'; w.document.body.innerHTML = `<pre style="white-space:pre-wrap;font:13px ui-monospace,monospace">${esc(log || '(vide)')}</pre>`; } };
$('#export').addEventListener('change', async (e) => {
  const sel = e.target, kind = sel.value;
  sel.value = '';
  const page = currentPage();
  if (!kind) return;
  if (!page) { setBanner('Export : ouvrez d\'abord une page HTML (ou un app.json et choisissez un écran).', [['Fermer', () => setBanner('')]]); return; }
  if (isDirty(state.tab)) await save();
  sel.disabled = true;
  setBanner(`Export ${kind === 'single' ? 'du PDF unique' : `${kind.toUpperCase()} de ${page}`} en cours… (lancement du navigateur, quelques secondes)`);
  status('Export en cours…');
  try {
    const dir = dirOf(page);
    const opts = kind === 'single' ? { pages: [dir || '.'], format: 'pdf', single: true, name: dir.replace(/\/$/, '').split('/').pop() || state.project } : { pages: [page], format: kind };
    const r = await api('export', { method: 'POST', body: JSON.stringify(opts) });
    const files = r.files || [];
    if (!files.length) {
      setBanner(`Export terminé sans fichier reconnu : ${r.log.split('\n').filter(Boolean).pop() || '?'} (dossier : ${r.dir || 'export'})`, [['Journal', () => showLog(r.log)], ['Fermer', () => setBanner('')]]);
    } else {
      setBanner(`Exporté${r.code === 1 ? ' avec avertissements' : ''} : ${files.join(', ')} — dans ${r.dir || 'export/'}`, [
        ...files.slice(0, 3).map((f) => [`Ouvrir ${f.split('/').pop()}`, () => open(`/${f}`, '_blank')]),
        ...(r.code === 1 ? [['Journal', () => showLog(r.log)]] : []),
        ['Fermer', () => setBanner('')],
      ]);
    }
    status(`Exporté : ${files.join(', ') || 'voir le bandeau'}`, r.code === 1 || !files.length ? 'warn' : 'ok');
  } catch (err) {
    const lines = err.message.split('\n').map((l) => l.replace(/^[✗!]\s*/, '').trim()).filter(Boolean);
    const main = lines.find((l) => /navigateur|Playwright/i.test(l)) || lines.pop() || err.message;
    status(`Export impossible : ${main}`, 'error');
    if (/navigateur|Playwright/i.test(main)) {
      const cmd = /Playwright est introuvable/.test(main) ? 'npm install -g github:ismomh/wf' : 'npx playwright install chromium';
      setBanner(`Export impossible : ${main}. L'export a besoin d'un navigateur Chromium : installez Google Chrome ou Microsoft Edge (détectés automatiquement), ou lancez « ${cmd} » puis réessayez.`, [
        ['Copier la commande', async () => { try { await navigator.clipboard.writeText(cmd); status('Commande copiée.', 'ok'); } catch { status(cmd); } }],
        ['Journal', () => showLog(err.message)],
        ['Fermer', () => setBanner('')],
      ]);
    } else setBanner(`Export impossible : ${main}`, [['Journal', () => showLog(err.message)], ['Fermer', () => setBanner('')]]);
  } finally { sel.disabled = false; }
});

$('#btn-share').addEventListener('click', async () => {
  try {
    const r = await api(`share?page=${encodeURIComponent(currentPage() || '')}`, { method: 'POST' });
    $('#share-body').innerHTML = r.url
      ? `${r.svg || ''}<p>Scannez le code avec un téléphone connecté au même réseau, ou ouvrez :</p><code>${esc(r.url)}</code>`
        + '<p class="ed-muted">Lecture seule : tout appareil du réseau qui connaît ce lien voit les fichiers du projet, jusqu\'à « Arrêter le partage » ou la fermeture de wf edit. Rechargez la page sur le téléphone après un enregistrement.</p>'
      : '<p>Aucune adresse de réseau local détectée sur cette machine.</p>';
    $('#dlg-share').showModal();
  } catch (e) { status(`Partage impossible : ${e.message}`, 'error'); }
});
$('#btn-share-stop').addEventListener('click', async () => { await api('share?stop=1', { method: 'POST' }); $('#dlg-share').close(); status('Partage arrêté.', 'ok'); });

/* ========================================================================= */
/* Démarrage et raccourcis                                                    */
/* ========================================================================= */
$('#btn-save').addEventListener('click', save);
$('#btn-refresh').addEventListener('click', () => (state.tab?.mode === 'html' && isPage(ed.get()) ? preview() : isApp(state.tab?.path) ? appPreview() : previewFile()));
addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  else if (mod && e.key === 'Enter') { e.preventDefault(); $('#btn-refresh').click(); }
  else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#search').focus(); }
  else if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#palette-filter').focus(); }
  else if (e.key === 'F8') { e.preventDefault(); ed.nextProblem(); }
  else if (mod && !e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); layout.hidden.side = !layout.hidden.side; applyLayout(); }
  else if (e.key === 'Escape' && !$('#peek').hidden) $('#peek').hidden = true;
});
addEventListener('beforeunload', (e) => { if (state.tabs.some(isDirty)) { e.preventDefault(); e.returnValue = ''; } });

(async () => {
  ed = await createEditor($('#editor'));
  window.wfEdit = { state, ed, openFile }; // poignée de débogage (et pour les tests de bout en bout)
  try {
    const info = await refreshFiles();
    watchDisk();
    const wanted = decodeURIComponent(location.hash.slice(1));
    const first = state.files.find((f) => f.path === wanted) || state.files.find((f) => f.path === 'index.html')
      || state.files.find((f) => f.page && !f.generated) || state.files.find((f) => isApp(f.path)) || state.files[0];
    if (first) await openFile(first.path);
    else status('Dossier vide : « + Nouvel écran » pour commencer.', 'warn');
    if (!info.codemirror) status('CodeMirror absent : éditeur simple (npm install codemirror pour la coloration et la complétion).', 'warn');
  } catch (e) { status(`Connexion au serveur impossible : ${e.message}`, 'error'); }
})();
