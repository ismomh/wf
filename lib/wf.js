/*! wf.js v0.3.0 — Wireframe Web Components (vanilla JS, light DOM) — MIT */
(() => {
  'use strict';
  const WF = (window.WF = window.WF || {});
  WF.version = '0.3.0';
  WF.registry = new Map();
  WF.themes = ['sketch', 'clean'];

  /* ------------------------------------------------------------------ */
  /* Utilitaires                                                         */
  /* ------------------------------------------------------------------ */
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ESC[c]);
  const list = (s) => String(s ?? '').split('|').map((x) => x.trim()).filter(Boolean);
  /** "*Libellé@lien" → { label, href, active } */
  const item = (raw) => {
    let s = String(raw), active = false;
    if (s.startsWith('*')) { active = true; s = s.slice(1); }
    const i = s.lastIndexOf('@');
    return i > 0
      ? { label: s.slice(0, i).trim(), href: s.slice(i + 1).trim(), active }
      : { label: s.trim(), href: null, active };
  };
  let uidN = 0;
  const uid = () => `wf-${++uidN}`;
  Object.assign(WF, { esc, list, item, uid });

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

  /* Découpe "a | b | <x y='1|2'> " sur les | hors balises */
  function splitCells(line) {
    const out = []; let cur = '', inTag = false, q = null;
    for (const ch of line) {
      if (inTag) { if (q) { if (ch === q) q = null; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '>') inTag = false; }
      else if (ch === '<') inTag = true;
      else if (ch === '|') { out.push(cur.trim()); cur = ''; continue; }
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
    logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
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
  const FIELD_ATTRS = { label: 'Libellé', required: 'Obligatoire (booléen)', disabled: 'Désactivé (booléen)', error: 'Message d\'erreur (ou booléen)', hint: 'Aide sous le champ' };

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

  /* Entrée de menu latéral : "# Groupe" | "*[icone]Libellé@lien" (* et [icone] dans n'importe quel ordre) */
  const sideItem = (raw) => {
    let s = String(raw).trim(), star = false, icon = '';
    if (s.startsWith('#')) return { group: s.replace(/^#+\s*/, '') };
    for (let k = 0; k < 2; k++) {
      if (s.startsWith('*')) { star = true; s = s.slice(1).trimStart(); }
      const m = s.match(/^\[([\w-]+)\]\s*/);
      if (m) { icon = m[1]; s = s.slice(m[0].length); }
    }
    const it = item(s);
    return { ...it, active: star || it.active, icon };
  };

  WF.define('wf-sidebar', {
    description: 'Menu latéral vertical : logo, groupes d\'entrées avec icônes, entrée active, bas de menu (contenu et utilisateur). Se place dans le slot « sidebar » de wf-layout.',
    attrs: {
      items: 'Entrées : # Groupe|*[home]Tableau de bord@index.html|[user]Clients@clients.html (« # » = titre de groupe, [icône] optionnelle, * = active)',
      active: 'Libellé de l\'entrée active (alternative à *)',
      brand: 'Nom de l\'application en haut du menu',
      icon: 'Icône du logo',
      user: 'Utilisateur connecté, en bas du menu',
      collapsed: 'Menu replié : icônes seules (libellés en info-bulle)',
    },
    example: `<wf-sidebar brand="Mon app" icon="home" user="A. Ndiaye"
  items="# Général|*[home]Tableau de bord@#|[calendar]Planning@#|[mail]Messages@#|# Administration|[user]Utilisateurs|[settings]Paramètres">
  <wf-button ghost icon="logout">Déconnexion</wf-button>
</wf-sidebar>`,
    render(el) {
      const active = el.attr('active'), collapsed = el.bool('collapsed');
      const rows = el.list('items').map(sideItem).map((it) => {
        if (it.group !== undefined) return `<li class="wf-sidebar-group">${esc(it.group)}</li>`;
        const on = it.active || (active && it.label === active);
        const ico = it.icon ? WF.icon(it.icon) : `<span class="wf-sidebar-initial" aria-hidden="true">${esc(it.label.charAt(0))}</span>`;
        return `<li><a class="wf-sidebar-link${on ? ' is-active' : ''}"${it.href ? ` href="${esc(it.href)}"` : ''}${collapsed ? ` title="${esc(it.label)}"` : ''}>`
          + `${ico}<span class="wf-sidebar-label">${esc(it.label)}</span></a></li>`;
      }).join('');
      const brand = el.attr('brand') || el.attr('icon')
        ? `<div class="wf-sidebar-brand"${collapsed ? ` title="${esc(el.attr('brand'))}"` : ''}>${WF.icon(el.attr('icon'))}<span class="wf-sidebar-label">${esc(el.attr('brand'))}</span></div>` : '';
      const user = el.attr('user')
        ? `<span class="wf-sidebar-user"${collapsed ? ` title="${esc(el.attr('user'))}"` : ''}>${WF.icon('user')}<span class="wf-sidebar-label">${esc(el.attr('user'))}</span></span>` : '';
      const end = el.content.trim() || user ? `<div class="wf-sidebar-end">${el.content}${user}</div>` : '';
      return `<nav class="wf-sidebar${collapsed ? ' is-collapsed' : ''}">${brand}<ul class="wf-sidebar-items">${rows}</ul>${end}</nav>`;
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
    attrs: { primary: 'Variante principale', secondary: 'Variante secondaire', danger: 'Variante danger', ghost: 'Variante discrète', icon: 'Icône', href: 'Lien (rend un <a>)', disabled: 'Désactivé', block: 'Pleine largeur' },
    example: '<wf-button primary>Valider</wf-button> <wf-button secondary>Brouillon</wf-button> <wf-button>Annuler</wf-button> <wf-button danger icon="trash">Supprimer</wf-button> <wf-button ghost icon="edit"></wf-button> <wf-button disabled>Indisponible</wf-button>',
    render(el) {
      const v = ['primary', 'secondary', 'danger', 'ghost'].find((k) => el.bool(k));
      const label = el.content.trim();
      const cls = `wf-btn${v ? ` wf-btn-${v}` : ''}${label ? '' : ' wf-btn-icon'}${el.bool('block') ? ' wf-btn-block' : ''}`;
      const inner = WF.icon(el.attr('icon')) + (label ? `<span>${label}</span>` : '');
      return el.attr('href') && !el.bool('disabled')
        ? `<a class="${cls}" href="${esc(el.attr('href'))}">${inner}</a>`
        : `<button type="button" class="${cls}"${el.bool('disabled') ? ' disabled' : ''}>${inner}</button>`;
    },
  });

  WF.define('wf-input', {
    description: 'Champ de saisie avec libellé. Avec rows, devient une zone de texte.',
    attrs: { ...FIELD_ATTRS, type: 'text, email, password, number, date, time, search, tel, url', placeholder: 'Texte indicatif', value: 'Valeur', rows: 'Nombre de lignes (zone de texte)' },
    example: `<wf-input label="E-mail" type="email" placeholder="nom@exemple.com" required></wf-input>
<wf-input type="search" placeholder="Rechercher..."></wf-input>
<wf-input label="Code" value="AB-12" error="Code inconnu"></wf-input>
<wf-input label="Commentaire" rows="3" hint="500 caractères maximum"></wf-input>`,
    render(el) {
      const id = uid(), type = el.attr('type', 'text'), rows = el.num('rows');
      const common = `id="${id}" class="wf-control" placeholder="${esc(el.attr('placeholder'))}"${el.bool('required') ? ' required' : ''}${el.bool('disabled') ? ' disabled' : ''}`;
      const ctl = rows
        ? `<textarea ${common} rows="${rows}">${esc(el.attr('value'))}</textarea>`
        : `<span class="wf-input-wrap${type === 'search' ? ' has-icon' : ''}">${type === 'search' ? WF.icon('search') : ''}<input ${common} type="${esc(type)}" value="${esc(el.attr('value'))}"></span>`;
      return field(el, id, ctl);
    },
  });

  WF.define('wf-select', {
    description: 'Liste déroulante avec libellé.',
    attrs: { ...FIELD_ATTRS, options: 'Options : A|*B (sélectionnée)|C', placeholder: 'Option vide indicative' },
    example: '<wf-select label="Pays" placeholder="Choisir..." options="Sénégal|Côte d\'Ivoire|Mali"></wf-select>',
    render(el) {
      const id = uid(), opts = el.list('options').map(item), sel = opts.some((o) => o.active);
      const ph = el.attr('placeholder') ? `<option value=""${sel ? '' : ' selected'}>${esc(el.attr('placeholder'))}</option>` : '';
      return field(el, id, `<select id="${id}" class="wf-control"${el.bool('disabled') ? ' disabled' : ''}>${ph}${opts.map((o) => `<option${o.active ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`);
    },
  });

  WF.define('wf-checkbox', {
    description: 'Case à cocher. Libellé via label ou contenu.',
    attrs: { label: 'Libellé', checked: 'Cochée', disabled: 'Désactivée' },
    example: '<wf-checkbox label="Se souvenir de moi" checked></wf-checkbox><wf-checkbox>J\'accepte les conditions</wf-checkbox>',
    render: (el) => `<label class="wf-check"><input type="checkbox"${el.bool('checked') ? ' checked' : ''}${el.bool('disabled') ? ' disabled' : ''}><span>${el.attr('label') ? esc(el.attr('label')) : el.content}</span></label>`,
  });

  WF.define('wf-radio', {
    description: 'Groupe de boutons radio.',
    attrs: { label: 'Libellé du groupe', options: 'Options : A|*B (sélectionnée)|C', inline: 'Sur une ligne' },
    example: '<wf-radio label="Fréquence" options="*Aucune|Hebdomadaire|Mensuelle" inline></wf-radio>',
    render(el) {
      const name = uid();
      return `<fieldset class="wf-field wf-choice${el.bool('inline') ? ' is-inline' : ''}">${el.attr('label') ? `<legend class="wf-label">${esc(el.attr('label'))}</legend>` : ''}<div class="wf-choice-list">`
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
    description: 'Colonne optionnelle dans wf-columns, avec titre et étendue.',
    attrs: { title: 'Titre de la colonne', span: 'Nombre de colonnes occupées' },
    example: `<wf-columns cols="3">
  <wf-col title="Large" span="2"><wf-placeholder kind="chart" height="120"></wf-placeholder></wf-col>
  <wf-col title="Étroite"><wf-placeholder kind="text" lines="4"></wf-placeholder></wf-col>
</wf-columns>`,
    render: (el) => (el.attr('title') ? `<h3 class="wf-col-title">${esc(el.attr('title'))}</h3>` : '') + el.content,
    setup(el) { el.style.gridColumn = el.attr('span') ? `span ${el.num('span', 1)}` : ''; },
  });

  WF.define('wf-row', {
    description: 'Ligne horizontale (barre d\'outils, filtres, boutons).',
    attrs: { align: 'start (défaut), center, end, between' },
    example: '<wf-row align="end"><wf-button>Annuler</wf-button><wf-button primary>Valider</wf-button></wf-row>',
    render: (el) => `<div class="wf-row" data-align="${esc(el.attr('align', 'start'))}">${el.content}</div>`,
  });

  WF.define('wf-table', {
    description: 'Tableau. Contenu : une ligne par rangée, cellules séparées par | (HTML et composants autorisés). Sans contenu : rangées fictives.',
    attrs: { columns: 'En-têtes : Nom|E-mail|Statut', rows: 'Nombre de rangées fictives (défaut 3)', selectable: 'Colonne de cases à cocher', paged: 'Pagination', total: 'Total affiché dans la pagination', empty: 'Message d\'état vide (affiché si aucune ligne)' },
    example: `<wf-table columns="Nom|Ville|Statut|" selectable paged total="42">
  Awa Diop | Dakar | <wf-badge variant="success">Actif</wf-badge> | <wf-button ghost icon="edit"></wf-button>
  Koffi Mensah | Lomé | <wf-badge variant="warning">En attente</wf-badge> | <wf-button ghost icon="edit"></wf-button>
</wf-table>
<wf-table columns="Produit|Prix|Stock" rows="2"></wf-table>`,
    render(el) {
      const cols = el.list('columns');
      const raw = el.attr('columns');
      if (raw.trim().endsWith('|')) cols.push('');
      const lines = el.content.split('\n').map((l) => l.trim()).filter(Boolean);
      const sel = el.bool('selectable');
      const cb = '<input type="checkbox">';
      let body;
      if (lines.length) {
        body = lines.map((l) => `<tr>${sel ? `<td class="wf-td-sel">${cb}</td>` : ''}${splitCells(l).map((c) => `<td>${c}</td>`).join('')}</tr>`).join('');
      } else if (el.attr('empty')) {
        body = `<tr><td class="wf-td-empty" colspan="${cols.length + (sel ? 1 : 0)}">${esc(el.attr('empty'))}</td></tr>`;
      } else {
        body = Array.from({ length: el.num('rows', 3) }, () => `<tr>${sel ? `<td class="wf-td-sel">${cb}</td>` : ''}${cols.map(() => '<td><span class="wf-skel"></span></td>').join('')}</tr>`).join('');
      }
      const head = `<thead><tr>${sel ? `<th class="wf-td-sel">${cb}</th>` : ''}${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>`;
      const n = lines.length || el.num('rows', 3);
      const foot = el.bool('paged')
        ? `<div class="wf-table-foot"><span>1–${n} sur ${esc(el.attr('total', String(n * 4)))}</span><span class="wf-pager"><button type="button">‹</button><button type="button" class="is-active">1</button><button type="button">2</button><button type="button">3</button><button type="button">›</button></span></div>` : '';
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

  WF.define('wf-tabs', {
    description: 'Onglets cliquables. Enfants <wf-tab label="…">, ou attribut items pour un simple sélecteur.',
    attrs: { items: 'Onglets sans panneau : A|*B|C' },
    example: `<wf-tabs>
  <wf-tab label="Général" active><wf-placeholder kind="text" lines="2"></wf-placeholder></wf-tab>
  <wf-tab label="Sécurité"><wf-switch label="Double authentification"></wf-switch></wf-tab>
</wf-tabs>`,
    render: (el) => `<div class="wf-tabs-head" role="tablist"></div><div class="wf-tabs-body">${el.content}</div>`,
    setup(el) {
      const head = el.querySelector(':scope > .wf-tabs-head');
      const body = el.querySelector(':scope > .wf-tabs-body');
      const panels = [...body.children].filter((c) => c.localName === 'wf-tab');
      const labels = panels.length
        ? panels.map((p) => ({ label: p.getAttribute('label') || 'Onglet', active: p.hasAttribute('active') }))
        : el.list('items').map(item);
      head.innerHTML = labels.map((l) => `<button type="button" role="tab" class="wf-tab-btn">${esc(l.label)}</button>`).join('');
      const btns = [...head.children];
      const show = (i) => {
        btns.forEach((b, j) => b.classList.toggle('is-active', j === i));
        panels.forEach((p, j) => p.classList.toggle('wf-is-hidden', j !== i));
      };
      btns.forEach((b, i) => b.addEventListener('click', () => show(i)));
      show(Math.max(0, labels.findIndex((l) => l.active)));
      body.classList.toggle('wf-is-hidden', !panels.length);
    },
  });

  WF.define('wf-tab', {
    description: 'Panneau d\'onglet (enfant de wf-tabs).',
    attrs: { label: 'Libellé de l\'onglet', active: 'Onglet affiché au départ' },
    render: (el) => `<div class="wf-tab-panel">${el.content}</div>`,
  });

  WF.define('wf-modal', {
    description: 'Fenêtre modale, dessinée dans la page (illustration d\'état).',
    attrs: { title: 'Titre' },
    slots: { actions: 'Boutons du pied' },
    example: `<wf-modal title="Supprimer la réservation ?">
  Cette action est définitive.
  <wf-button slot="actions">Annuler</wf-button>
  <wf-button slot="actions" danger>Supprimer</wf-button>
</wf-modal>`,
    render(el) {
      const actions = el.slotted('actions');
      return `<div class="wf-modal-scene"><div class="wf-modal" role="dialog"><header class="wf-modal-head"><strong>${esc(el.attr('title'))}</strong>${WF.icon('x')}</header>`
        + `<div class="wf-modal-body">${el.content}</div>${actions ? `<footer class="wf-modal-foot">${actions}</footer>` : ''}</div></div>`;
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
      '- `wf-table` : une ligne de texte par rangée, cellules séparées par `|`.',
      '- Préfixe `wf-` réservé à la bibliothèque ; composants de projet en `app-` (ou autre préfixe).',
      '- Composite déclaratif : `<wf-define name="app-x" params="a, b=défaut"><template>… {{a}} … <wf-slot></wf-slot></template></wf-define>`.',
      '- Layout d\'application : `<wf-layout>` (slots `header`, `sidebar`, `footer`) avec `<wf-sidebar>` et `<wf-nav>`, écrit une fois dans un composite réutilisé par chaque écran.',
      '',
      '## Application entière en JSON', '',
      'Pour décrire plusieurs écrans d\'un coup : un fichier `app.json` (schéma `wf-app.schema.json`), puis `npm run generate -- app.json` produit `layout.html` (menu latéral construit depuis les écrans) et une page par écran.',
      '',
      '- Racine : `{ "app": { "name", "icon", "theme", "user", "lib", "styles", "scripts", "imports", "header", "sidebar", "menu" }, "screens": [ { "file", "title", "icon", "group", "crumbs", "content" } ] }`.',
      '- Nœud = chaîne (HTML) ou objet à **une seule clé**, le nom du composant (préfixe `wf-` optionnel) : `{ "card": { "title": "Profil", "content": [ … ] } }`.',
      '- Valeurs d\'attributs : chaîne ou nombre ; `true` = booléen présent ; liste = valeurs jointes par `|` (`"options": ["A", "B"]`).',
      '- `content` : chaîne, nœud ou liste de nœuds ; une liste de chaînes dans une liste = ligne de tableau (`["30/11", "Salle A"]`) ; `"slots": { "actions": [ … ] }` pour les slots nommés.',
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
