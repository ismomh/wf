/*! wf.js v0.11.0 — Wireframe Web Components (vanilla JS, light DOM) — MIT */
(() => {
  'use strict';
  const WF = (window.WF = window.WF || {});
  WF.version = '0.11.0';
  WF.registry = new Map();
  WF.themes = ['sketch', 'clean'];

  /* ------------------------------------------------------------------ */
  /* Utilitaires                                                         */
  /* ------------------------------------------------------------------ */
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ESC[c]);
  /* Échappement dans les listes et contenus : \| = barre verticale, \@ = arobase, \* = astérisque (sans effet de marque). */
  const unesc = (s) => String(s ?? '').replace(/\\([|@*])/g, '$1');
  /* Idem pour un contenu HTML : les balises restent intactes (\| dans un attribut d'un composant imbriqué reste échappé pour lui). */
  const unescHtml = (s) => String(s ?? '').replace(/<[^>]*>|\\([|@*])/g, (m, c) => c ?? m);
  /* Découpe sur les | non échappés ; \| devient |, \@ et \* restent échappés pour WF.item(). */
  const list = (s) => String(s ?? '').split(/(?<!\\)\|/).map((x) => x.trim().replace(/\\\|/g, '|')).filter(Boolean);
  /** "*Libellé@lien" → { label, href, active } ; \@ et \* restent du texte. */
  const item = (raw) => {
    let s = String(raw), active = false;
    if (s.startsWith('*')) { active = true; s = s.slice(1); }
    let i = s.length - 1;
    while (i > 0 && !(s[i] === '@' && s[i - 1] !== '\\')) i--;
    return i > 0
      ? { label: unesc(s.slice(0, i).trim()), href: unesc(s.slice(i + 1).trim()), active }
      : { label: unesc(s.trim()), href: null, active };
  };
  let uidN = 0;
  const uid = () => `wf-${++uidN}`;
  Object.assign(WF, { esc, unesc, list, item, uid });

  /* Sérialise le contenu d'origine d'un nœud (et non son rendu) : un composant
     déjà rendu est ré-émis avec sa source, ce qui permet d'imbriquer librement. */
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
  const RAW = new Set(['script', 'style', 'template', 'textarea']);
  function source(node) {
    switch (node.nodeType) {
      case 3: return esc(node.textContent);
      case 8: return `<!--${node.data}-->`;
      case 1: {
        const tag = node.localName;
        if (RAW.has(tag)) return node.outerHTML;
        const attrs = [...node.attributes].map((a) => ` ${a.name}="${esc(a.value)}"`).join('');
        if (VOID.has(tag)) return `<${tag}${attrs}>`;
        const inner = node._wfSrc !== undefined ? node._wfSrc : childrenSource(node);
        return `<${tag}${attrs}>${inner}</${tag}>`;
      }
      default: return '';
    }
  }
  const childrenSource = (el) => [...el.childNodes].map(source).join('');
  const stripSlot = (html) => html.replace(/^(<[^>]*?)\s+slot="[^"]*"/, '$1');
  WF.source = source;

  /* Découpe "a | b | <x y='1|2'> " sur les | hors balises et non échappés (\| reste dans la cellule) */
  function splitCells(line) {
    const out = []; let cur = '', inTag = false, q = null;
    for (const ch of line) {
      if (inTag) { if (q) { if (ch === q) q = null; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '>') inTag = false; }
      else if (ch === '<') inTag = true;
      else if (ch === '|') {
        if (cur.endsWith('\\')) { cur = cur.slice(0, -1) + '|'; continue; } // \| = barre verticale dans la cellule
        out.push(cur.trim()); cur = ''; continue;
      }
      cur += ch;
    }
    out.push(cur.trim());
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Thème & notes (préférence du lecteur, mémorisée si possible)        */
  /* ------------------------------------------------------------------ */
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* indisponible */ } },
  };
  WF.setTheme = (t) => { document.documentElement.dataset.wfTheme = t; store.set('wf-theme', t); };
  WF.toggleNotes = (hide) => { document.documentElement.classList.toggle('wf-hide-notes', hide); store.set('wf-hide-notes', hide ? '1' : '0'); };
  if (store.get('wf-theme')) document.documentElement.dataset.wfTheme = store.get('wf-theme');
  // Thèmes du projet, déclarés sur la page : <html data-wf-themes="marque|sketch marque">.
  // Ils s'ajoutent à sketch et clean (sélecteur de <wf-toolbar>). « sketch marque » = sketch + surcharges de marque.
  for (const t of list(document.documentElement.dataset.wfThemes)) if (!WF.themes.includes(t)) WF.themes.push(t);
  if (store.get('wf-hide-notes') === '1') document.documentElement.classList.add('wf-hide-notes');

  /* ------------------------------------------------------------------ */
  /* Icônes (SVG inline, extensible : WF.icons.nom = '<path .../>')      */
  /* ------------------------------------------------------------------ */
  WF.icons = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="m5 12 5 5L20 7"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    home: '<path d="M3 11 12 4l9 7v9H3z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    download: '<path d="M12 4v12m-5-5 5 5 5-5M4 20h16"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
    building: '<rect x="4" y="3" width="16" height="18"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3"/>',
    'arrow-right': '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    'arrow-left': '<path d="M19 12H5m6-6-6 6 6 6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    warning: '<path d="M12 3 2 21h20zM12 10v5M12 18v.5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/>',
    play: '<path d="M7 4v16l13-8z"/>',
    'map-pin': '<path d="M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-right': '<path d="m9 6 6 6-6 6"/>',
    inbox: '<path d="M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c2.4.6 4 2.3 4 5.4"/>',
    file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>',
    folder: '<path d="M3 6h7l2 2h9v11H3z"/>',
    upload: '<path d="M12 20V8m-5 5 5-5 5 5M4 4h16"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    star: '<path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4l-5.5 2.9 1-6.2L3 9.7l6.2-.9z"/>',
    phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M5 16H3V3h13v2"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>',
    flow: '<rect x="2" y="4" width="7" height="6" rx="1"/><rect x="15" y="14" width="7" height="6" rx="1"/><path d="M9 7h3a2 2 0 0 1 2 2v6a2 2 0 0 0 2 2"/>',
    logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
    'list-check': '<path d="M10 6h10M10 12h10M10 18h10M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5L7.5 17"/>',
    box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
    shield: '<path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/>',
    message: '<path d="M4 5h16v11H9l-5 4z"/>',
    'git-branch': '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10M18 9v1a4 4 0 0 1-4 4H6"/>',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9.5 4v16"/>',
  };
  WF.icon = (name, size) => {
    if (!name) return '';
    const body = WF.icons[name] || '<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 2"/>';
    const dim = size ? ` width="${esc(size)}" height="${esc(size)}"` : '';
    return `<svg class="wf-ico" viewBox="0 0 24 24"${dim} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  };

  /* ------------------------------------------------------------------ */
  /* Classe de base                                                      */
  /* ------------------------------------------------------------------ */
  class WfElement extends HTMLElement {
    static get observedAttributes() { return this.meta ? Object.keys(this.meta.attrs) : []; }
    connectedCallback() {
      if (this._wfSrc === undefined) this._wfCapture();
      this._wfRender();
    }
    attributeChangedCallback(_n, o, v) {
      if (o !== v && this._wfSrc !== undefined && this.isConnected) this._wfRender();
    }
    _wfCapture() {
      const slots = {}, rest = [];
      for (const node of this.childNodes) {
        const name = node.nodeType === 1 && node.getAttribute('slot');
        if (name) (slots[name] ||= []).push(stripSlot(source(node)));
        else rest.push(source(node));
      }
      this._wfSlots = slots;
      this._wfContent = rest.join('');
      this._wfSrc = childrenSource(this);
    }
    _wfRender() {
      const m = this.constructor.meta;
      try {
        const html = m.render ? m.render(this) : null;
        if (html != null) this.innerHTML = html;
        if (m.setup) m.setup(this);
      } catch (e) {
        console.error(`[wf] <${m.name}>`, e);
        this.innerHTML = `<span class="wf-broken">⚠ &lt;${esc(m.name)}&gt; : ${esc(e.message)}</span>`;
      }
    }
    /** Contenu par défaut (hors slots nommés), en HTML */
    get content() { return this._wfContent ?? ''; }
    /** Contenu d'un slot nommé (enfants portant slot="nom") */
    slotted(name) { return (this._wfSlots?.[name] || []).join(''); }
    attr(n, d = '') { const v = this.getAttribute(n); return v === null ? d : v; }
    bool(n) { const v = this.getAttribute(n); return v !== null && v !== 'false'; }
    num(n, d = 0) { const v = parseFloat(this.getAttribute(n)); return Number.isFinite(v) ? v : d; }
    list(n) { return list(this.getAttribute(n)); }
  }
  WF.Element = WfElement;

  /**
   * Déclare un composant.
   * def = { description, attrs: {nom: 'description'}, slots: {nom: 'description'},
   *         example: '<html>', category, render(el) → html, setup(el) }
   */
  WF.define = (name, def = {}) => {
    if (!/^[a-z][a-z0-9]*-[a-z0-9-]+$/.test(name)) throw new Error(`[wf] nom de composant invalide : « ${name} »`);
    if (customElements.get(name)) { console.warn(`[wf] <${name}> est déjà défini`); return customElements.get(name); }
    const meta = {
      name,
      category: def.category || (name.startsWith('wf-') ? 'primitive' : 'composite'),
      description: def.description || '',
      attrs: def.attrs || {},
      slots: def.slots || {},
      example: String(def.example || '').trim(),
      render: def.render,
      setup: def.setup,
    };
    WF.registry.set(name, meta);
    const C = class extends WfElement {};
    C.meta = meta;
    customElements.define(name, C);
    return C;
  };

  /** Remplit un gabarit : {{param}} puis <wf-slot name="x">repli</wf-slot> */
  WF.fill = (html, el, defaults = {}) =>
    html
      .replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, p) => esc(el.attr(p, defaults[p] ?? '')))
      .replace(/<wf-slot(?:\s+name="([^"]*)")?\s*>([\s\S]*?)<\/wf-slot>/g,
        (_, name, fallback) => (name ? el.slotted(name) : el.content).trim() || fallback);

  /* ------------------------------------------------------------------ */
  /* Chargements (wf-import / wf-include) et WF.ready()                  */
  /* ------------------------------------------------------------------ */
  const pending = new Set();
  const imports = new Map();
  const track = (p) => { pending.add(p); p.finally(() => pending.delete(p)).catch(() => {}); return p; };
  const fetchText = (src) => fetch(src).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); });
  WF.import = (src) => {
    const url = new URL(src, document.baseURI).href;
    if (!imports.has(url)) {
      imports.set(url, track(fetchText(url).then((html) => {
        const box = document.createElement('div');
        box.hidden = true;
        box.dataset.wfImport = src;
        box.innerHTML = html;
        document.body.appendChild(box);
      })));
    }
    return imports.get(url);
  };
  const domReady = new Promise((res) => (document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', res, { once: true }) : res()));
  /** Résolu quand le DOM et tous les imports/includes (y compris imbriqués) sont chargés */
  WF.ready = async () => {
    await domReady;
    await new Promise((r) => setTimeout(r));
    while (pending.size) await Promise.allSettled([...pending]);
  };
  const loadError = (src, e) => `<div class="wf-broken">⚠ Chargement de « ${esc(src)} » impossible (${esc(e.message)}). Servez les pages en HTTP (ex. <code>npx serve</code>), pas en file://.</div>`;

  /* ------------------------------------------------------------------ */
  /* Cœur : wf-define, wf-import, wf-include                             */
  /* ------------------------------------------------------------------ */
  WF.define('wf-define', {
    category: 'core',
    description: 'Déclare un composant composite en HTML, sans JavaScript. Le premier <template> est le gabarit ; un second <template data-example> sert d\'exemple au catalogue. Dans le gabarit : {{param}} et <wf-slot name="x">repli</wf-slot>.',
    attrs: {
      name: 'Nom du composant (avec un tiret, ex. app-filter-bar)',
      params: 'Paramètres séparés par des virgules, valeur par défaut optionnelle : titre, bouton=Valider',
      description: 'Description affichée dans le catalogue',
    },
    example: `<wf-define name="app-hello" params="nom=monde" description="Exemple minimal">
  <template><wf-card title="Bonjour {{nom}}"><wf-slot>Contenu par défaut</wf-slot></wf-card></template>
</wf-define>`,
    render(el) {
      const name = el.attr('name');
      if (!name || customElements.get(name)) return '';
      const t = document.createElement('template');
      t.innerHTML = el._wfSrc;
      const main = t.content.querySelector('template:not([data-example])');
      const ex = t.content.querySelector('template[data-example]');
      if (!main) { console.warn(`[wf] <wf-define name="${name}"> sans <template>`); return ''; }
      const attrs = {}, defaults = {};
      el.attr('params').split(',').map((s) => s.trim()).filter(Boolean).forEach((p) => {
        const [k, ...v] = p.split('=');
        const key = k.trim();
        attrs[key] = v.length ? `défaut : ${v.join('=').trim()}` : '';
        if (v.length) defaults[key] = v.join('=').trim();
      });
      const html = main.innerHTML;
      const slots = {};
      for (const m of html.matchAll(/<wf-slot(?:\s+name="([^"]*)")?/g)) slots[m[1] || 'défaut'] = '';
      WF.define(name, {
        category: 'composite',
        description: el.attr('description'),
        attrs, slots,
        example: ex ? ex.innerHTML : '',
        render: (c) => WF.fill(html, c, defaults),
      });
      return '';
    },
  });

  WF.define('wf-import', {
    category: 'core',
    description: 'Charge un fichier HTML de définitions (<wf-define>) partagé entre plusieurs pages. Nécessite un serveur HTTP.',
    attrs: { src: 'Chemin du fichier' },
    example: '<wf-import src="components.html"></wf-import>',
    render: () => '',
    setup(el) { WF.import(el.attr('src')).catch((e) => { el.innerHTML = loadError(el.attr('src'), e); }); },
  });

  WF.define('wf-include', {
    category: 'core',
    description: 'Insère le contenu d\'un fragment HTML (en-tête, pied de page…). Nécessite un serveur HTTP.',
    attrs: { src: 'Chemin du fragment' },
    example: '<wf-include src="_footer.html"></wf-include>',
    render: () => '',
    setup(el) {
      const src = el.attr('src');
      track(fetchText(src)).then((h) => { el.innerHTML = h; }).catch((e) => { el.innerHTML = loadError(src, e); });
    },
  });

  /* ------------------------------------------------------------------ */
  /* Primitives                                                          */
  /* ------------------------------------------------------------------ */
  const field = (el, id, control) => {
    const label = el.attr('label');
    const err = el.getAttribute('error');
    const msg = err ? `<span class="wf-msg wf-msg-error">${esc(err)}</span>`
      : el.attr('hint') ? `<span class="wf-msg">${esc(el.attr('hint'))}</span>` : '';
    return `<div class="wf-field${err !== null ? ' has-error' : ''}">`
      + (label ? `<label class="wf-label" for="${id}">${esc(label)}${el.bool('required') ? '<span class="wf-req">*</span>' : ''}</label>` : '')
      + control + msg + '</div>';
  };
  const FIELD_ATTRS = { label: 'Libellé', required: 'Obligatoire (booléen)', disabled: 'Désactivé (booléen) : grisé et hachuré, non modifiable', readonly: 'Lecture seule (booléen) : valeur lisible, cadre en tirets et cadenas, distinct de disabled', error: 'Message d\'erreur (ou booléen)', hint: 'Aide sous le champ' };

  WF.define('wf-icon', {
    description: 'Icône SVG. Liste : WF.icons ; ajout : WF.icons.nom = \'<path d="..."/>\'.',
    attrs: { name: 'Nom de l\'icône', size: 'Taille en px' },
    example: '<wf-icon name="calendar"></wf-icon> <wf-icon name="user" size="28"></wf-icon>',
    render: (el) => WF.icon(el.attr('name'), el.attr('size')),
  });

  WF.define('wf-nav', {
    description: 'Barre de navigation principale. Le contenu est placé à droite.',
    attrs: { brand: 'Nom de l\'application', icon: 'Icône du logo', items: 'Entrées : Accueil@index.html|*Actif|Autre', active: 'Libellé de l\'entrée active (alternative à *)', user: 'Utilisateur connecté' },
    example: '<wf-nav brand="Mon app" icon="home" items="Tableau de bord@#|*Clients|Factures" user="A. Ndiaye"></wf-nav>',
    render(el) {
      const active = el.attr('active');
      const items = el.list('items').map(item).map((it) => {
        const on = it.active || (active && it.label === active);
        return `<li><a class="wf-nav-link${on ? ' is-active' : ''}"${it.href ? ` href="${esc(it.href)}"` : ''}>${esc(it.label)}</a></li>`;
      }).join('');
      const user = el.attr('user') ? `<span class="wf-nav-user">${WF.icon('user')}${esc(el.attr('user'))}</span>` : '';
      return `<nav class="wf-nav"><span class="wf-nav-brand">${WF.icon(el.attr('icon'))}${esc(el.attr('brand'))}</span>`
        + `<ul class="wf-nav-items">${items}</ul><span class="wf-nav-end">${el.content}${user}</span></nav>`;
    },
  });

  /* Entrée de menu latéral : "# Groupe" | "*[icone]Libellé@lien{compteur}" (* et [icone] dans n'importe quel ordre ;
     {3} = compteur discret, {!3} = pastille d'accent, {!} = point seul ; \{ = accolade dans le libellé) */
  const sideItem = (raw) => {
    let s = String(raw).trim(), star = false, icon = '', badge = null;
    if (s.startsWith('#')) return { group: s.replace(/^#+\s*/, '') };
    const b = s.match(/(?<!\\)\{(!?)([^{}]*)\}$/);
    if (b) { badge = { alert: b[1] === '!', text: b[2].trim() }; s = s.slice(0, b.index).trimEnd(); }
    for (let k = 0; k < 2; k++) {
      if (s.startsWith('*')) { star = true; s = s.slice(1).trimStart(); }
      const m = s.match(/^\[([\w-]+)\]\s*/);
      if (m) { icon = m[1]; s = s.slice(m[0].length); }
    }
    const it = item(s);
    return { ...it, label: it.label.replace(/\\\{/g, '{'), active: star || it.active, icon, badge };
  };

  /* Menu latéral repliable : état mémorisé (localStorage « wf-sidebar:<remember> »), raccourci Cmd/Ctrl+\ */
  const SIDEBAR_KEY = (el) => (el.attr('remember') ? `wf-sidebar:${el.attr('remember')}` : '');
  const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || '');
  WF.toggleSidebar = (el, collapsed) => {
    const next = collapsed === undefined ? !el.querySelector(':scope > .wf-sidebar')?.classList.contains('is-collapsed') : !!collapsed;
    const focused = el.contains(document.activeElement);
    if (SIDEBAR_KEY(el)) store.set(SIDEBAR_KEY(el), next ? '1' : '0');
    const had = el.hasAttribute('collapsed');
    if (next) el.setAttribute('collapsed', ''); else el.removeAttribute('collapsed'); // re-rend le menu
    if (had === next) el._wfRender(); // état venu de la mémoire : l'attribut ne change pas, re-rendu explicite
    if (focused) el.querySelector(':scope > .wf-sidebar > .wf-sidebar-toggle')?.focus(); // le focus ne se perd pas au re-rendu
    el.dispatchEvent(new CustomEvent('wf-toggle', { bubbles: true, detail: { collapsed: next } }));
    return next;
  };
  document.addEventListener('keydown', (e) => {
    // e.code : touche physique (claviers où « \\ » demande AltGr)
    if (!(e.key === '\\' || e.code === 'Backslash') || !(e.metaKey || e.ctrlKey) || e.defaultPrevented) return;
    const bars = [...document.querySelectorAll('wf-sidebar[collapsible]')].filter((x) => x.getAttribute('collapsible') !== 'false' && x.offsetParent !== null);
    if (!bars.length) return;
    e.preventDefault();
    bars.forEach((x) => WF.toggleSidebar(x));
  });

  WF.define('wf-sidebar', {
    description: 'Menu latéral vertical : logo, groupes d\'entrées avec icônes et compteurs, entrée active, bas de menu (contenu et utilisateur). Avec collapsible, repliable par un bouton en bas ou Cmd/Ctrl+\\ (icônes seules, nom au survol). Se place dans le slot « sidebar » de wf-layout.',
    attrs: {
      items: 'Entrées : # Groupe|*[home]Tableau de bord@index.html|[inbox]Demandes@demandes.html{!3}|[user]Clients{12} (« # » = titre de groupe, [icône] optionnelle, * = active, {n} en fin d\'entrée = compteur, {!n} = pastille d\'accent, {!} = point seul)',
      active: 'Libellé de l\'entrée active (alternative à *)',
      brand: 'Nom de l\'application en haut du menu',
      icon: 'Icône du logo',
      user: 'Utilisateur connecté, en bas du menu',
      collapsed: 'Menu replié : icônes seules (nom en info-bulle et en aria-label) ; état initial si collapsible',
      collapsible: 'Repliable : bouton « Replier le panneau » en bas et raccourci Cmd/Ctrl+\\ ; émet wf-toggle (detail.collapsed)',
      remember: 'Clé de mémorisation de l\'état replié (localStorage « wf-sidebar:<clé> ») ; l\'état mémorisé l\'emporte sur collapsed',
    },
    example: `<wf-sidebar brand="Mon app" icon="home" user="A. Ndiaye" collapsible remember="exemple"
  items="# Général|*[home]Tableau de bord@#|[calendar]Planning@#|[inbox]Demandes@#{!3}|[mail]Messages@#{12}|# Administration|[user]Utilisateurs|[settings]Paramètres">
  <wf-button ghost icon="logout">Déconnexion</wf-button>
</wf-sidebar>`,
    render(el) {
      const active = el.attr('active'), collapsible = el.bool('collapsible');
      const saved = collapsible && SIDEBAR_KEY(el) ? store.get(SIDEBAR_KEY(el)) : null;
      const collapsed = saved === '1' || saved === '0' ? saved === '1' : el.bool('collapsed');
      const tip = (label) => (collapsed ? ` title="${esc(label)}"` : '');
      const rows = el.list('items').map(sideItem).map((it) => {
        if (it.group !== undefined) return `<li class="wf-sidebar-group">${esc(it.group)}</li>`;
        const on = it.active || (active && it.label === active);
        const ico = it.icon ? WF.icon(it.icon) : `<span class="wf-sidebar-initial" aria-hidden="true">${esc(it.label.charAt(0))}</span>`;
        const b = it.badge;
        const badge = b ? `<span class="wf-sidebar-badge${b.alert ? ' is-alert' : ''}${b.text ? '' : ' is-dot'}" aria-hidden="true">${esc(b.text)}</span>` : '';
        const name = b && b.text ? `${it.label} (${b.text})` : it.label;
        return `<li><a class="wf-sidebar-link${on ? ' is-active' : ''}"${it.href ? ` href="${esc(it.href)}"` : ''}${on ? ' aria-current="page"' : ''}`
          + `${tip(name)}${collapsed || b ? ` aria-label="${esc(name)}"` : ''}>`
          + `${ico}<span class="wf-sidebar-label">${esc(it.label)}</span>${badge}</a></li>`;
      }).join('');
      const brand = el.attr('brand') || el.attr('icon')
        ? `<div class="wf-sidebar-brand"${tip(el.attr('brand'))}>${WF.icon(el.attr('icon'))}<span class="wf-sidebar-label">${esc(el.attr('brand'))}</span></div>` : '';
      const user = el.attr('user')
        ? `<span class="wf-sidebar-user"${tip(el.attr('user'))}>${WF.icon('user')}<span class="wf-sidebar-label">${esc(el.attr('user'))}</span></span>` : '';
      const end = el.content.trim() || user ? `<div class="wf-sidebar-end">${el.content}${user}</div>` : '';
      const what = collapsed ? 'Déplier le panneau' : 'Replier le panneau';
      const keys = isMac() ? '⌘ \\' : 'Ctrl \\';
      const toggle = collapsible
        ? `<button type="button" class="wf-sidebar-toggle" aria-expanded="${collapsed ? 'false' : 'true'}" aria-keyshortcuts="Meta+\\ Control+\\"`
          + `${collapsed ? ` aria-label="${what}"` : ''} title="${what} (${keys})">${WF.icon('sidebar')}`
          + `<span class="wf-sidebar-label">${what}</span><kbd class="wf-sidebar-label">${keys}</kbd></button>` : '';
      return `<nav class="wf-sidebar${collapsed ? ' is-collapsed' : ''}"${el.attr('brand') ? ` aria-label="${esc(el.attr('brand'))}"` : ''}>${brand}<ul class="wf-sidebar-items">${rows}</ul>${end}${toggle}</nav>`;
    },
    setup(el) {
      el.querySelector(':scope > .wf-sidebar > .wf-sidebar-toggle')?.addEventListener('click', () => WF.toggleSidebar(el));
    },
  });

  WF.define('wf-layout', {
    description: 'Squelette d\'écran d\'application : barre du haut, menu latéral, contenu et pied de page optionnel. À placer une fois dans un composite (ex. app-shell) réutilisé par tous les écrans.',
    attrs: {
      'sidebar-width': 'Largeur du menu latéral en px (défaut 240)',
      side: 'Côté du menu latéral : left (défaut) ou right',
      'full-header': 'La barre du haut couvre toute la largeur, au-dessus du menu latéral',
      height: 'Hauteur minimale en px (défaut 560)',
    },
    slots: { header: 'Barre du haut (ex. wf-nav)', sidebar: 'Menu latéral (ex. wf-sidebar)', footer: 'Pied de page' },
    example: `<wf-layout height="360">
  <wf-nav slot="header" user="A. Ndiaye"><wf-button ghost icon="bell"></wf-button></wf-nav>
  <wf-sidebar slot="sidebar" brand="Mon app" icon="home" items="*[home]Tableau de bord@#|[calendar]Planning@#|[settings]Paramètres@#"></wf-sidebar>
  <wf-heading title="Tableau de bord"></wf-heading>
  <wf-placeholder kind="text" lines="3"></wf-placeholder>
</wf-layout>`,
    render(el) {
      const head = el.slotted('header'), side = el.slotted('sidebar'), foot = el.slotted('footer');
      const cls = ['wf-layout', side ? '' : 'is-no-sidebar', el.attr('side') === 'right' ? 'is-right' : '', el.bool('full-header') ? 'is-full-header' : '']
        .filter(Boolean).join(' ');
      const style = [
        el.attr('sidebar-width') ? `--wf-sidebar-w: ${el.num('sidebar-width', 240)}px` : '',
        el.attr('height') ? `--wf-layout-h: ${el.num('height', 560)}px` : '',
      ].filter(Boolean).join('; ');
      return `<div class="${cls}"${style ? ` style="${esc(style)}"` : ''}>`
        + `${head ? `<header class="wf-layout-header">${head}</header>` : ''}`
        + `${side ? `<aside class="wf-layout-sidebar">${side}</aside>` : ''}`
        + `<main class="wf-layout-main">${el.content}</main>`
        + `${foot ? `<footer class="wf-layout-footer">${foot}</footer>` : ''}</div>`;
    },
  });

  WF.define('wf-breadcrumb', {
    description: 'Fil d\'Ariane. La dernière entrée est la page courante.',
    attrs: { items: 'Entrées : Accueil@index.html|Clients@clients.html|Fiche' },
    example: '<wf-breadcrumb items="Accueil@#|Clients@#|Fiche client"></wf-breadcrumb>',
    render(el) {
      const its = el.list('items').map(item);
      if (!its.length) return '';
      return `<nav class="wf-crumbs">${its.map((it, i) => (i === its.length - 1
        ? `<strong>${esc(it.label)}</strong>`
        : `<a${it.href ? ` href="${esc(it.href)}"` : ''}>${esc(it.label)}</a><span class="wf-crumbs-sep">›</span>`)).join('')}</nav>`;
    },
  });

  WF.define('wf-heading', {
    description: 'Titre de page ou de section. Le contenu (boutons…) est aligné à droite.',
    attrs: { title: 'Titre', subtitle: 'Sous-titre', level: 'Niveau 1 à 3 (défaut 1)' },
    example: '<wf-heading title="Clients" subtitle="248 clients actifs"><wf-button primary icon="plus">Ajouter</wf-button></wf-heading>',
    render(el) {
      const h = `h${Math.min(3, Math.max(1, el.num('level', 1)))}`;
      return `<div class="wf-heading"><div><${h} class="wf-heading-title">${esc(el.attr('title'))}</${h}>`
        + (el.attr('subtitle') ? `<p class="wf-heading-sub">${esc(el.attr('subtitle'))}</p>` : '')
        + `</div><div class="wf-heading-actions">${el.content}</div></div>`;
    },
  });

  WF.define('wf-button', {
    description: 'Bouton. Le contenu est le libellé ; sans libellé, bouton icône.',
    attrs: { primary: 'Variante principale', secondary: 'Variante secondaire', danger: 'Variante danger', ghost: 'Variante discrète', icon: 'Icône', href: 'Lien (rend un <a>)', target: 'Cible du lien : _blank = nouvel onglet', disabled: 'Désactivé', block: 'Pleine largeur', opens: 'Id d\'une modale ou d\'un panneau à ouvrir au clic (prototype)' },
    example: '<wf-button primary>Valider</wf-button> <wf-button secondary>Brouillon</wf-button> <wf-button>Annuler</wf-button> <wf-button danger icon="trash">Supprimer</wf-button> <wf-button ghost icon="edit"></wf-button> <wf-button disabled>Indisponible</wf-button>',
    render(el) {
      const v = ['primary', 'secondary', 'danger', 'ghost'].find((k) => el.bool(k));
      const label = el.content.trim();
      const cls = `wf-btn${v ? ` wf-btn-${v}` : ''}${label ? '' : ' wf-btn-icon'}${el.bool('block') ? ' wf-btn-block' : ''}`;
      const inner = WF.icon(el.attr('icon')) + (label ? `<span>${label}</span>` : '');
      return el.attr('href') && !el.bool('disabled')
        ? `<a class="${cls}" href="${esc(el.attr('href'))}"${el.attr('target') ? ` target="${esc(el.attr('target'))}"${el.attr('target') === '_blank' ? ' rel="noopener"' : ''}` : ''}>${inner}</a>`
        : `<button type="button" class="${cls}"${el.bool('disabled') ? ' disabled' : ''}>${inner}</button>`;
    },
  });

  WF.define('wf-input', {
    description: 'Champ de saisie avec libellé. Avec rows, devient une zone de texte. type="file" : sélecteur de fichier (value = nom du fichier choisi). readonly (lecture seule) et disabled (désactivé) ont chacun leur style.',
    attrs: { ...FIELD_ATTRS, type: 'text, email, password, number, date, time, datetime-local, search, tel, url, file', placeholder: 'Texte indicatif (type="file" : texte sans fichier, défaut « Aucun fichier choisi »)', value: 'Valeur (type="file" : nom du fichier choisi)', rows: 'Nombre de lignes (zone de texte)' },
    example: `<wf-input label="E-mail" type="email" placeholder="nom@exemple.com" required></wf-input>
<wf-input type="search" placeholder="Rechercher..."></wf-input>
<wf-input label="Code" value="AB-12" error="Code inconnu"></wf-input>
<wf-input label="Commentaire" rows="3" hint="500 caractères maximum"></wf-input>
<wf-input label="Début" type="datetime-local" value="2026-11-30T09:00"></wf-input>
<wf-input label="Pièce jointe" type="file" value="devis.pdf"></wf-input>
<wf-input label="Numéro (lecture seule)" value="RES-0042" readonly></wf-input>
<wf-input label="Salle (désactivé)" value="A1" disabled></wf-input>`,
    render(el) {
      const id = uid(), type = el.attr('type', 'text'), rows = el.num('rows');
      const ro = el.bool('readonly'), off = el.bool('disabled');
      const flags = `${el.bool('required') ? ' required' : ''}${off ? ' disabled' : ''}${ro ? ' readonly' : ''}`;
      const common = `id="${id}" class="wf-control" placeholder="${esc(el.attr('placeholder'))}"${flags}`;
      const lock = ro ? `<span class="wf-input-lock" title="Lecture seule">${WF.icon('lock')}</span>` : '';
      const wrap = (inner, cls = '') => `<span class="wf-input-wrap${cls}${ro ? ' is-readonly' : ''}${off ? ' is-disabled' : ''}">${inner}${lock}</span>`;
      let ctl;
      if (rows) ctl = wrap(`<textarea ${common} rows="${rows}">${esc(el.attr('value'))}</textarea>`, ' is-area');
      else if (type === 'file') {
        // Sélecteur de fichier dessiné (le contrôle natif varie selon le navigateur) ; l'input reste pour l'accessibilité.
        const name = el.attr('value');
        ctl = `<label class="wf-input-wrap wf-file${ro ? ' is-readonly' : ''}${off ? ' is-disabled' : ''}"><input id="${id}" class="wf-file-input" type="file"${flags.replace(' readonly', '')}>`
          + `<span class="wf-control wf-file-box"><span class="wf-file-btn">${WF.icon('upload')}Parcourir…</span>`
          + `<span class="wf-file-name${name ? '' : ' is-empty'}">${name ? WF.icon('file') : ''}${esc(name || el.attr('placeholder', 'Aucun fichier choisi'))}</span></span>${lock}</label>`;
      } else ctl = wrap(`${type === 'search' ? WF.icon('search') : ''}<input ${common} type="${esc(type)}" value="${esc(el.attr('value'))}">`, type === 'search' ? ' has-icon' : '');
      return field(el, id, ctl);
    },
  });

  WF.define('wf-select', {
    description: 'Liste déroulante avec libellé.',
    attrs: { ...FIELD_ATTRS, options: 'Options : A|*B (sélectionnée)|C', placeholder: 'Option vide indicative' },
    example: '<wf-select label="Pays" placeholder="Choisir..." options="Sénégal|Côte d\'Ivoire|Mali"></wf-select>\n<wf-select label="Statut (lecture seule)" options="Brouillon|*Soumise|Validée" readonly></wf-select>',
    render(el) {
      const id = uid(), opts = el.list('options').map(item), sel = opts.some((o) => o.active);
      const ph = el.attr('placeholder') ? `<option value=""${sel ? '' : ' selected'}>${esc(el.attr('placeholder'))}</option>` : '';
      const ro = el.bool('readonly'), off = el.bool('disabled');
      const ctl = `<select id="${id}" class="wf-control"${off ? ' disabled' : ''}${ro ? ' aria-readonly="true" tabindex="-1"' : ''}>${ph}${opts.map((o) => `<option${o.active ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
      return field(el, id, ro || off ? `<span class="wf-input-wrap${ro ? ' is-readonly' : ''}${off ? ' is-disabled' : ''}">${ctl}${ro ? `<span class="wf-input-lock" title="Lecture seule">${WF.icon('lock')}</span>` : ''}</span>` : ctl);
    },
  });

  WF.define('wf-checkbox', {
    description: 'Case à cocher. Libellé via label ou contenu ; hint ajoute une description sous le libellé (liste de choix détaillés).',
    attrs: { label: 'Libellé', checked: 'Cochée', disabled: 'Désactivée', hint: 'Description sous le libellé (texte secondaire)' },
    example: '<wf-checkbox label="Se souvenir de moi" checked></wf-checkbox><wf-checkbox>J\'accepte les conditions</wf-checkbox>\n<wf-checkbox label="Ajouter la liste « Motif de rejet »" hint="Liste de référence : code, libellé" checked></wf-checkbox>',
    render(el) {
      const label = el.attr('label') ? esc(el.attr('label')) : el.content;
      const hint = el.attr('hint');
      return `<label class="wf-check${hint ? ' has-hint' : ''}"><input type="checkbox"${el.bool('checked') ? ' checked' : ''}${el.bool('disabled') ? ' disabled' : ''}>`
        + (hint ? `<span class="wf-check-text"><span>${label}</span><span class="wf-msg">${esc(hint)}</span></span>` : `<span>${label}</span>`) + '</label>';
    },
  });

  WF.define('wf-radio', {
    description: 'Groupe de boutons radio.',
    attrs: { label: 'Libellé du groupe', options: 'Options : A|*B (sélectionnée)|C', inline: 'Sur une ligne', disabled: 'Groupe désactivé (booléen)' },
    example: '<wf-radio label="Fréquence" options="*Aucune|Hebdomadaire|Mensuelle" inline></wf-radio>\n<wf-radio label="Salle (désactivé)" options="*A1|B2" inline disabled></wf-radio>',
    render(el) {
      const name = uid();
      return `<fieldset class="wf-field wf-choice${el.bool('inline') ? ' is-inline' : ''}"${el.bool('disabled') ? ' disabled' : ''}>${el.attr('label') ? `<legend class="wf-label">${esc(el.attr('label'))}</legend>` : ''}<div class="wf-choice-list">`
        + el.list('options').map(item).map((o) => `<label class="wf-check"><input type="radio" name="${name}"${o.active ? ' checked' : ''}><span>${esc(o.label)}</span></label>`).join('')
        + '</div></fieldset>';
    },
  });

  WF.define('wf-switch', {
    description: 'Interrupteur on/off.',
    attrs: { label: 'Libellé', checked: 'Activé', disabled: 'Désactivé' },
    example: '<wf-switch label="Notifications par e-mail" checked></wf-switch><wf-switch label="Mode sombre"></wf-switch>',
    render: (el) => `<label class="wf-switch"><input type="checkbox" role="switch"${el.bool('checked') ? ' checked' : ''}${el.bool('disabled') ? ' disabled' : ''}><span class="wf-switch-track"></span><span>${esc(el.attr('label')) || el.content}</span></label>`,
  });

  WF.define('wf-card', {
    description: 'Carte / panneau.',
    attrs: { title: 'Titre', subtitle: 'Sous-titre' },
    slots: { actions: 'Boutons en haut à droite', footer: 'Pied de carte' },
    example: `<wf-card title="Profil" subtitle="Informations personnelles">
  <wf-button slot="actions" ghost icon="edit"></wf-button>
  <wf-placeholder kind="text" lines="2"></wf-placeholder>
  <wf-button slot="footer" primary>Enregistrer</wf-button>
</wf-card>`,
    render(el) {
      const title = el.attr('title'), sub = el.attr('subtitle'), actions = el.slotted('actions'), footer = el.slotted('footer');
      const head = title || sub || actions
        ? `<header class="wf-card-head"><div>${title ? `<h3 class="wf-card-title">${esc(title)}</h3>` : ''}${sub ? `<p class="wf-card-sub">${esc(sub)}</p>` : ''}</div>${actions ? `<div class="wf-card-actions">${actions}</div>` : ''}</header>` : '';
      return `<section class="wf-card">${head}<div class="wf-card-body">${el.content}</div>${footer ? `<footer class="wf-card-foot">${footer}</footer>` : ''}</section>`;
    },
  });

  WF.define('wf-columns', {
    description: 'Grille de colonnes égales ; chaque enfant est une colonne. Passe sur une colonne en écran étroit.',
    attrs: { cols: 'Nombre de colonnes (défaut 2)', card: 'Chaque colonne prend un style de carte', gap: 'Espacement en px' },
    example: `<wf-columns cols="3" card>
  <wf-kpi label="Ventes" value="128"></wf-kpi>
  <wf-kpi label="Clients" value="42"></wf-kpi>
  <wf-kpi label="Panier moyen" value="18 €"></wf-kpi>
</wf-columns>`,
    render: (el) => `<div class="wf-columns${el.bool('card') ? ' is-card' : ''}" style="--wf-cols:${el.num('cols', 2)}${el.attr('gap') ? `;--wf-gap:${el.num('gap')}px` : ''}">${el.content}</div>`,
  });

  WF.define('wf-col', {
    description: 'Colonne optionnelle dans wf-columns (grille), avec titre et étendue ; dans wf-row, colonne de largeur proportionnelle à span (mettre valign="start" sur la rangée pour aligner les colonnes en haut).',
    attrs: { title: 'Titre de la colonne', span: 'Dans wf-columns : nombre de colonnes occupées (limité au nombre de colonnes de la grille). Dans wf-row : part de la largeur (span="6" + span="6" = deux moitiés, 4 + 8 = un tiers / deux tiers)' },
    example: `<wf-columns cols="3">
  <wf-col title="Large" span="2"><wf-placeholder kind="chart" height="120"></wf-placeholder></wf-col>
  <wf-col title="Étroite"><wf-placeholder kind="text" lines="4"></wf-placeholder></wf-col>
</wf-columns>
<wf-row>
  <wf-col span="6"><wf-input type="search" placeholder="Champ A…"></wf-input></wf-col>
  <wf-col span="6"><wf-input type="search" placeholder="Champ B…"></wf-input></wf-col>
</wf-row>
<wf-row valign="start">
  <wf-col span="8" title="Contenu"><wf-placeholder kind="text" lines="4"></wf-placeholder></wf-col>
  <wf-col span="4" title="À côté"><wf-placeholder kind="text" lines="1"></wf-placeholder></wf-col>
</wf-row>`,
    render: (el) => (el.attr('title') ? `<h3 class="wf-col-title">${esc(el.attr('title'))}</h3>` : '') + el.content,
    setup(el) {
      // Dans une rangée (flex) : span = part de la largeur
      if (el.parentElement?.classList.contains('wf-row')) {
        el.style.gridColumn = '';
        if (el.attr('span')) el.style.setProperty('--wf-span', Math.max(1, el.num('span', 1))); else el.style.removeProperty('--wf-span');
        return;
      }
      el.style.removeProperty('--wf-span');
      // span limité au nombre de colonnes : au-delà, la grille créerait des colonnes implicites et se déformerait
      const cols = parseInt(el.closest('.wf-columns')?.style.getPropertyValue('--wf-cols'), 10) || Infinity;
      const span = Math.min(Math.floor(el.num('span', 1)), cols);
      el.style.gridColumn = el.attr('span') && span > 1 ? `span ${span}` : '';
    },
  });

  WF.define('wf-row', {
    description: 'Ligne horizontale (barre d\'outils, filtres, boutons) ; avec des wf-col, mise en page en colonnes (valign="start" conseillé).',
    attrs: {
      align: 'Alignement horizontal : start (défaut), center, end, between',
      valign: 'Alignement vertical des enfants : end (défaut, champs et boutons alignés en bas), start (colonnes alignées en haut), center, stretch (même hauteur)',
    },
    example: `<wf-row align="end"><wf-button>Annuler</wf-button><wf-button primary>Valider</wf-button></wf-row>
<wf-row valign="start">
  <wf-col span="8"><wf-placeholder kind="text" lines="5"></wf-placeholder></wf-col>
  <wf-col span="4"><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-col>
</wf-row>`,
    render: (el) => `<div class="wf-row" data-align="${esc(el.attr('align', 'start'))}" data-valign="${esc(el.attr('valign', 'end'))}">${el.content}</div>`,
  });

  WF.define('wf-table', {
    description: 'Tableau. Contenu : une ligne par rangée, cellules séparées par | (HTML et composants autorisés ; \\| pour une barre dans une cellule). * en tête de ligne = rangée sélectionnée. Rangée entière cliquable : href (toutes les rangées) ou link (colonne dont les cellules « Libellé@lien » donnent le lien de leur rangée). Sans contenu : rangées fictives.',
    attrs: {
      columns: 'En-têtes : Nom|E-mail|Statut', rows: 'Nombre de rangées fictives (défaut 3)', selectable: 'Colonne de cases à cocher (nommées « Tout sélectionner » et « Sélectionner la ligne » + texte de la première cellule)', paged: 'Pagination', total: 'Total affiché dans la pagination', empty: 'Message d\'état vide (affiché si aucune ligne)',
      href: 'Lien de chaque rangée : la rangée entière est cliquable (ex. fiche.html) et atteignable au clavier (Tab, Entrée)',
      link: 'Numéro de la colonne (à partir de 1) dont les cellules « Libellé@lien » rendent leur rangée cliquable (lien propre à chaque rangée, prioritaire sur href)',
    },
    example: `<wf-table columns="Nom|Ville|Statut|" selectable paged total="42">
  Awa Diop | Dakar | <wf-badge variant="success">Actif</wf-badge> | <wf-button ghost icon="edit"></wf-button>
  *Koffi Mensah | Lomé | <wf-badge variant="warning">En attente</wf-badge> | <wf-button ghost icon="edit"></wf-button>
</wf-table>
<wf-table columns="Réservation|Salle|Demandeur" link="1">
  RES-0041@#res-41 | A1 | awa@exemple.sn
  *RES-0042@#res-42 | B2 \\| B3 | koffi@exemple.tg
</wf-table>
<wf-table columns="Produit|Prix|Stock" rows="2"></wf-table>`,
    render(el) {
      const cols = el.list('columns').map(unesc);
      const raw = el.attr('columns');
      if (raw.trim().endsWith('|')) cols.push('');
      const lines = el.content.split('\n').map((l) => l.trim()).filter(Boolean);
      const sel = el.bool('selectable');
      // Cases à cocher nommées : « Tout sélectionner » en tête, la rangée par le texte de sa première cellule (sinon son numéro)
      const cb = (name, checked) => `<input type="checkbox" aria-label="${name}"${checked ? ' checked' : ''}>`;
      const rowName = (cell, i) => `Sélectionner la ligne ${cell.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().replace(/"/g, '&quot;') || i + 1}`;
      const linkCol = Math.floor(el.num('link', 0)) - 1, rowHref = el.attr('href');
      let body;
      if (lines.length) {
        body = lines.map((l, r) => {
          const selected = l.startsWith('*');
          let href = rowHref;
          const cells = splitCells(selected ? l.slice(1) : l).map((c, i) => {
            if (i !== linkCol) return `<td>${unescHtml(c)}</td>`;
            const it = item(c);
            if (it.href) href = it.href;
            return `<td>${it.href ? `<a class="wf-row-link" href="${esc(it.href)}">${it.label}</a>` : it.label}</td>`;
          });
          const cls = [selected ? 'is-selected' : '', href ? 'is-link' : ''].filter(Boolean).join(' ');
          // Sans lien dans une cellule, la rangée elle-même est atteignable au clavier (Tab, puis Entrée)
          const focus = href && !cells.some((c) => c.includes('class="wf-row-link"')) ? ' tabindex="0"' : '';
          return `<tr${cls ? ` class="${cls}"` : ''}${href ? ` data-href="${esc(href)}"` : ''}${focus}${selected ? ' aria-selected="true"' : ''}>`
            + `${sel ? `<td class="wf-td-sel">${cb(rowName(cells[0] || '', r), selected)}</td>` : ''}${cells.join('')}</tr>`;
        }).join('');
      } else if (el.attr('empty')) {
        body = `<tr><td class="wf-td-empty" colspan="${cols.length + (sel ? 1 : 0)}">${esc(el.attr('empty'))}</td></tr>`;
      } else {
        body = Array.from({ length: el.num('rows', 3) }, (_, r) => `<tr>${sel ? `<td class="wf-td-sel">${cb(rowName('', r))}</td>` : ''}${cols.map(() => '<td><span class="wf-skel"></span></td>').join('')}</tr>`).join('');
      }
      const head = `<thead><tr>${sel ? `<th class="wf-td-sel">${cb('Tout sélectionner')}</th>` : ''}${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>`;
      const n = lines.length || el.num('rows', 3);
      const foot = el.bool('paged')
        ? `<div class="wf-table-foot"><span>1–${n} sur ${esc(el.attr('total', String(n * 4)))}</span><span class="wf-pager"><button type="button" aria-label="Page précédente">‹</button><button type="button" class="is-active" aria-current="page">1</button><button type="button">2</button><button type="button">3</button><button type="button" aria-label="Page suivante">›</button></span></div>` : '';
      return `<div class="wf-table"><div class="wf-table-scroll"><table>${head}<tbody>${body}</tbody></table></div>${foot}</div>`;
    },
  });

  WF.define('wf-badge', {
    description: 'Pastille de statut.',
    attrs: { variant: 'neutral (défaut), success, warning, error, info' },
    example: '<wf-badge>Brouillon</wf-badge> <wf-badge variant="success">Validé</wf-badge> <wf-badge variant="warning">En attente</wf-badge> <wf-badge variant="error">Rejeté</wf-badge> <wf-badge variant="info">Nouveau</wf-badge>',
    render: (el) => `<span class="wf-badge wf-badge-${esc(el.attr('variant', 'neutral'))}">${el.content}</span>`,
  });

  const ALERT_ICON = { info: 'info', success: 'check', warning: 'warning', error: 'x' };
  WF.define('wf-alert', {
    description: 'Message d\'alerte.',
    attrs: { variant: 'info (défaut), success, warning, error', title: 'Titre' },
    example: '<wf-alert variant="warning" title="Conflit">Ce créneau est déjà réservé.</wf-alert>\n<wf-alert variant="success">Modifications enregistrées.</wf-alert>',
    render(el) {
      const v = el.attr('variant', 'info');
      return `<div class="wf-alert wf-alert-${esc(v)}" role="alert">${WF.icon(ALERT_ICON[v] || 'info')}<div>${el.attr('title') ? `<strong>${esc(el.attr('title'))}</strong> ` : ''}${el.content}</div></div>`;
    },
  });

  WF.define('wf-note', {
    description: 'Annotation de conception (post-it). Masquable via la barre d\'outils.',
    attrs: { author: 'Auteur', label: 'Étiquette (défaut « Note »)' },
    example: '<wf-note author="Awa">Tri par défaut : date croissante.</wf-note>',
    render: (el) => `<aside class="wf-note"><span class="wf-note-tag">${esc(el.attr('label', 'Note'))}${el.attr('author') ? ` · ${esc(el.attr('author'))}` : ''}</span><div>${el.content}</div></aside>`,
  });

  WF.define('wf-kpi', {
    description: 'Indicateur chiffré.',
    attrs: { label: 'Libellé', value: 'Valeur', trend: 'Tendance : +8 %, -3 %, ou texte', icon: 'Icône' },
    example: '<wf-kpi icon="chart" label="Chiffre d\'affaires" value="12,4 M" trend="+8 % vs mois dernier"></wf-kpi>',
    render(el) {
      const t = el.attr('trend');
      const dir = /^\+/.test(t) ? ' is-up' : /^[-−]/.test(t) ? ' is-down' : '';
      return `<div class="wf-kpi"><div class="wf-kpi-label">${WF.icon(el.attr('icon'))}${esc(el.attr('label'))}</div><div class="wf-kpi-value">${esc(el.attr('value'))}</div>${t ? `<div class="wf-kpi-trend${dir}">${esc(t)}</div>` : ''}</div>`;
    },
  });

  const PH_ICON = { image: 'image', chart: 'chart', map: 'map-pin', video: 'play', avatar: 'user' };
  const PH_W = [100, 92, 96, 78, 88, 64];
  WF.define('wf-placeholder', {
    description: 'Zone réservée (image, graphique, carte, vidéo, avatar) ou lignes de texte fictives.',
    attrs: { kind: 'image (défaut), chart, map, video, avatar, text', label: 'Légende', height: 'Hauteur en px (défaut 140)', lines: 'Nombre de lignes (kind="text")' },
    example: '<wf-placeholder kind="chart" label="Évolution mensuelle" height="120"></wf-placeholder>\n<wf-placeholder kind="text" lines="3"></wf-placeholder>',
    render(el) {
      const kind = el.attr('kind', 'image');
      if (kind === 'text') {
        return `<div class="wf-ph-text">${Array.from({ length: el.num('lines', 3) }, (_, i) => `<span class="wf-skel" style="width:${PH_W[i % PH_W.length]}%"></span>`).join('')}</div>`;
      }
      const size = kind === 'avatar' ? el.num('height', 56) : el.num('height', 140);
      return `<div class="wf-ph wf-ph-${esc(kind)}" style="height:${size}px${kind === 'avatar' ? `;width:${size}px` : ''}">`
        + '<svg class="wf-ph-x" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="0" x2="100" y2="100" vector-effect="non-scaling-stroke"/><line x1="100" y1="0" x2="0" y2="100" vector-effect="non-scaling-stroke"/></svg>'
        + (kind === 'avatar' ? '' : `<span class="wf-ph-label">${WF.icon(PH_ICON[kind] || 'image')}${esc(el.attr('label', kind))}</span>`)
        + '</div>';
    },
  });

  /* Choix exclusif au clavier (onglets, contrôle segmenté) : flèches, Début, Fin ; focus itinérant */
  const roving = (btns, select) => btns.forEach((b, i) => b.addEventListener('keydown', (e) => {
    const usable = btns.filter((x) => !x.disabled);
    const k = usable.indexOf(b);
    const j = { ArrowRight: k + 1, ArrowDown: k + 1, ArrowLeft: k - 1, ArrowUp: k - 1, Home: 0, End: usable.length - 1 }[e.key];
    if (j === undefined || k < 0) return;
    e.preventDefault();
    const next = usable[(j + usable.length) % usable.length];
    next.focus();
    select(btns.indexOf(next), true);
  }));
  const changed = (el, index, value) => el.dispatchEvent(new CustomEvent('wf-change', { bubbles: true, detail: { index, value } }));

  WF.define('wf-tabs', {
    description: 'Onglets cliquables (flèches du clavier). Enfants <wf-tab label="…">, ou attribut items pour un simple sélecteur. Émet wf-change (detail.index, detail.value) quand l\'utilisateur change d\'onglet.',
    attrs: { items: 'Onglets sans panneau : A|*B|C', segmented: 'Présentation en contrôle segmenté (onglets en pastilles sur un fond)', label: 'Nom accessible de la liste d\'onglets' },
    example: `<wf-tabs>
  <wf-tab label="Général" active><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-tab>
  <wf-tab label="Sécurité"><wf-switch label="Double authentification"></wf-switch></wf-tab>
</wf-tabs>
<wf-tabs segmented label="Vue">
  <wf-tab label="Ce que verra l'utilisateur" active><wf-placeholder kind="image" height="80"></wf-placeholder></wf-tab>
  <wf-tab label="Modèle"><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-tab>
</wf-tabs>`,
    render: (el) => `<div class="wf-tabs-head${el.bool('segmented') ? ' is-segmented' : ''}" role="tablist"${el.attr('label') ? ` aria-label="${esc(el.attr('label'))}"` : ''}></div><div class="wf-tabs-body">${el.content}</div>`,
    setup(el) {
      const head = el.querySelector(':scope > .wf-tabs-head');
      const body = el.querySelector(':scope > .wf-tabs-body');
      const panels = [...body.children].filter((c) => c.localName === 'wf-tab');
      const labels = panels.length
        ? panels.map((p) => ({ label: p.getAttribute('label') || 'Onglet', active: p.hasAttribute('active') }))
        : el.list('items').map(item);
      const id = uid();
      panels.forEach((p, i) => { p.id ||= `${id}-p${i}`; p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', `${id}-t${i}`); });
      head.innerHTML = labels.map((l, i) => `<button type="button" role="tab" class="wf-tab-btn" id="${id}-t${i}"${panels[i] ? ` aria-controls="${esc(panels[i].id)}"` : ''}>${esc(l.label)}</button>`).join('');
      const btns = [...head.children];
      let cur = -1;
      const show = (i, user) => {
        btns.forEach((b, j) => { b.classList.toggle('is-active', j === i); b.setAttribute('aria-selected', String(j === i)); b.tabIndex = j === i ? 0 : -1; });
        panels.forEach((p, j) => p.classList.toggle('wf-is-hidden', j !== i));
        if (user && i !== cur) changed(el, i, labels[i].label);
        cur = i;
      };
      btns.forEach((b, i) => b.addEventListener('click', () => show(i, true)));
      roving(btns, show);
      show(Math.max(0, labels.findIndex((l) => l.active)));
      body.classList.toggle('wf-is-hidden', !panels.length);
    },
  });

  WF.define('wf-tab', {
    description: 'Panneau d\'onglet (enfant de wf-tabs).',
    attrs: { label: 'Libellé de l\'onglet', active: 'Onglet affiché au départ' },
    render: (el) => `<div class="wf-tab-panel">${el.content}</div>`,
  });

  WF.define('wf-segmented', {
    description: 'Contrôle segmenté : choix exclusif entre quelques options (vue, mode, décision), en boutons accolés. Sans option marquée, rien n\'est choisi (décision à prendre). Groupe radio accessible (flèches du clavier) ; émet wf-change (detail.index, detail.value).',
    attrs: {
      items: 'Options : [icône]Libellé, * = choisie : Garder|Écarter ou *Discuter|Proposer',
      value: 'Libellé de l\'option choisie (alternative à *)',
      label: 'Nom accessible du groupe (ce qu\'on choisit)',
      disabled: 'Désactivé (booléen)',
      block: 'Pleine largeur, options de même largeur',
    },
    example: `<wf-segmented label="Mode" items="*Discuter|Proposer"></wf-segmented>
<wf-segmented label="Commentaire obligatoire si le motif est « Autre »" items="[check]Garder|[x]Écarter"></wf-segmented>
<wf-segmented label="Vue" items="Mois|*Semaine|Liste" disabled></wf-segmented>`,
    render(el) {
      const value = el.attr('value'), off = el.bool('disabled');
      const opts = el.list('items').map(sideItem);
      const sel = opts.findIndex((o) => o.active || (value && o.label === value));
      return `<div class="wf-seg${el.bool('block') ? ' is-block' : ''}" role="radiogroup"${el.attr('label') ? ` aria-label="${esc(el.attr('label'))}"` : ''}${off ? ' aria-disabled="true"' : ''}>`
        + opts.map((o, i) => `<button type="button" role="radio" class="wf-seg-btn" aria-checked="${i === sel}" tabindex="${i === Math.max(sel, 0) ? 0 : -1}"${off ? ' disabled' : ''}>`
          + `${WF.icon(o.icon)}<span>${esc(o.label)}</span></button>`).join('') + '</div>';
    },
    setup(el) {
      const btns = [...el.querySelectorAll(':scope > .wf-seg > .wf-seg-btn')];
      const labels = el.list('items').map(sideItem).map((o) => o.label);
      const pick = (i) => {
        const was = btns.findIndex((b) => b.getAttribute('aria-checked') === 'true');
        btns.forEach((b, j) => { b.setAttribute('aria-checked', String(j === i)); b.tabIndex = j === i ? 0 : -1; });
        if (i !== was) changed(el, i, labels[i]);
      };
      btns.forEach((b, i) => b.addEventListener('click', () => pick(i)));
      roving(btns, pick);
    },
  });

  WF.define('wf-modal', {
    description: 'Fenêtre modale, dessinée dans la page (illustration d\'état) ; avec closed, cachée jusqu\'à un clic sur un élément opens="id" (prototype).',
    attrs: { title: 'Titre', closed: 'Cachée jusqu\'à son ouverture (prototype) ; nécessite un id' },
    slots: { actions: 'Boutons du pied' },
    example: `<wf-modal title="Supprimer la réservation ?">
  Cette action est définitive.
  <wf-button slot="actions">Annuler</wf-button>
  <wf-button slot="actions" danger>Supprimer</wf-button>
</wf-modal>`,
    render(el) {
      const actions = el.slotted('actions');
      return `<div class="wf-modal-scene"><div class="wf-modal" role="dialog"><header class="wf-modal-head"><strong>${esc(el.attr('title'))}</strong><button type="button" class="wf-overlay-close" aria-label="Fermer">${WF.icon('x')}</button></header>`
        + `<div class="wf-modal-body">${el.content}</div>${actions ? `<footer class="wf-modal-foot">${actions}</footer>` : ''}</div></div>`;
    },
  });

  /* ------------------------------------------------------------------ */
  /* Prototype cliquable : opens="id" ouvre une modale / un panneau      */
  /* « closed » ; fermeture par ×, fond, [closes] ou Échap.              */
  /* ------------------------------------------------------------------ */
  const closeOverlay = (host) => host && host.classList.remove('is-open');
  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    const opener = t.closest('[opens]');
    if (opener) {
      const target = document.getElementById(opener.getAttribute('opens'));
      if (target) { e.preventDefault(); target.classList.add('is-open'); }
      return;
    }
    // Rangée de tableau cliquable (wf-table href / link), sauf clic sur un contrôle de la rangée
    const row = t.closest('tr[data-href]');
    if (row && !t.closest('a, button, input, select, textarea, label, .wf-dropdown')) { window.location.href = new URL(row.dataset.href, document.baseURI).href; return; }
    const closer = t.closest('[closes], .wf-overlay-close');
    if (closer) { closeOverlay(closer.closest('wf-modal, wf-drawer')); return; }
    if (t.matches('.wf-modal-scene, .wf-drawer-scene')) closeOverlay(t.closest('wf-modal[closed], wf-drawer[closed]'));
    document.querySelectorAll('.wf-dropdown.is-open').forEach((d) => { if (!d.contains(t)) d.classList.remove('is-open'); });
  });
  document.addEventListener('keydown', (e) => {
    // Rangée de tableau cliquable atteinte au clavier : Entrée suit son lien
    if (e.key === 'Enter' && e.target instanceof Element && e.target.matches('tr[data-href]')) {
      window.location.href = new URL(e.target.dataset.href, document.baseURI).href; return;
    }
    if (e.key !== 'Escape') return;
    document.querySelectorAll('wf-modal.is-open, wf-drawer.is-open').forEach(closeOverlay);
    document.querySelectorAll('.wf-dropdown.is-open').forEach((d) => d.classList.remove('is-open'));
  });

  WF.define('wf-drawer', {
    description: 'Panneau latéral (filtres, détail, formulaire). Dessiné dans la page ; avec closed, caché jusqu\'à un clic sur un élément opens="id".',
    attrs: {
      title: 'Titre', side: 'Côté : right (défaut) ou left', width: 'Largeur du panneau en px (défaut 320)',
      height: 'Hauteur de la scène dessinée en px (défaut 320)', closed: 'Caché jusqu\'à son ouverture (prototype) ; nécessite un id',
    },
    slots: { actions: 'Boutons du pied' },
    example: `<wf-drawer title="Filtres" height="260">
  <wf-select label="Statut" options="Tous|Confirmée|Annulée"></wf-select>
  <wf-button slot="actions" primary>Appliquer</wf-button>
</wf-drawer>`,
    render(el) {
      const actions = el.slotted('actions');
      const side = el.attr('side') === 'left' ? 'left' : 'right';
      return `<div class="wf-drawer-scene is-${side}" style="--wf-drawer-h: ${el.num('height', 320)}px">`
        + `<aside class="wf-drawer" role="dialog" style="width: ${el.num('width', 320)}px"><header class="wf-modal-head"><strong>${esc(el.attr('title'))}</strong>`
        + `<button type="button" class="wf-overlay-close" aria-label="Fermer">${WF.icon('x')}</button></header>`
        + `<div class="wf-modal-body">${el.content}</div>${actions ? `<footer class="wf-modal-foot">${actions}</footer>` : ''}</aside></div>`;
    },
  });

  /* ------------------------------------------------------------------ */
  /* Parcours, menus, retours                                            */
  /* ------------------------------------------------------------------ */
  WF.define('wf-stepper', {
    description: 'Indicateur d\'étapes d\'un parcours en plusieurs temps.',
    attrs: { steps: 'Étapes : Informations|Options|Confirmation', current: 'Numéro de l\'étape en cours (à partir de 1)', vertical: 'Disposition verticale' },
    example: '<wf-stepper steps="Informations|Équipements|Confirmation" current="2"></wf-stepper>',
    render(el) {
      const cur = el.num('current', 1);
      return `<ol class="wf-stepper${el.bool('vertical') ? ' is-vertical' : ''}">${el.list('steps').map((s, i) => {
        const n = i + 1;
        const state = n < cur ? 'is-done' : n === cur ? 'is-current' : '';
        return `<li class="${state}"><span class="wf-stepper-dot">${n < cur ? WF.icon('check') : n}</span><span>${esc(unesc(s))}</span></li>`;
      }).join('')}</ol>`;
    },
  });

  WF.define('wf-dropdown', {
    description: 'Bouton qui ouvre un menu d\'actions (cliquable). Entrées : [icône]Libellé@lien, « - » = séparateur, « ! » devant = action dangereuse.',
    attrs: {
      label: 'Libellé du bouton (sinon bouton icône)', icon: 'Icône du bouton (défaut more sans libellé)',
      items: 'Entrées : [edit]Modifier@#|[copy]Dupliquer|-|![trash]Supprimer', open: 'Menu ouvert (illustration d\'état)',
      align: 'Alignement du menu : left (défaut) ou right', primary: 'Bouton principal', ghost: 'Bouton discret',
    },
    example: '<wf-dropdown label="Actions" items="[edit]Modifier@#|[download]Exporter|-|![trash]Supprimer" open></wf-dropdown>',
    render(el) {
      const label = el.attr('label');
      const icon = el.attr('icon', label ? '' : 'more');
      const v = el.bool('primary') ? ' wf-btn-primary' : el.bool('ghost') ? ' wf-btn-ghost' : '';
      const rows = el.list('items').map((raw) => {
        if (/^-+$/.test(raw)) return '<li class="wf-dropdown-sep" role="separator"></li>';
        const danger = raw.startsWith('!');
        const it = sideItem(danger ? raw.slice(1) : raw);
        return `<li><a class="wf-dropdown-item${danger ? ' is-danger' : ''}${it.active ? ' is-active' : ''}"${it.href ? ` href="${esc(it.href)}"` : ''}>${WF.icon(it.icon)}<span>${esc(it.label)}</span></a></li>`;
      }).join('');
      return `<div class="wf-dropdown${el.bool('open') ? ' is-open' : ''}${el.attr('align') === 'right' ? ' is-right' : ''}">`
        + `<button type="button" class="wf-btn${v}${label ? '' : ' wf-btn-icon'}" aria-haspopup="menu">${WF.icon(icon)}${label ? `<span>${esc(label)}</span>${WF.icon('chevron-down')}` : ''}</button>`
        + `<ul class="wf-dropdown-menu" role="menu">${rows}</ul></div>`;
    },
    setup(el) {
      const box = el.querySelector(':scope > .wf-dropdown');
      box.querySelector(':scope > button').addEventListener('click', () => {
        const open = !box.classList.contains('is-open');
        document.querySelectorAll('.wf-dropdown.is-open').forEach((d) => d.classList.remove('is-open'));
        box.classList.toggle('is-open', open);
      });
    },
  });

  const TOAST_ICON = { info: 'info', success: 'check', warning: 'warning', error: 'x' };
  WF.define('wf-toast', {
    description: 'Notification passagère (succès, erreur…). Dessinée dans la page ; floating la place en haut à droite de l\'écran.',
    attrs: { variant: 'info (défaut), success, warning, error', title: 'Titre', floating: 'Position fixe en haut à droite', closable: 'Affiche une croix de fermeture' },
    slots: { actions: 'Action (ex. « Annuler »)' },
    example: '<wf-toast variant="success" title="Réservation enregistrée" closable>La salle A1 est réservée le 30/11.<wf-button slot="actions" ghost>Annuler</wf-button></wf-toast>',
    render(el) {
      const v = el.attr('variant', 'info');
      const actions = el.slotted('actions');
      return `<div class="wf-toast wf-toast-${esc(v)}${el.bool('floating') ? ' is-floating' : ''}" role="status">${WF.icon(TOAST_ICON[v] || 'info')}`
        + `<div class="wf-toast-body">${el.attr('title') ? `<strong>${esc(el.attr('title'))}</strong>` : ''}${el.content.trim() ? `<div>${el.content}</div>` : ''}</div>`
        + `${actions ? `<div class="wf-toast-actions">${actions}</div>` : ''}${el.bool('closable') ? `<span class="wf-toast-close">${WF.icon('x')}</span>` : ''}</div>`;
    },
  });

  /* ------------------------------------------------------------------ */
  /* Contenus                                                            */
  /* ------------------------------------------------------------------ */
  const initials = (name) => String(name || '?').trim().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '').charAt(0)).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
  WF.define('wf-avatar', {
    description: 'Avatar : initiales d\'un nom ou photo fictive, avec statut optionnel.',
    attrs: { name: 'Nom (initiales affichées)', photo: 'Photo fictive (zone image barrée)', size: 'sm, md (défaut), lg ou taille en px', status: 'online, busy, away, offline' },
    example: '<wf-avatar name="Awa Diop" status="online"></wf-avatar> <wf-avatar name="Koffi Mensah" size="lg"></wf-avatar> <wf-avatar photo size="lg"></wf-avatar> <wf-avatar name="Ana" size="sm"></wf-avatar>',
    render(el) {
      const sizes = { sm: 28, md: 40, lg: 56 };
      const s = sizes[el.attr('size', 'md')] || el.num('size', 40);
      const inner = el.bool('photo')
        ? '<svg class="wf-ph-x" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="0" x2="100" y2="100" vector-effect="non-scaling-stroke"/><line x1="100" y1="0" x2="0" y2="100" vector-effect="non-scaling-stroke"/></svg>'
        : esc(initials(el.attr('name')));
      const st = el.attr('status');
      return `<span class="wf-avatar${el.bool('photo') ? ' is-photo' : ''}" style="--wf-avatar: ${s}px"${el.attr('name') ? ` title="${esc(el.attr('name'))}"` : ''}>${inner}`
        + `${st ? `<span class="wf-avatar-status is-${esc(st)}"></span>` : ''}</span>`;
    },
  });

  WF.define('wf-list', {
    description: 'Liste d\'éléments. Contenu : une ligne par élément, « Titre | Sous-titre | À droite » (HTML autorisé ; Titre@lien pour un lien ; *Titre = élément sélectionné). Sans contenu : lignes fictives.',
    attrs: { avatar: 'Avatar (initiales du titre) devant chaque élément', icon: 'Icône devant chaque élément', rows: 'Nombre de lignes fictives (défaut 3)', chevron: 'Chevron à droite (éléments cliquables)' },
    example: `<wf-list avatar chevron>
  Awa Diop | Comité de pilotage · 30/11 | <wf-badge variant="success">Confirmée</wf-badge>
  *Koffi Mensah | Revue de sprint · 30/11 | <wf-badge variant="warning">En attente</wf-badge>
</wf-list>`,
    render(el) {
      const lines = el.content.split('\n').map((l) => l.trim()).filter(Boolean);
      const lead = (title) => (el.bool('avatar') ? `<span class="wf-avatar" style="--wf-avatar: 36px">${esc(initials(title.replace(/<[^>]*>/g, '')))}</span>` : WF.icon(el.attr('icon')));
      const end = el.bool('chevron') ? WF.icon('chevron-right') : '';
      const rows = lines.length
        ? lines.map((l) => {
          const [t = '', sub = '', right = ''] = splitCells(l);
          const it = item(t);
          const title = it.href ? `<a href="${esc(it.href)}">${it.label}</a>` : it.label;
          return `<li class="wf-list-item${it.active ? ' is-selected' : ''}"${it.active ? ' aria-current="true"' : ''}>${lead(it.label)}<div class="wf-list-text"><div class="wf-list-title">${title}</div>${sub ? `<div class="wf-list-sub">${unescHtml(sub)}</div>` : ''}</div>`
            + `${right ? `<div class="wf-list-end">${unescHtml(right)}</div>` : ''}${end}</li>`;
        })
        : Array.from({ length: el.num('rows', 3) }, (_, i) => `<li class="wf-list-item">${el.bool('avatar') ? '<span class="wf-avatar" style="--wf-avatar: 36px"></span>' : WF.icon(el.attr('icon'))}`
          + `<div class="wf-list-text"><span class="wf-skel" style="width:${PH_W[i % PH_W.length] * 0.5}%"></span><span class="wf-skel" style="width:${PH_W[(i + 2) % PH_W.length] * 0.8}%"></span></div>${end}</li>`);
      return `<ul class="wf-list">${rows.join('')}</ul>`;
    },
  });

  WF.define('wf-accordion', {
    description: 'Section repliable (cliquable). Plusieurs wf-accordion à la suite forment un accordéon.',
    attrs: { title: 'Titre de la section', subtitle: 'Texte secondaire à droite du titre', open: 'Section dépliée au départ' },
    example: `<wf-accordion title="Livraison" open><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-accordion>
<wf-accordion title="Paiement" subtitle="Carte, virement"><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-accordion>`,
    render: (el) => `<details class="wf-accordion"${el.bool('open') ? ' open' : ''}><summary><span class="wf-accordion-title">${esc(el.attr('title'))}</span>`
      + `${el.attr('subtitle') ? `<span class="wf-accordion-sub">${esc(el.attr('subtitle'))}</span>` : ''}${WF.icon('chevron-down')}</summary><div class="wf-accordion-body">${el.content}</div></details>`,
  });

  WF.define('wf-progress', {
    description: 'Barre (ou anneau) de progression.',
    attrs: { value: 'Valeur (défaut 0)', max: 'Maximum (défaut 100)', label: 'Libellé', variant: 'primary (défaut), success, warning, error', circle: 'Anneau au lieu d\'une barre', 'show-value': 'Affiche le pourcentage' },
    example: '<wf-progress label="Profil complété" value="70" show-value></wf-progress>\n<wf-progress value="45" circle show-value variant="warning"></wf-progress>',
    render(el) {
      const max = el.num('max', 100) || 100;
      const pct = Math.max(0, Math.min(100, Math.round((el.num('value', 0) / max) * 100)));
      const v = esc(el.attr('variant', 'primary'));
      const txt = el.bool('show-value') ? `<span class="wf-progress-value">${pct} %</span>` : '';
      const label = el.attr('label') ? `<span class="wf-progress-label">${esc(el.attr('label'))}</span>` : '';
      if (el.bool('circle')) return `<div class="wf-progress is-circle wf-progress-${v}" style="--wf-pct: ${pct}"><div class="wf-progress-ring">${txt}</div>${label}</div>`;
      return `<div class="wf-progress wf-progress-${v}">${label || txt ? `<div class="wf-progress-head">${label}${txt}</div>` : ''}`
        + `<div class="wf-progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div class="wf-progress-bar" style="width: ${pct}%"></div></div></div>`;
    },
  });

  /* ------------------------------------------------------------------ */
  /* Graphique (SVG sans dépendance)                                     */
  /* ------------------------------------------------------------------ */
  /* Nombre écrit à la française ou à l'anglaise : espaces (insécables compris) ignorés, virgule ou point décimal.
     Rend null si la cellule n'est pas un nombre (une cellule vide vaut 0). */
  const chartNum = (s) => {
    const t = String(s ?? '').replace(/<[^>]*>/g, '').replace(/[\s  ]/g, '').replace(',', '.');
    if (t === '') return 0;
    return /^[-−]?\d+(\.\d+)?$/.test(t) ? parseFloat(t.replace('−', '-')) : null;
  };
  /* Valeurs rondes de l'axe : un pas de 1, 2, 2,5 (sauf valeurs entières) ou 5 × 10^k, quatre intervalles environ, zéro compris. */
  const chartTicks = (lo, hi, int) => {
    lo = Math.min(0, lo); hi = Math.max(0, hi);
    if (lo === hi) hi = 1;
    const raw = (hi - lo) / 4, pow = 10 ** Math.floor(Math.log10(raw));
    // Valeurs entières (des comptes) : pas entier, sans 2,5
    const step = Math.max(int ? 1 : 0, (int ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]).map((m) => m * pow).find((s) => s >= raw - 1e-12));
    const min = Math.floor(lo / step + 1e-9) * step, max = Math.ceil(hi / step - 1e-9) * step;
    const ticks = [];
    for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.round(v * 1e9) / 1e9);
    return { min, max, ticks };
  };
  const chartFmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  /* Rectangle dont seule l'extrémité opposée à l'axe est arrondie (r = 4). */
  const chartBar = (x, y, w, h, dir) => {
    if (w <= 0 || h <= 0) return '';
    const flat = dir.endsWith('-flat');
    dir = dir.replace('-flat', '');
    const r = flat ? 0 : Math.min(4, w / 2, h / 2);
    const f = (n) => Math.round(n * 100) / 100;
    if (dir === 'up') return `M${f(x)},${f(y + h)}V${f(y + r)}Q${f(x)},${f(y)} ${f(x + r)},${f(y)}H${f(x + w - r)}Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + r)}V${f(y + h)}Z`;
    if (dir === 'down') return `M${f(x)},${f(y)}V${f(y + h - r)}Q${f(x)},${f(y + h)} ${f(x + r)},${f(y + h)}H${f(x + w - r)}Q${f(x + w)},${f(y + h)} ${f(x + w)},${f(y + h - r)}V${f(y)}Z`;
    if (dir === 'right') return `M${f(x)},${f(y)}H${f(x + w - r)}Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + r)}V${f(y + h - r)}Q${f(x + w)},${f(y + h)} ${f(x + w - r)},${f(y + h)}H${f(x)}Z`;
    return `M${f(x + w)},${f(y)}H${f(x + r)}Q${f(x)},${f(y)} ${f(x)},${f(y + r)}V${f(y + h - r)}Q${f(x)},${f(y + h)} ${f(x + r)},${f(y + h)}H${f(x + w)}Z`;
  };
  /* Libellé du contenu (HTML) en texte brut : balises retirées, entités décodées ; il est ré-échappé à l'injection. */
  const chartText = (html) => {
    const t = document.createElement('textarea');
    t.innerHTML = String(html).replace(/<[^>]*>/g, '');
    return t.value.trim();
  };
  const CHART_DEMO = [['A', 4, 2, 3], ['B', 7, 3, 1], ['C', 5, 4, 2], ['D', 9, 2, 4], ['E', 6, 5, 3]];

  WF.define('wf-chart', {
    description: 'Graphique simple dessiné en SVG : barres, courbe ou secteurs. Contenu : une ligne par catégorie, « Libellé | valeur [| valeur…] » (une valeur par série ; \\| pour une barre dans un libellé). Sans contenu : données fictives. Couleurs attribuées dans l\'ordre des séries (--wf-chart-1 à --wf-chart-6).',
    attrs: {
      kind: 'bar (défaut), line, pie',
      label: 'Titre du graphique (aussi son nom accessible)',
      series: 'Noms des séries, séparés par | (une colonne de valeurs chacune)',
      height: 'Hauteur en px (défaut 200)',
      horizontal: 'Barres horizontales (libellés longs)',
      stacked: 'Barres empilées (plusieurs séries)',
      values: 'Affiche les valeurs sur les barres, les points ou les parts',
      unit: 'Unité ajoutée aux valeurs affichées (ex. j, %)',
      empty: 'Message d\'état vide (affiché si le contenu n\'a aucune ligne)',
    },
    example: `<wf-chart kind="bar" label="Jours ouvrés d'absence par service" values unit="j">
  Service des études | 2
  Service logistique | 9
  Direction | 4
</wf-chart>
<wf-chart kind="bar" stacked series="Congé annuel|Maladie|Congé exceptionnel" label="Jours pris par année">
  2026 | 6 | 0 | 0
  2027 | 5 | 3 | 2
</wf-chart>
<wf-chart kind="bar" horizontal values label="Demandes par état">
  Brouillon | 1
  Soumise | 1
  Validée | 4
  Refusée | 1
</wf-chart>
<wf-chart kind="line" label="Demandes par mois" series="2026|2027"></wf-chart>
<wf-chart kind="pie" label="Répartition par type" values>
  Congé annuel | 11
  Maladie | 3
  Congé exceptionnel | 2
</wf-chart>`,
    render(el) {
      const kind = ['line', 'pie'].includes(el.attr('kind')) ? el.attr('kind') : 'bar';
      const title = el.attr('label');
      const unit = el.attr('unit');
      const showValues = el.bool('values');
      const fmt = (v) => chartFmt(v) + (unit ? ` ${unit}` : '');
      const lines = el.content.split('\n').map((l) => l.trim()).filter(Boolean);
      const bad = [];
      let rows = lines.map((l) => {
        const [lab = '', ...cells] = splitCells(l);
        return { label: chartText(unescHtml(lab)), values: cells.map((c) => { const n = chartNum(c); if (n === null) bad.push(c); return n ?? 0; }) };
      });
      let names = el.list('series').map(unesc);
      const fig = (body, legend) => `<figure class="wf-chart wf-chart-${kind}" role="img" aria-label="${esc([title, summary()].filter(Boolean).join(' — '))}">`
        + `${title ? `<figcaption class="wf-chart-title">${esc(title)}</figcaption>` : ''}${body}${legend || ''}`
        + `${bad.length ? `<span class="wf-broken">⚠ Valeur illisible : ${bad.map((b) => `« ${esc(b)} »`).join(', ')} (comptée 0)</span>` : ''}</figure>`;
      const summary = () => rows.map((r) => `${r.label} : ${r.values.map(fmt).join(', ')}`).join(' ; ');
      if (!lines.length && el.attr('empty')) {
        rows = [];
        return fig(`<div class="wf-chart-empty">${esc(el.attr('empty'))}</div>`);
      }
      if (!lines.length) {
        const k = kind === 'pie' ? 1 : Math.max(1, Math.min(3, names.length || 1));
        rows = CHART_DEMO.slice(0, kind === 'pie' ? 3 : 5).map(([label, ...v]) => ({ label, values: v.slice(0, k) }));
      }
      const k = Math.max(1, kind === 'pie' ? 1 : names.length, ...rows.map((r) => (kind === 'pie' ? 1 : r.values.length)));
      rows.forEach((r) => { while (r.values.length < k) r.values.push(0); });
      names = Array.from({ length: k }, (_, i) => names[i] || (k > 1 ? `Série ${i + 1}` : ''));
      const ci = (i) => `wf-chart-c${Math.min(i, 5) + 1}${i >= 6 ? ' is-hatched' : ''}`;
      const hatch = (i) => (i >= 6 || i % 3 ? ` wf-chart-h${i >= 6 ? 1 : i % 3}${i >= 6 ? ' is-forced' : ''}` : '');
      const pid = uid();
      const defs = `<defs><pattern id="${pid}-h1" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6"/></pattern>`
        + `<pattern id="${pid}-h2" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(135)"><line x1="0" y1="0" x2="0" y2="6"/></pattern></defs>`;
      const mark = (d, i, tip) => {
        const h = hatch(i);
        return `<path class="wf-chart-mark ${ci(i)}" d="${d}"><title>${esc(tip)}</title></path>`
          + (h ? `<path class="wf-chart-hatch${h}" d="${d}" fill="url(#${pid}-h${h.includes('h2') ? 2 : 1})" aria-hidden="true"/>` : '');
      };
      const legendOf = (labels, withValues) => (labels.length > 1 || kind === 'pie'
        ? `<div class="wf-chart-legend">${labels.map((n, i) => `<span class="wf-chart-key"><i class="${ci(i)}${hatch(i)}"></i>${esc(n)}${withValues ? ` <b>${esc(fmt(withValues[i]))}</b>` : ''}</span>`).join('')}</div>` : '');
      // Largeur du viewBox = largeur affichée (une unité ≈ un pixel : texte lisible à toute taille) ; 600 si inconnue
      const W = Math.max(280, Math.min(1400, Math.round((el.clientWidth || 600) / 10) * 10));
      el._wfChartW = W;
      const H = Math.max(80, el.num('height', 200));
      const tip = (r, i) => `${r.label}${k > 1 ? ` · ${names[i]}` : ''} : ${fmt(r.values[i])}`;

      if (kind === 'pie') {
        const parts = rows.map((r, i) => ({ r, i, v: r.values[0] })).filter((p) => p.v > 0);
        const sum = parts.reduce((s, p) => s + p.v, 0);
        const cx = W / 2, cy = H / 2, R = H / 2 - 6, r0 = R * 0.6;
        let a = -Math.PI / 2, body = '';
        const pt = (rad, ang) => `${(cx + rad * Math.cos(ang)).toFixed(2)},${(cy + rad * Math.sin(ang)).toFixed(2)}`;
        for (const p of parts) {
          const span = (p.v / sum) * Math.PI * 2, gap = parts.length > 1 ? Math.min(0.02, span / 4) : 0;
          const a0 = a + gap / 2, a1 = a + span - gap / 2, big = a1 - a0 > Math.PI ? 1 : 0;
          const d = span >= Math.PI * 2 - 1e-9
            ? `M${pt(R, -Math.PI / 2)}A${R},${R} 0 1 1 ${pt(R, Math.PI * 1.5 - 1e-4)}ZM${pt(r0, -Math.PI / 2)}A${r0},${r0} 0 1 0 ${pt(r0, Math.PI * 1.5 - 1e-4)}Z`
            : `M${pt(R, a0)}A${R},${R} 0 ${big} 1 ${pt(R, a1)}L${pt(r0, a1)}A${r0},${r0} 0 ${big} 0 ${pt(r0, a0)}Z`;
          body += mark(d, p.i, tip(p.r, 0));
          a += span;
        }
        if (!parts.length) body = `<circle class="wf-chart-grid" cx="${cx}" cy="${cy}" r="${(R + r0) / 2}" fill="none" stroke-width="${R - r0}"/>`;
        if (showValues && parts.length) body += `<text class="wf-chart-total" x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central">${esc(fmt(sum))}</text>`;
        return fig(`<svg class="wf-chart-svg" viewBox="0 0 ${W} ${H}" style="aspect-ratio:${W}/${H}">${defs}${body}</svg>`,
          legendOf(rows.map((r) => r.label), showValues ? rows.map((r) => r.values[0]) : null));
      }

      const horizontal = kind === 'bar' && el.bool('horizontal');
      const stacked = kind === 'bar' && el.bool('stacked') && k > 1;
      let lo = 0, hi = 0;
      for (const r of rows) {
        if (stacked) {
          lo = Math.min(lo, r.values.filter((v) => v < 0).reduce((s, v) => s + v, 0));
          hi = Math.max(hi, r.values.filter((v) => v > 0).reduce((s, v) => s + v, 0));
        } else for (const v of r.values) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      }
      const { min, max, ticks } = chartTicks(lo, hi, rows.every((r) => r.values.every(Number.isInteger)));
      const longest = Math.max(1, ...rows.map((r) => r.label.length));
      const left = horizontal ? Math.min(200, Math.max(48, longest * 7 + 12)) : Math.max(28, Math.max(...ticks.map((t) => fmt(t).length)) * 7 + 8);
      const top = showValues ? 18 : 8, right = horizontal ? (showValues ? 44 : 14) : 8, bottom = 22;
      const pw = W - left - right, ph = H - top - bottom;
      const n = Math.max(1, rows.length), band = (horizontal ? ph : pw) / n;
      // Position d'une valeur sur l'axe des valeurs
      const pos = (v) => (horizontal ? left + ((v - min) / (max - min)) * pw : top + ph - ((v - min) / (max - min)) * ph);
      const zero = pos(0);
      let grid = '';
      for (const t of ticks) {
        const p = pos(t).toFixed(2);
        grid += horizontal
          ? `<line class="wf-chart-grid${t === 0 ? ' is-zero' : ''}" x1="${p}" x2="${p}" y1="${top}" y2="${top + ph}"/><text class="wf-chart-tick" x="${p}" y="${H - 6}" text-anchor="middle">${esc(fmt(t))}</text>`
          : `<line class="wf-chart-grid${t === 0 ? ' is-zero' : ''}" x1="${left}" x2="${W - right}" y1="${p}" y2="${p}"/><text class="wf-chart-tick" x="${left - 6}" y="${p}" text-anchor="end" dominant-baseline="central">${esc(fmt(t))}</text>`;
      }
      // Libellés des catégories (tronqués si la place manque ; le libellé complet reste dans l'infobulle)
      const maxChars = horizontal ? Math.floor((left - 10) / 7) : Math.max(3, Math.floor(band / 7));
      const cut = (s) => (s.length > maxChars ? `${s.slice(0, Math.max(1, maxChars - 1))}…` : s);
      let cats = '', marks = '', labels = '';
      rows.forEach((r, j) => {
        const c = (horizontal ? top : left) + band * (j + 0.5);
        cats += horizontal
          ? `<text class="wf-chart-cat" x="${left - 8}" y="${c.toFixed(2)}" text-anchor="end" dominant-baseline="central"><title>${esc(r.label)}</title>${esc(cut(r.label))}</text>`
          : `<text class="wf-chart-cat" x="${c.toFixed(2)}" y="${H - 6}" text-anchor="middle"><title>${esc(r.label)}</title>${esc(cut(r.label))}</text>`;
      });
      if (kind === 'line') {
        for (let i = 0; i < k; i++) {
          const pts = rows.map((r, j) => [left + band * (j + 0.5), pos(r.values[i])]);
          marks += `<polyline class="wf-chart-line ${ci(i)}" fill="none" points="${pts.map((p) => p.map((x) => x.toFixed(2)).join(',')).join(' ')}"/>`;
          rows.forEach((r, j) => {
            marks += `<circle class="wf-chart-point ${ci(i)}" cx="${pts[j][0].toFixed(2)}" cy="${pts[j][1].toFixed(2)}" r="4"><title>${esc(tip(r, i))}</title></circle>`;
            if (showValues) labels += `<text class="wf-chart-value" x="${pts[j][0].toFixed(2)}" y="${(pts[j][1] - 9).toFixed(2)}" text-anchor="middle">${esc(fmt(r.values[i]))}</text>`;
          });
        }
      } else {
        const inner = band * (stacked || k === 1 ? 0.6 : 0.78);
        const bw = Math.max(2, Math.min(stacked || k === 1 ? 48 : 32, stacked ? inner : (inner - 2 * (k - 1)) / k));
        rows.forEach((r, j) => {
          const c = (horizontal ? top : left) + band * (j + 0.5);
          let up = 0, down = 0;
          const groupW = stacked ? bw : bw * k + 2 * (k - 1);
          const lastUp = stacked ? r.values.map((v, i) => (v > 0 ? i : -1)).reduce((a, b) => Math.max(a, b), -1) : -1;
          const lastDown = stacked ? r.values.map((v, i) => (v < 0 ? i : -1)).reduce((a, b) => Math.max(a, b), -1) : -1;
          r.values.forEach((v, i) => {
            if (!v) return;
            const off = stacked ? c - bw / 2 : c - groupW / 2 + i * (bw + 2);
            let from, to;
            if (stacked) {
              if (v > 0) { from = up; to = up + v; up = to; } else { from = down; to = down + v; down = to; }
            } else { from = 0; to = v; }
            let a = pos(from), b = pos(to);
            // 2 px d'écart entre segments empilés (sauf contre l'axe)
            const gap = stacked && from !== 0 ? 2 : 0;
            const outer = !stacked || i === (v > 0 ? lastUp : lastDown);
            const rounded = (d) => (outer ? d : `${d}-flat`);
            let d;
            if (horizontal) {
              if (v > 0) { a += gap; d = chartBar(a, off, b - a, bw, rounded('right')); } else { a -= gap; d = chartBar(b, off, a - b, bw, rounded('left')); }
            } else if (v > 0) { a -= gap; d = chartBar(off, b, bw, a - b, rounded('up')); } else { a += gap; d = chartBar(off, a, bw, b - a, rounded('down')); }
            if (d) marks += mark(d, i, tip(r, i));
            if (showValues && !stacked) {
              labels += horizontal
                ? `<text class="wf-chart-value" x="${(v > 0 ? b + 4 : b - 4).toFixed(2)}" y="${(off + bw / 2).toFixed(2)}" text-anchor="${v > 0 ? 'start' : 'end'}" dominant-baseline="central">${esc(fmt(v))}</text>`
                : `<text class="wf-chart-value" x="${(off + bw / 2).toFixed(2)}" y="${(v > 0 ? b - 5 : b + 13).toFixed(2)}" text-anchor="middle">${esc(fmt(v))}</text>`;
            }
          });
          if (showValues && stacked) {
            const t = r.values.reduce((s, v) => s + v, 0), end = pos(t >= 0 ? up : down);
            labels += horizontal
              ? `<text class="wf-chart-value" x="${(end + (t >= 0 ? 4 : -4)).toFixed(2)}" y="${c.toFixed(2)}" text-anchor="${t >= 0 ? 'start' : 'end'}" dominant-baseline="central">${esc(fmt(t))}</text>`
              : `<text class="wf-chart-value" x="${c.toFixed(2)}" y="${(end + (t >= 0 ? -5 : 13)).toFixed(2)}" text-anchor="middle">${esc(fmt(t))}</text>`;
          }
        });
      }
      const axis = horizontal
        ? `<line class="wf-chart-axis" x1="${zero.toFixed(2)}" x2="${zero.toFixed(2)}" y1="${top}" y2="${top + ph}"/>`
        : `<line class="wf-chart-axis" x1="${left}" x2="${W - right}" y1="${zero.toFixed(2)}" y2="${zero.toFixed(2)}"/>`;
      return fig(`<svg class="wf-chart-svg" viewBox="0 0 ${W} ${H}" style="aspect-ratio:${W}/${H}">${defs}${grid}${marks}${axis}${cats}${labels}</svg>`, legendOf(names));
    },
    setup(el) {
      // Redessine quand la largeur change nettement (fenêtre, appareil, onglet affiché)
      if (el._wfChartRO || typeof ResizeObserver === 'undefined') return;
      el._wfChartRO = new ResizeObserver(() => {
        const w = el.clientWidth;
        if (w && el._wfChartW && Math.abs(Math.max(280, Math.min(1400, Math.round(w / 10) * 10)) - el._wfChartW) >= 40) el._wfRender();
      });
      el._wfChartRO.observe(el);
    },
  });

  /* Calendrier : dates en heure locale « murale » (sans fuseau), comptées en jours depuis le 1er janvier 1970 */
  const CAL_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/;
  const CAL_DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
  const CAL_MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  /** "2027-01-06" ou "2027-01-06T09:00" → { day, min } (min = null pour une date) ; null si illisible */
  const calParse = (s) => {
    const m = CAL_RE.exec(String(s ?? '').trim());
    if (!m) return null;
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    const day = Date.UTC(y, mo - 1, d) / 864e5;
    const back = new Date(day * 864e5);
    if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
    if (m[4] === undefined) return { day, min: null };
    if (+m[4] > 23 || +m[5] > 59) return null;
    return { day, min: +m[4] * 60 + +m[5] };
  };
  /** Jour → { y, m (0-11), d, wd (0 = lundi) } */
  const calYmd = (day) => { const t = new Date(day * 864e5); return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), wd: (t.getUTCDay() + 6) % 7 }; };
  const calNth = (d) => (d === 1 ? '1er' : String(d));
  const calDayName = (day, year = true) => { const t = calYmd(day); return `${CAL_DAYS[t.wd]} ${calNth(t.d)} ${CAL_MONTHS[t.m]}${year ? ` ${t.y}` : ''}`; };
  const calTime = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  /** Titre de la période : « janvier 2027 », « semaine du 4 au 10 janvier 2027 » */
  const calPeriodTitle = (view, p0, p1) => {
    const a = calYmd(p0), b = calYmd(p1);
    if (view !== 'week') return `${CAL_MONTHS[a.m]} ${a.y}`;
    if (a.y !== b.y) return `semaine du ${calNth(a.d)} ${CAL_MONTHS[a.m]} ${a.y} au ${calNth(b.d)} ${CAL_MONTHS[b.m]} ${b.y}`;
    if (a.m !== b.m) return `semaine du ${calNth(a.d)} ${CAL_MONTHS[a.m]} au ${calNth(b.d)} ${CAL_MONTHS[b.m]} ${b.y}`;
    return `semaine du ${calNth(a.d)} au ${calNth(b.d)} ${CAL_MONTHS[a.m]} ${a.y}`;
  };
  /** Ordre des éléments (jour, empilement) : début croissant, fin décroissante, libellé à la française, rang dans le contenu */
  const calOrder = (x, y) => x.from - y.from || y.to - x.to || x.label.localeCompare(y.label, 'fr') || x.n - y.n;
  const CAL_DEMO = [['Réunion d\'équipe', 1, 0, 540, 600], ['Atelier', 3, 5], ['Formation', 10, 10], ['Comité', 10, 10, 840, 960], ['Déplacement', 17, 18], ['Point projet', 23, 23, 600, 660]];
  const CAL_DEMO_WEEK = [['Réunion d\'équipe', 0, 0, 540, 600], ['Atelier', 1, 2], ['Formation', 3, 3], ['Comité', 3, 3, 840, 960], ['Point projet', 4, 4, 600, 660]];

  WF.define('wf-calendar', {
    description: 'Calendrier : éléments placés sur des jours (vue mois, semaine ou liste) ; avec lanes, planning (une rangée par ligne, les jours en colonnes). '
      + 'Contenu : une ligne par élément, « début | fin | libellé [| ligne] [| série] » (AAAA-MM-JJ, ou AAAA-MM-JJTHH:MM en heure locale ; fin vide = un jour ou un instant ; '
      + 'fin d\'une date incluse, fin d\'une date-heure exclue ; Libellé@lien ; * devant = élément sélectionné ; \\| dans un libellé). '
      + 'La cellule « ligne » existe si lanes est donné, « série » si series est donné. Sans contenu : éléments fictifs. Couleurs dans l\'ordre des séries (--wf-chart-1 à --wf-chart-6).',
    attrs: {
      view: 'month (défaut), week, list',
      date: 'Un jour de la période affichée (AAAA-MM-JJ) ; défaut : today, sinon le jour du premier élément',
      today: 'Jour marqué « aujourd\'hui » (AAAA-MM-JJ) ; aucun par défaut (rendu déterministe)',
      lanes: 'Lignes du planning, dans l\'ordre : Baobab|Teranga ; une rangée par ligne, les jours en colonnes',
      series: 'Séries de couleur, dans l\'ordre (couleur = rang) : Brouillon|Soumise|Validée',
      label: 'Titre du calendrier (aussi son nom accessible)',
      empty: 'Message si aucun élément (contenu vide)',
    },
    example: `<wf-calendar view="month" date="2027-01-04" today="2027-01-04" label="Absences de janvier" series="Brouillon|Soumise|Validée">
  2026-12-28 | 2027-01-05 | Fatou Ndiaye — congé | Validée
  2027-01-11 | 2027-01-13 | Mariama Ba — maladie | Validée
  2027-01-18 | 2027-01-22 | Awa Diop — formation | Soumise
  2027-01-25 | 2027-02-05 | Moussa Fall — congé annuel@#conge-moussa | Soumise
  2027-01-18T09:00 | 2027-01-18T12:00 | Entretien annuel | Brouillon
</wf-calendar>
<wf-calendar view="week" date="2027-01-04" today="2027-01-04" label="Planning des salles" lanes="Baobab|Teranga|Salle du conseil" series="Brouillon|Soumise|Validée|Rejetée">
  2027-01-05T10:00 | 2027-01-05T11:00 | Point projet SI@#point-projet | Baobab | Soumise
  *2027-01-06T09:00 | 2027-01-06T12:00 | Comité de direction | Teranga | Validée
  2027-01-07 | 2027-01-08 | Séminaire | Teranga | Brouillon
</wf-calendar>
<wf-calendar view="list" date="2027-01-04" label="Prochaines réservations" lanes="Baobab|Teranga">
  2027-01-05T10:00 | 2027-01-05T11:00 | Point projet SI | Baobab
  2027-01-06T09:00 | 2027-01-06T12:00 | Comité de direction | Teranga
</wf-calendar>`,
    render(el) {
      const view = ['week', 'list'].includes(el.attr('view')) ? el.attr('view') : 'month';
      const lanes = el.list('lanes').map(unesc), series = el.list('series').map(unesc);
      const hasLanes = el.hasAttribute('lanes'), hasSeries = el.hasAttribute('series');
      const title = el.attr('label');
      const lines = el.content.split('\n').map((l) => l.trim()).filter(Boolean);
      const bad = [];
      const today = calParse(el.attr('today'))?.day ?? null;
      // Éléments : jours touchés [first, last] et bornes en minutes [from, to] pour l'ordre
      const toItem = (n, label, href, selected, s, e, lane, serie) => {
        const timed = s.min !== null;
        if (e && (e.min !== null) !== timed) { bad.push(`« ${label} » : début et fin de natures différentes`); e = null; }
        const from = s.day * 1440 + (timed ? s.min : 0);
        let to, last;
        if (timed) {
          const end = e ? e.day * 1440 + e.min : from;
          to = end > from ? end : from;
          last = end > from ? Math.floor((end - 1) / 1440) : s.day;
        } else {
          last = e && e.day >= s.day ? e.day : s.day;
          to = (last + 1) * 1440;
        }
        return { n, label, href, selected, timed, first: s.day, last, from, to, startMin: timed ? s.min : null, endMin: timed && to > from ? to % 1440 : null, lane, serie };
      };
      let items = [];
      lines.forEach((l, n) => {
        const selected = l.startsWith('*');
        const cells = splitCells(selected ? l.slice(1) : l);
        const [rs = '', re = '', rl = ''] = cells;
        let k = 3;
        const lane = hasLanes ? chartText(unescHtml(cells[k++] ?? '')) : '';
        const serie = hasSeries ? chartText(unescHtml(cells[k++] ?? '')) : '';
        const it = item(rl);
        const label = chartText(it.label), href = it.href ? chartText(it.href) : null;
        const s = calParse(chartText(rs)), e = chartText(re) ? calParse(chartText(re)) : null;
        if (!s) { bad.push(`« ${label || l} » : début illisible (${chartText(rs) || 'vide'})`); return; }
        if (chartText(re) && !e) bad.push(`« ${label} » : fin illisible (${chartText(re)})`);
        items.push(toItem(n, label, href, selected, s, e, lane, serie));
      });
      // Période affichée : mois civil (mois, liste) ou semaine du lundi au dimanche
      const anchor = calParse(el.attr('date'))?.day ?? today ?? items[0]?.first ?? Math.floor(Date.now() / 864e5);
      const a = calYmd(anchor);
      let p0, p1;
      if (view === 'week') { p0 = anchor - a.wd; p1 = p0 + 6; } else {
        p0 = Date.UTC(a.y, a.m, 1) / 864e5;
        p1 = Date.UTC(a.y, a.m + 1, 1) / 864e5 - 1;
      }
      if (!lines.length && !el.attr('empty')) {
        // Éléments fictifs, placés dans la période
        (view === 'week' ? CAL_DEMO_WEEK : CAL_DEMO).forEach(([label, d0, d1, m0, m1], n) => {
          const s = { day: p0 + d0, min: m0 ?? null }, e = { day: p0 + d1, min: m1 ?? null };
          items.push(toItem(n, label, null, false, s, m0 === undefined && d0 === d1 ? null : e,
            lanes.length ? lanes[n % lanes.length] : '', series.length ? series[n % series.length] : ''));
        });
      }
      const outside = items.filter((x) => x.last < p0 || x.first > p1);
      outside.forEach((x) => bad.push(`« ${x.label} » : hors de la période affichée`));
      items = items.filter((x) => !outside.includes(x)).sort(calOrder);

      // Couleur : rang de la série (modulo 6, hachures au-delà de six) ; série vide ou inconnue : neutre
      const colorOf = (x) => {
        const r = series.indexOf(x.serie);
        if (r < 0) return 'wf-cal-c0';
        return `wf-cal-c${(r % 6) + 1}${r >= 6 ? ' is-hatched' : r % 3 ? ` wf-cal-h${r % 3}` : ''}`;
      };
      const whenOf = (x) => {
        if (!x.timed) return x.last > x.first ? `du ${calDayName(x.first)} au ${calDayName(x.last)}` : calDayName(x.first);
        if (x.endMin === null) return `${calDayName(x.first)}, ${calTime(x.startMin)}`;
        if (x.last === x.first) return `${calDayName(x.first)}, ${calTime(x.startMin)} à ${calTime(x.endMin)}`;
        return `du ${calDayName(x.first)} ${calTime(x.startMin)} au ${calDayName(Math.floor(x.to / 1440))} ${calTime(x.to % 1440)}`;
      };
      const fullName = (x) => [x.label, x.lane, whenOf(x), x.serie].filter(Boolean).join(', ');
      /** Élément dans un jour ou une barre : ‹ s'il commence avant, › s'il continue après, heure sur son premier jour */
      const chip = (x, d0, d1, prefix = '', noTime = false) => {
        const tag = x.href ? 'a' : 'span';
        const time = x.timed && !noTime && x.first >= d0 ? `<b>${calTime(x.startMin)}</b> ` : '';
        const vis = `${x.first < d0 ? '‹ ' : ''}${time}${esc(prefix)}${esc(x.label)}${x.last > d1 ? ' ›' : ''}`;
        return `<${tag} class="wf-cal-item ${colorOf(x)}${x.selected ? ' is-selected' : ''}"${x.href ? ` href="${esc(x.href)}"` : ''} title="${esc(fullName(x))}">`
          + `<span class="wf-sr">${esc(fullName(x))}</span><span aria-hidden="true">${vis}</span></${tag}>`;
      };
      const on = (d) => items.filter((x) => x.first <= d && x.last >= d);
      const dayAttrs = (d, extra = '') => {
        const cls = [extra, d === today ? 'is-today' : '', calYmd(d).wd > 4 ? 'is-weekend' : ''].filter(Boolean).join(' ');
        return `${cls ? ` class="${cls}"` : ''}${d === today ? ' aria-current="date"' : ''}`;
      };
      const period = calPeriodTitle(view, p0, p1);
      const caption = `<caption class="wf-sr">${esc([title, period].filter(Boolean).join(', '))}</caption>`;
      const days = Array.from({ length: p1 - p0 + 1 }, (_, i) => p0 + i);
      let body;

      if (view === 'list') {
        const byDay = new Map();
        for (const x of items) { const d = Math.max(x.first, p0); (byDay.get(d) || byDay.set(d, []).get(d)).push(x); }
        const dm = (d) => `${calNth(calYmd(d).d)} ${CAL_MONTHS[calYmd(d).m]}`;
        const range = (x) => {
          if (!x.timed) return x.last > x.first ? `du ${dm(x.first)} au ${dm(x.last)}` : '';
          if (x.endMin === null) return calTime(x.startMin);
          return x.last > x.first ? `${dm(x.first)} ${calTime(x.startMin)} – ${dm(Math.floor(x.to / 1440))} ${calTime(x.endMin)}` : `${calTime(x.startMin)} – ${calTime(x.endMin)}`;
        };
        body = byDay.size
          ? `<ol class="wf-cal-list">${[...byDay.keys()].sort((u, v) => u - v).map((d) => `<li${dayAttrs(d)}><h3 class="wf-cal-list-day">${esc(calDayName(d, false))}</h3>`
            + `<ul>${byDay.get(d).map((x) => `<li><span class="wf-cal-when">${esc(range(x))}</span>${chip(x, x.first, x.last, x.lane ? `${x.lane} · ` : '', true)}</li>`).join('')}</ul></li>`).join('')}</ol>`
          : '';
      } else if (hasLanes) {
        // Planning : une rangée par ligne ; barres des dates (colspan) empilées en sous-rangées, puces des dates-heures par jour
        const rows = [...lanes];
        for (const x of items) if (x.lane && !rows.includes(x.lane)) rows.push(x.lane);
        const none = items.some((x) => !x.lane);
        const all = [...rows.map((r) => ({ name: r, items: items.filter((x) => x.lane === r) })), ...(none ? [{ name: 'Non renseigné', items: items.filter((x) => !x.lane), none: true }] : [])];
        const head = `<thead><tr><th scope="col" class="wf-cal-lane-h"><span class="wf-sr">Ligne</span></th>${days.map((d) => {
          const t = calYmd(d);
          return `<th scope="col"${dayAttrs(d)}><abbr title="${esc(calDayName(d))}">${view === 'week' ? `${CAL_DAYS[t.wd].slice(0, 3)}. ${t.d}` : `${CAL_DAYS[t.wd][0].toUpperCase()}<br>${t.d}`}</abbr></th>`;
        }).join('')}</tr></thead>`;
        const tbody = all.map((r) => {
          const tracks = [];
          for (const x of r.items.filter((y) => !y.timed)) {
            const s = Math.max(x.first, p0);
            const t = tracks.find((tr) => tr.end < s);
            if (t) { t.bars.push(x); t.end = Math.min(x.last, p1); } else tracks.push({ bars: [x], end: Math.min(x.last, p1) });
          }
          const timed = r.items.filter((y) => y.timed);
          const trs = tracks.map((t) => {
            let cells = '';
            for (let d = p0; d <= p1; d++) {
              const x = t.bars.find((b) => Math.max(b.first, p0) === d);
              if (x) {
                const end = Math.min(x.last, p1);
                cells += `<td colspan="${end - d + 1}" class="wf-cal-span">${chip(x, d, end)}</td>`;
                d = end;
              } else cells += `<td${dayAttrs(d)}></td>`;
            }
            return cells;
          });
          if (timed.length || !trs.length) trs.push(days.map((d) => `<td${dayAttrs(d)}>${timed.filter((x) => x.first <= d && x.last >= d).map((x) => chip(x, d, d)).join('')}</td>`).join(''));
          return trs.map((cells, i) => `<tr${i ? '' : ' class="is-lane-start"'}>${i ? '' : `<th scope="row" rowspan="${trs.length}"${r.none ? ' class="is-none"' : ''}>${esc(r.name)}</th>`}${cells}</tr>`).join('');
        }).join('');
        body = `<div class="wf-cal-scroll"><table class="wf-cal-grid wf-cal-plan is-${view}">${caption}${head}<tbody>${tbody}</tbody></table></div>`;
      } else if (view === 'week') {
        const head = `<thead><tr>${days.map((d) => `<th scope="col"${dayAttrs(d)}><abbr title="${esc(calDayName(d))}">${CAL_DAYS[calYmd(d).wd].slice(0, 3)}.</abbr> ${calYmd(d).d}</th>`).join('')}</tr></thead>`;
        body = `<div class="wf-cal-scroll"><table class="wf-cal-grid is-week">${caption}${head}<tbody><tr>${days.map((d) => `<td${dayAttrs(d)}>${on(d).map((x) => chip(x, d, d)).join('')}</td>`).join('')}</tr></tbody></table></div>`;
      } else {
        // Mois : semaines du lundi au dimanche ; jours hors du mois grisés et vides ; trois éléments au plus par jour
        const g0 = p0 - calYmd(p0).wd, g1 = p1 + (6 - calYmd(p1).wd);
        let weeks = '';
        for (let w = g0; w <= g1; w += 7) {
          weeks += `<tr>${Array.from({ length: 7 }, (_, i) => {
            const d = w + i;
            if (d < p0 || d > p1) return '<td class="is-outside"></td>';
            const list = on(d), more = list.length - 3;
            return `<td${dayAttrs(d)}><span class="wf-cal-day">${calYmd(d).d}</span>${list.slice(0, 3).map((x) => chip(x, d, d)).join('')}`
              + `${more > 0 ? `<span class="wf-cal-more">+ ${more} autre${more > 1 ? 's' : ''}</span>` : ''}</td>`;
          }).join('')}</tr>`;
        }
        const head = `<thead><tr>${CAL_DAYS.map((n) => `<th scope="col"><abbr title="${n}">${n.slice(0, 3)}.</abbr></th>`).join('')}</tr></thead>`;
        body = `<div class="wf-cal-scroll"><table class="wf-cal-grid is-month">${caption}${head}<tbody>${weeks}</tbody></table></div>`;
      }

      const views = [['month', 'Mois'], ['week', 'Semaine'], ['list', 'Liste']];
      const bar = `<div class="wf-cal-bar"><span class="wf-cal-btns" aria-hidden="true"><button type="button" tabindex="-1">‹</button><button type="button" tabindex="-1">Aujourd'hui</button><button type="button" tabindex="-1">›</button></span>`
        + `<strong class="wf-cal-period">${esc(period)}</strong>`
        + `<span class="wf-cal-views" aria-hidden="true">${views.map(([v, l]) => `<button type="button" tabindex="-1"${v === view ? ' class="is-active"' : ''}>${l}</button>`).join('')}</span></div>`;
      const present = series.filter((s) => items.some((x) => x.serie === s));
      const legend = present.length ? `<div class="wf-cal-legend">${present.map((s) => `<span class="wf-cal-key"><i class="${colorOf({ serie: s })}"></i>${esc(s)}</span>`).join('')}</div>` : '';
      const empty = !items.length && el.attr('empty') ? `<div class="wf-cal-empty">${esc(el.attr('empty'))}</div>` : '';
      return `<figure class="wf-cal is-${view}">${title ? `<figcaption class="wf-cal-title">${esc(title)}</figcaption>` : ''}${bar}${empty}${view === 'list' && empty ? '' : body}${legend}`
        + `${bad.length ? `<span class="wf-broken">⚠ ${bad.map(esc).join(' ; ')}</span>` : ''}</figure>`;
    },
  });

  WF.define('wf-wizard', {
    description: 'Assistant : parcours guidé en étapes (enfants wf-step) ; une étape visible à la fois, indicateur d\'étapes cliquable, Précédent / Suivant ; '
      + 'à la dernière étape, les boutons du slot actions remplacent Suivant.',
    attrs: {
      current: 'Étape affichée au départ (à partir de 1)',
      label: 'Titre de l\'assistant (aussi son nom accessible)',
      previous: 'Libellé du bouton Précédent (défaut « Précédent »)',
      next: 'Libellé du bouton Suivant (défaut « Suivant »)',
      expanded: 'Toutes les étapes l\'une sous l\'autre (relecture, impression)',
    },
    slots: { actions: 'Boutons de fin, montrés à la dernière étape à la place de Suivant' },
    example: `<wf-wizard current="2" label="Nouvelle demande d'achat">
  <wf-step label="Besoin" description="Ce qu'il faut acheter et pourquoi">
    <wf-input label="Objet" required></wf-input>
    <wf-select label="Catégorie" options="Fournitures|Informatique|Mobilier"></wf-select>
  </wf-step>
  <wf-step label="Lignes" description="Une ligne par article">
    <wf-table columns="Désignation|Quantité|Prix unitaire" rows="2"></wf-table>
  </wf-step>
  <wf-step label="Devis" optional>
    <wf-input type="file" label="Devis du fournisseur"></wf-input>
  </wf-step>
  <wf-step label="Récapitulatif">
    <wf-placeholder kind="text" lines="3"></wf-placeholder>
  </wf-step>
  <wf-button slot="actions" ghost>Abandonner</wf-button>
  <wf-button slot="actions">Enregistrer en brouillon</wf-button>
  <wf-button slot="actions" primary>Soumettre la demande</wf-button>
</wf-wizard>`,
    render(el) {
      const title = el.attr('label');
      return `<div class="wf-wizard${el.bool('expanded') ? ' is-expanded' : ''}" role="group"${title ? ` aria-label="${esc(title)}"` : ''}>`
        + `${title ? `<div class="wf-wizard-title">${esc(title)}</div>` : ''}<ol class="wf-stepper wf-wizard-steps" aria-label="Étapes"></ol>`
        + `<div class="wf-wizard-body">${el.content}</div>`
        + `<div class="wf-wizard-foot"><button type="button" class="wf-btn wf-wizard-prev">${WF.icon('arrow-left')}<span>${esc(el.attr('previous', 'Précédent'))}</span></button>`
        + `<span class="wf-wizard-actions">${el.slotted('actions')}</span>`
        + `<button type="button" class="wf-btn wf-btn-primary wf-wizard-next"><span>${esc(el.attr('next', 'Suivant'))}</span>${WF.icon('arrow-right')}</button></div></div>`;
    },
    setup(el) {
      const box = el.querySelector(':scope > .wf-wizard');
      const head = box.querySelector(':scope > .wf-wizard-steps');
      const steps = [...box.querySelector(':scope > .wf-wizard-body').children].filter((c) => c.localName === 'wf-step');
      const prev = box.querySelector('.wf-wizard-prev'), next = box.querySelector('.wf-wizard-next'), actions = box.querySelector('.wf-wizard-actions');
      const expanded = el.bool('expanded');
      head.innerHTML = steps.map((s, i) => `<li><button type="button" class="wf-wizard-go"><span class="wf-stepper-dot">${i + 1}</span>`
        + `<span>${esc(s.getAttribute('label') || `Étape ${i + 1}`)}${s.hasAttribute('optional') && s.getAttribute('optional') !== 'false' ? ' <small>(si nécessaire)</small>' : ''}</span></button></li>`).join('');
      const items = [...head.children];
      const show = (i) => {
        items.forEach((li, j) => {
          li.className = j < i ? 'is-done' : j === i ? 'is-current' : '';
          li.querySelector('.wf-stepper-dot').innerHTML = j < i ? WF.icon('check') : String(j + 1);
          const b = li.querySelector('button');
          if (j === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
        });
        steps.forEach((s, j) => s.classList.toggle('wf-is-hidden', !expanded && j !== i));
        const last = i >= steps.length - 1;
        prev.classList.toggle('wf-is-hidden', expanded || i === 0);
        next.classList.toggle('wf-is-hidden', expanded || last);
        actions.classList.toggle('wf-is-hidden', !expanded && !last);
        el._wfStep = i + 1;
      };
      items.forEach((li, j) => li.querySelector('button').addEventListener('click', () => show(j)));
      prev.addEventListener('click', () => show(Math.max(0, el._wfStep - 2)));
      next.addEventListener('click', () => show(Math.min(steps.length - 1, el._wfStep)));
      show(Math.min(Math.max(1, Math.floor(el.num('current', 1))), Math.max(1, steps.length)) - 1);
    },
  });

  WF.define('wf-step', {
    description: 'Étape d\'un wf-wizard : son contenu est le panneau de l\'étape.',
    attrs: { label: 'Nom de l\'étape', description: 'Ce qu\'on y fait (sous le titre de l\'étape)', optional: 'Étape conditionnelle (marquée « si nécessaire »)' },
    render: (el) => `<section class="wf-step" role="group" aria-label="${esc(el.attr('label', 'Étape'))}">`
      + `<h3 class="wf-step-title">${esc(el.attr('label', 'Étape'))}${el.bool('optional') ? ' <small>(si nécessaire)</small>' : ''}</h3>`
      + `${el.attr('description') ? `<p class="wf-step-desc">${esc(el.attr('description'))}</p>` : ''}${el.content}</section>`,
  });

  WF.define('wf-timeline', {
    description: 'Chronologie / historique. Contenu : une ligne par événement, « Date | Titre | Détail » (HTML autorisé) ; * devant = événement en cours.',
    attrs: {},
    example: `<wf-timeline>
  30/11 09:12 | Demande créée | par Awa Diop
  30/11 10:40 | Validée par le gestionnaire
  *Aujourd'hui | En attente de la salle
</wf-timeline>`,
    render(el) {
      const lines = el.content.split('\n').map((l) => l.trim()).filter(Boolean);
      return `<ol class="wf-timeline">${lines.map((l) => {
        const cur = l.startsWith('*');
        const [d = '', t = '', x = ''] = splitCells(cur ? l.slice(1) : l).map(unescHtml);
        return `<li class="${cur ? 'is-current' : ''}"><span class="wf-timeline-dot"></span><div class="wf-timeline-date">${d}</div>`
          + `<div class="wf-timeline-title">${t}</div>${x ? `<div class="wf-timeline-text">${x}</div>` : ''}</li>`;
      }).join('')}</ol>`;
    },
  });

  WF.define('wf-empty', {
    description: 'État vide : icône, titre, explication et action.',
    attrs: { icon: 'Icône (défaut inbox)', title: 'Titre' },
    slots: { actions: 'Boutons' },
    example: '<wf-empty title="Aucune réservation" icon="calendar">Vos prochaines réservations apparaîtront ici.<wf-button slot="actions" primary icon="plus">Réserver une salle</wf-button></wf-empty>',
    render(el) {
      const actions = el.slotted('actions');
      return `<div class="wf-empty"><span class="wf-empty-icon">${WF.icon(el.attr('icon', 'inbox'))}</span>${el.attr('title') ? `<strong class="wf-empty-title">${esc(el.attr('title'))}</strong>` : ''}`
        + `${el.content.trim() ? `<div class="wf-empty-text">${el.content}</div>` : ''}${actions ? `<div class="wf-empty-actions">${actions}</div>` : ''}</div>`;
    },
  });

  /* ------------------------------------------------------------------ */
  /* Maquettage : annotations, états, appareils, carte des écrans        */
  /* ------------------------------------------------------------------ */
  WF.define('wf-marker', {
    description: 'Annotation numérotée : pastille seule, ou cadre autour du contenu avec la pastille en coin. Se détaille dans wf-specs ; masquée avec les notes.',
    attrs: { n: 'Numéro ou lettre affiché', title: 'Info-bulle' },
    example: '<wf-marker n="1"><wf-input type="search" placeholder="Rechercher…"></wf-input></wf-marker>\nTexte avec une pastille <wf-marker n="2"></wf-marker> en ligne.',
    render(el) {
      const badge = `<span class="wf-marker-badge"${el.attr('title') ? ` title="${esc(el.attr('title'))}"` : ''}>${esc(el.attr('n', '•'))}</span>`;
      return el.content.trim() ? `<div class="wf-marker-wrap">${badge}${el.content}</div>` : badge;
    },
  });

  WF.define('wf-specs', {
    description: 'Spécifications des annotations : liste numérotée « Titre | Détail » (HTML autorisé), à côté ou sous l\'écran. Masquée avec les notes.',
    attrs: { title: 'Titre du panneau (défaut « Annotations »)', start: 'Premier numéro (défaut 1)' },
    example: `<wf-specs>
  Recherche | Plein texte sur l'objet et la salle ; déclenchée après 3 caractères.
  Tableau | Tri par date croissante ; 20 lignes par page.
</wf-specs>`,
    render(el) {
      const start = el.num('start', 1);
      const lines = el.content.split('\n').map((l) => l.trim()).filter(Boolean);
      return `<section class="wf-specs"><header class="wf-specs-head">${esc(el.attr('title', 'Annotations'))}</header><ol>${lines.map((l, i) => {
        const [t = '', d = ''] = splitCells(l).map(unescHtml);
        return `<li><span class="wf-marker-badge">${start + i}</span><div><strong>${t}</strong>${d ? `<div class="wf-specs-text">${d}</div>` : ''}</div></li>`;
      }).join('')}</ol></section>`;
    },
  });

  WF.define('wf-states', {
    description: 'Variantes d\'un même bloc ou écran (chargement, vide, erreur, rempli) avec un sélecteur. Enfants <wf-state label="…">. La classe wf-states-all sur <html> (export --all-states) les montre toutes.',
    attrs: { label: 'Libellé du sélecteur (défaut « État »)' },
    example: `<wf-states>
  <wf-state label="Rempli" active><wf-table columns="Date|Salle" rows="2"></wf-table></wf-state>
  <wf-state label="Vide"><wf-empty title="Aucune réservation"></wf-empty></wf-state>
  <wf-state label="Erreur"><wf-alert variant="error">Le service ne répond pas.</wf-alert></wf-state>
</wf-states>`,
    render: (el) => `<div class="wf-states-head"><span class="wf-states-label">${esc(el.attr('label', 'État'))}</span><div class="wf-states-btns" role="tablist"></div></div><div class="wf-states-body">${el.content}</div>`,
    setup(el) {
      const btns = el.querySelector(':scope > .wf-states-head .wf-states-btns');
      const panels = [...el.querySelector(':scope > .wf-states-body').children].filter((c) => c.localName === 'wf-state');
      btns.innerHTML = panels.map((p) => `<button type="button" role="tab">${esc(p.getAttribute('label') || 'État')}</button>`).join('');
      const list = [...btns.children];
      const show = (i) => {
        list.forEach((b, j) => b.classList.toggle('is-active', j === i));
        panels.forEach((p, j) => p.classList.toggle('is-current', j === i));
      };
      list.forEach((b, i) => b.addEventListener('click', () => show(i)));
      show(Math.max(0, panels.findIndex((p) => p.hasAttribute('active'))));
    },
  });

  WF.define('wf-state', {
    description: 'Une variante de wf-states.',
    attrs: { label: 'Nom de l\'état', active: 'État affiché au départ' },
    render: (el) => `<div class="wf-state-caption">${esc(el.attr('label', 'État'))}</div><div class="wf-state-panel">${el.content}</div>`,
  });

  const DEVICES = { mobile: [390, 780], tablet: [768, 1000], desktop: [0, 0] };
  WF.define('wf-device', {
    description: 'Cadre d\'appareil (mobile, tablette, navigateur) : le contenu s\'y adapte comme sur un petit écran (requêtes de conteneur).',
    attrs: {
      type: 'mobile (défaut), tablet ou desktop', width: 'Largeur de l\'écran en px', height: 'Hauteur minimale de l\'écran en px',
      url: 'Adresse affichée (desktop)', label: 'Légende sous l\'appareil',
    },
    example: `<wf-device type="mobile" height="420">
  <wf-heading title="Mes réservations"></wf-heading>
  <wf-list avatar rows="3"></wf-list>
</wf-device>`,
    render(el) {
      const type = DEVICES[el.attr('type')] ? el.attr('type') : 'mobile';
      const [w, h] = DEVICES[type];
      const width = el.num('width', w), height = el.num('height', h);
      const style = [width ? `--wf-device-w: ${width}px` : '', height ? `--wf-device-h: ${height}px` : ''].filter(Boolean).join('; ');
      const chrome = type === 'desktop'
        ? `<div class="wf-device-bar"><span></span><span></span><span></span><div class="wf-device-url">${esc(el.attr('url', 'https://'))}</div></div>`
        : '<div class="wf-device-notch"></div>';
      return `<figure class="wf-device is-${type}"${style ? ` style="${style}"` : ''}><div class="wf-device-frame">${chrome}<div class="wf-device-screen">${el.content}</div></div>`
        + `${el.attr('label') ? `<figcaption>${esc(el.attr('label'))}</figcaption>` : ''}</figure>`;
    },
  });

  WF.define('wf-flow', {
    description: 'Carte des écrans (parcours), diagramme d\'états ou de relations : boîtes reliées par des flèches, disposées par étapes. Contenu : une ligne par lien « A > B » ou « A > B : libellé », ou une boîte seule « A » ; Écran@page.html rend la boîte cliquable. Mise en évidence : *Nom = boîte mise en avant, +Nom = boîte nouvelle ou proposée, !Nom = état final (double cadre) ; la marque vaut pour toutes les apparitions de la boîte et les marques se cumulent (*!Nom) ; \\*, \\+, \\! ou \\@ pour ces caractères en texte. « A => B » = flèche mise en avant, « A ~> B » = flèche nouvelle ou proposée. Les libellés de flèches se décalent le long de leur flèche pour ne pas se chevaucher.',
    attrs: { height: 'Hauteur minimale en px' },
    example: `<wf-flow>
  Connexion > Tableau de bord@#
  Tableau de bord@# > Nouvelle réservation : + Réserver
  Nouvelle réservation > Confirmation
  Confirmation > Tableau de bord@# : Retour
</wf-flow>
<wf-flow>
  Brouillon > Soumise : soumettre
  *Soumise => Validée : valider
  Soumise ~> Rejetée : rejeter
  Validée > +Archivée
  !Rejetée
  !Archivée
</wf-flow>`,
    render(el) {
      const nodes = new Map(), edges = [];
      // Marques en tête : * = mise en avant (comme WF.item()), + = nouvelle ou proposée, ! = état final ;
      // dans n'importe quel ordre. \*, \+ et \! en tête = caractère en texte.
      const node = (raw) => {
        let s = raw.trim(), active = false, isNew = false, final = false;
        for (let c; (c = s[0]) === '*' || c === '+' || c === '!'; s = s.slice(1).trimStart()) {
          if (c === '*') active = true; else if (c === '+') isNew = true; else final = true;
        }
        if (/^\\[+!]/.test(s)) s = s.slice(1);
        const it = item(s);
        if (!nodes.has(it.label)) nodes.set(it.label, { label: it.label, href: it.href, active, isNew, final });
        const n = nodes.get(it.label);
        if (it.href && !n.href) n.href = it.href;
        n.active ||= active; n.isNew ||= isNew; n.final ||= final;
        return it.label;
      };
      // Le contenu source est du HTML : « > » y arrive échappé.
      const text = el.content.replace(/<[^>]*>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
        // « > » lien, « => » lien mis en avant, « ~> » lien nouveau ou proposé
        const m = line.match(/^(.+?)\s*(=>|~>|>)\s*([^:]+?)(?:\s*:\s*(.+))?$/);
        if (m) edges.push({ from: node(m[1]), to: node(m[3]), label: (m[4] || '').trim(), kind: { '=>': 'active', '~>': 'new' }[m[2]] || '' });
        else node(line);
      }
      // Étapes : parcours en largeur depuis les écrans sans lien entrant (ou le premier).
      // Les écrans restés hors d'atteinte (cycles) repartent du premier non placé, dans l'ordre d'écriture.
      const level = new Map();
      const walk = (starts) => {
        const queue = starts.map((k) => [k, 0]);
        while (queue.length) {
          const [k, l] = queue.shift();
          if (level.has(k)) continue;
          level.set(k, l);
          edges.filter((e) => e.from === k).forEach((e) => queue.push([e.to, l + 1]));
        }
      };
      walk([...nodes.keys()].filter((k) => !edges.some((e) => e.to === k)));
      for (let k; (k = [...nodes.keys()].find((x) => !level.has(x)));) walk([k]);
      const cols = Math.max(0, ...level.values()) + 1;
      const id = uid();
      const boxes = [...nodes.values()].map((n) => {
        const l = level.get(n.label), row = [...nodes.values()].filter((x) => level.get(x.label) === l).indexOf(n) + 1;
        const tag = n.href ? `a href="${esc(n.href)}"` : 'span';
        const cls = `wf-flow-node${n.active ? ' is-active' : ''}${n.isNew ? ' is-new' : ''}${n.final ? ' is-final' : ''}`;
        return `<${tag} class="${cls}" data-node="${esc(n.label)}" style="grid-column: ${l + 1}; grid-row: ${row}">${esc(n.label)}</${tag.split(' ')[0]}>`;
      }).join('');
      el._wfEdges = edges;
      return `<div class="wf-flow"${el.attr('height') ? ` style="min-height: ${el.num('height', 0)}px"` : ''}>`
        + `<svg class="wf-flow-svg" aria-hidden="true"><defs>`
        + `<marker id="${id}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z"/></marker>`
        // Flèche mise en évidence : pointe à la couleur primaire, taille fixe (le trait est plus épais)
        + `<marker id="${id}-arrow-hl" class="is-hl" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="13" markerHeight="13" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z"/></marker>`
        + `</defs><g></g></svg>`
        + `<div class="wf-flow-grid" style="grid-template-columns: repeat(${cols}, minmax(120px, 1fr))">${boxes}</div><div class="wf-flow-labels"></div></div>`;
    },
    setup(el) {
      const box = el.querySelector(':scope > .wf-flow');
      const draw = () => {
        const svg = box.querySelector('.wf-flow-svg'), g = svg.querySelector('g'), labels = box.querySelector('.wf-flow-labels');
        const marker = svg.querySelector('marker').id;
        const r0 = box.getBoundingClientRect();
        if (!r0.width) return;
        svg.setAttribute('viewBox', `0 0 ${r0.width} ${r0.height}`);
        const rect = (label) => {
          const n = [...box.querySelectorAll('.wf-flow-node')].find((x) => x.dataset.node === label);
          const r = n.getBoundingClientRect();
          return { l: r.left - r0.left, r: r.right - r0.left, t: r.top - r0.top, b: r.bottom - r0.top, cy: r.top - r0.top + r.height / 2, cx: r.left - r0.left + r.width / 2 };
        };
        // Point d'une courbe de Bézier cubique (p0…p3) au paramètre t
        const bez = (p, t) => {
          const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
          return [0, 1].map((j) => k.reduce((acc, c, i) => acc + c * p[i][j], 0));
        };
        let paths = '', html = '';
        const placed = [];
        for (const e of el._wfEdges || []) {
          const a = rect(e.from), b = rect(e.to);
          let p;
          if (b.l > a.r + 4) { // vers la droite
            const dx = (b.l - a.r) / 2;
            p = [[a.r, a.cy], [a.r + dx, a.cy], [b.l - dx, b.cy], [b.l, b.cy]];
          } else if (Math.abs(a.cx - b.cx) < 4) { // même colonne
            const down = b.t > a.b; const y1 = down ? a.b : a.t, y2 = down ? b.t : b.b;
            p = [[a.cx, y1], [a.cx, y1], [b.cx, y2], [b.cx, y2]];
          } else { // retour en arrière : boucle par le bas
            const y = Math.max(a.b, b.b) + 18; // reste dans l'espace entre deux rangées
            p = [[a.cx, a.b], [a.cx, y], [b.cx, y], [b.cx, b.b]];
          }
          const d = `M${p[0].join(' ')} C${p[1].join(' ')} ${p[2].join(' ')} ${p[3].join(' ')}`;
          const cls = e.kind ? ` class="is-${e.kind}"` : '';
          paths += `<path d="${d}"${cls} marker-end="url(#${marker}${e.kind ? '-hl' : ''})"/>`;
          if (e.label) placed.push({ e, p });
        }
        g.innerHTML = paths;
        // Libellés : au milieu de leur flèche ; s'il chevauche un libellé déjà placé ou une boîte,
        // essai d'autres points de la même flèche, puis du point le moins gênant.
        labels.innerHTML = placed.map(({ e }) => `<span class="wf-flow-label${e.kind ? ` is-${e.kind}` : ''}">${esc(e.label)}</span>`).join('');
        const spans = [...labels.children];
        const boxes = [...box.querySelectorAll('.wf-flow-node')].map((n) => rect(n.dataset.node));
        const overlap = (r) => boxes.reduce((acc, q) => acc + Math.max(0, Math.min(r.r, q.r) - Math.max(r.l, q.l)) * Math.max(0, Math.min(r.b, q.b) - Math.max(r.t, q.t)), 0);
        placed.forEach(({ p }, i) => {
          const w = spans[i].offsetWidth + 4, h = spans[i].offsetHeight + 2;
          let best = null;
          for (const t of [0.5, 0.36, 0.64, 0.25, 0.75, 0.16, 0.84]) {
            const [x, y] = bez(p, t);
            const r = { x, y, l: x - w / 2, r: x + w / 2, t: y - h / 2, b: y + h / 2 };
            r.cost = overlap(r);
            if (!best || r.cost < best.cost) best = r;
            if (!r.cost) break;
          }
          boxes.push(best);
          spans[i].style.left = `${best.x}px`; spans[i].style.top = `${best.y}px`;
        });
      };
      requestAnimationFrame(draw);
      if (!el._wfFlowRO && 'ResizeObserver' in window) { el._wfFlowRO = new ResizeObserver(() => requestAnimationFrame(draw)); el._wfFlowRO.observe(el); }
      if (document.fonts?.ready) document.fonts.ready.then(() => requestAnimationFrame(draw));
    },
  });

  WF.define('wf-toolbar', {
    description: 'Barre d\'outils flottante du lecteur : thème, affichage des notes, lien vers le catalogue.',
    attrs: {
      catalog: 'Lien vers le catalogue',
      themes: 'Thèmes proposés : sketch|clean|marque (défaut : sketch, clean et ceux de <html data-wf-themes>)',
    },
    example: '<wf-toolbar catalog="catalog.html"></wf-toolbar>',
    render(el) {
      const cur = document.documentElement.dataset.wfTheme || 'clean';
      const notes = !document.documentElement.classList.contains('wf-hide-notes');
      const themes = el.attr('themes') ? el.list('themes') : [...WF.themes];
      if (!themes.includes(cur)) themes.push(cur); // toujours afficher le thème réellement actif
      return `<div class="wf-toolbar"><strong>wf</strong><select aria-label="Thème">`
        + `${themes.map((t) => `<option value="${esc(t)}"${t === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`
        + `<label><input type="checkbox"${notes ? ' checked' : ''}> Notes</label>${el.attr('catalog') ? `<a href="${esc(el.attr('catalog'))}">Catalogue</a>` : ''}</div>`;
    },
    setup(el) {
      el.querySelector('select').addEventListener('change', (e) => WF.setTheme(e.target.value));
      el.querySelector('input').addEventListener('change', (e) => WF.toggleNotes(!e.target.checked));
    },
  });

  /* ------------------------------------------------------------------ */
  /* Référence Markdown (pour un LLM), générée depuis le registre        */
  /* ------------------------------------------------------------------ */
  WF.reference = () => {
    const out = [
      `# Référence wf v${WF.version} — wireframes en HTML`, '',
      'Page type : `<html data-wf-theme="sketch">` (ou `clean`), `<link rel="stylesheet" href="wf.css">`, `<script src="wf.js" defer></script>`.',
      'Thème de projet : `[data-wf-theme~="marque"] { --wf-primary: …; }` dans la CSS du projet, puis `<html data-wf-theme="marque" data-wf-themes="marque">` ; `data-wf-theme="sketch marque"` part de sketch.', '',
      '## Conventions', '',
      '- Listes dans un attribut : valeurs séparées par `|` (ex. `options="A|B|C"`).',
      '- `*` devant une valeur = active / sélectionnée ; `Libellé@lien` = entrée cliquable.',
      '- Attribut booléen = simple présence (`required`, `primary`, `checked`).',
      '- Le contenu entre les balises = libellé ou corps du composant.',
      '- Slots nommés : enfant avec `slot="nom"` (ex. `<wf-button slot="actions">`).',
      '- `wf-table` : une ligne de texte par rangée, cellules séparées par `|` ; `*` en tête de ligne = rangée sélectionnée (aussi dans `wf-list`) ; rangée cliquable avec `href` (toutes les rangées) ou `link="1"` (cellules `Libellé@lien` de la colonne 1).',
      '- Échappement dans les listes et les contenus : `\\|` (barre verticale), `\\@` (arobase), `\\*` (astérisque en tête, sans effet de marque) ; ex. `options="Achats \\| Ventes"`.',
      '- États des champs : `readonly` (lecture seule) et `disabled` (désactivé) sur `wf-input` et `wf-select` ; `disabled` sur `wf-radio`, `wf-checkbox`, `wf-switch`, `wf-button`.',
      '- Icônes : `WF.icons` (liste aussi dans `wf-app.schema.json`, `$defs.icons`) ; une icône inconnue s\'affiche comme un carré en pointillés.',
      '- Préfixe `wf-` réservé à la bibliothèque ; composants de projet en `app-` (ou autre préfixe).',
      '- Composite déclaratif : `<wf-define name="app-x" params="a, b=défaut"><template>… {{a}} … <wf-slot></wf-slot></template></wf-define>`.',
      '- Prototype cliquable : `<wf-modal id="x" closed>` ou `<wf-drawer id="x" closed>`, ouverts par un élément `opens="x"` (ex. `<wf-button opens="x">`) ; `closes` sur un bouton les ferme.',
      '- Annotations : `<wf-marker n="1">…</wf-marker>` autour d\'un élément (ou seul, en pastille), détaillées dans `<wf-specs>` (une ligne « Titre | Détail » par numéro).',
      '- États d\'un bloc : `<wf-states><wf-state label="Rempli" active>…</wf-state><wf-state label="Vide">…</wf-state></wf-states>`.',
      '- Petit écran : `<wf-device type="mobile">…</wf-device>` ; carte des écrans ou diagramme d\'états : `<wf-flow>` (une ligne « A > B : libellé » par lien ; `*Nom` mise en avant, `+Nom` proposée, `!Nom` état final).',
      '- Layout d\'application : `<wf-layout>` (slots `header`, `sidebar`, `footer`) avec `<wf-sidebar>` et `<wf-nav>`, écrit une fois dans un composite réutilisé par chaque écran.',
      '',
      '## Application entière en JSON', '',
      'Pour décrire plusieurs écrans d\'un coup : un fichier `app.json` (schéma `wf-app.schema.json`), puis `npm run generate -- app.json` produit `layout.html` (menu latéral construit depuis les écrans) et une page par écran.',
      '',
      '- Racine : `{ "app": { "name", "icon", "theme", "user", "lib", "styles", "scripts", "imports", "header", "sidebar", "menu" }, "screens": [ { "file", "title", "icon", "group", "crumbs", "content" } ] }`.',
      '- Nœud = chaîne (HTML) ou objet à **une seule clé**, le nom du composant (préfixe `wf-` optionnel) : `{ "card": { "title": "Profil", "content": [ … ] } }`.',
      '- Valeurs d\'attributs : chaîne ou nombre ; `true` = booléen présent ; liste = valeurs jointes par `|` (`"options": ["A", "B"]`).',
      '- `content` : chaîne, nœud ou liste de nœuds ; une liste de chaînes dans une liste = ligne de tableau (`["30/11", "Salle A"]`) ; `"slots": { "actions": [ … ] }` pour les slots nommés.',
      '- Vocabulaire d\'extension d\'une plateforme : `"extensions": { "attributes": { "*": { "roles": {…} }, "button": { "transition": { JSON Schema } } }, "components": { "field": { "attributes": { "bind": {…} }, "required": ["bind"], "render": { "as": "input", "attributes": { "label": ["{label}", "{bind|label}"] } } } }, "lookup": { "bind": { "salle": { "label": "Salle" } } } }` (ou chemin d\'un fichier JSON) ; seuls les attributs et composants déclarés sont acceptés, les composants d\'extension sont rendus par leur repli (`render`).',
      '',
      '```json',
      '{ "app": { "name": "Mon app", "icon": "home", "theme": "sketch" },',
      '  "screens": [ { "file": "index.html", "title": "Clients", "icon": "user", "content": [',
      '    { "heading": { "title": "Clients", "content": [ { "button": { "primary": true, "content": "Ajouter" } } ] } },',
      '    { "table": { "columns": ["Nom", "Ville"], "content": [ ["Awa Diop", "Dakar"] ] } } ] } ] }',
      '```',
      '',
    ];
    const groups = { primitive: 'Primitives', composite: 'Composites du projet', core: 'Cœur' };
    for (const [cat, title] of Object.entries(groups)) {
      const metas = [...WF.registry.values()].filter((m) => m.category === cat);
      if (!metas.length) continue;
      out.push(`## ${title}`, '');
      for (const m of metas) {
        out.push(`### \`<${m.name}>\``, '');
        if (m.description) out.push(m.description, '');
        const attrs = Object.entries(m.attrs);
        if (attrs.length) out.push('| Attribut | Description |', '|---|---|', ...attrs.map(([k, v]) => `| \`${k}\` | ${v || '—'} |`), '');
        const slots = Object.entries(m.slots || {});
        if (slots.length) out.push(`Slots : ${slots.map(([k, v]) => `\`${k}\`${v ? ` (${v})` : ''}`).join(', ')}`, '');
        if (m.example) out.push('```html', m.example, '```', '');
      }
    }
    return out.join('\n');
  };
})();
