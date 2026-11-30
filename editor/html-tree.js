// Analyse HTML tolérante avec positions : sert à relier l'aperçu au code (sélection), à l'inspecteur,
// aux actions sur les blocs et à la vérification. Pas un parseur complet : il suit les balises.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const TAG = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/**
 * Nœud : { tag, start, openEnd, end, attrs: [{ name, value, start, end }], children, parent, selfClosing }
 * (start = position du « < », openEnd = après le « > » de la balise ouvrante, end = après la balise fermante).
 */
export function parse(text) {
  const root = { tag: '#root', start: 0, openEnd: 0, end: text.length, attrs: [], children: [], parent: null };
  const stack = [root];
  TAG.lastIndex = 0;
  let m;
  while ((m = TAG.exec(text))) {
    if (m[0].startsWith('<!--')) continue;
    if (m[1]) { // balise fermante : on remonte jusqu'à l'ouvrante correspondante
      const tag = m[1].toLowerCase();
      const i = stack.map((n) => n.tag).lastIndexOf(tag);
      if (i > 0) {
        for (let k = stack.length - 1; k >= i; k--) stack[k].end = k === i ? m.index + m[0].length : m.index;
        stack.length = i;
      }
      continue;
    }
    const tag = m[2].toLowerCase();
    const parent = stack[stack.length - 1];
    const node = { tag, start: m.index, openEnd: m.index + m[0].length, end: m.index + m[0].length, attrs: parseAttrs(m[3] || '', m.index + 1 + m[2].length), children: [], parent, selfClosing: !!m[4] };
    parent.children.push(node);
    if (VOID.has(tag) || node.selfClosing) continue;
    if (RAW.has(tag)) {
      const close = text.toLowerCase().indexOf(`</${tag}`, node.openEnd);
      const stop = close < 0 ? text.length : text.indexOf('>', close) + 1 || text.length;
      node.end = stop;
      TAG.lastIndex = stop;
      continue;
    }
    stack.push(node);
  }
  for (let k = stack.length - 1; k > 0; k--) stack[k].end = text.length;
  return root;
}

function parseAttrs(str, offset) {
  const out = [];
  ATTR.lastIndex = 0;
  let m;
  while ((m = ATTR.exec(str))) {
    if (!m[0].trim()) { ATTR.lastIndex++; continue; }
    out.push({ name: m[1].toLowerCase(), value: m[2] ?? m[3] ?? m[4] ?? null, start: offset + m.index, end: offset + m.index + m[0].length });
  }
  return out;
}

export const walk = (node, fn) => { for (const c of node.children) { fn(c); walk(c, fn); } };
export const isCustom = (n) => n.tag.includes('-');
export const attr = (n, name) => n.attrs.find((a) => a.name === name)?.value;

/** Élément personnalisé le plus profond qui contient la position (ou null). */
export function nodeAt(root, pos, filter = isCustom) {
  let found = null;
  const visit = (n) => {
    for (const c of n.children) {
      if (c.start <= pos && pos <= c.end) { if (filter(c)) found = c; visit(c); }
    }
  };
  visit(root);
  return found;
}

export function nodeByStart(root, start) {
  let found = null;
  walk(root, (n) => { if (n.start === start) found = n; });
  return found;
}

/** Copie du texte pour l'aperçu : data-wf-src="position" sur chaque élément personnalisé (hors <template>). */
export function annotate(text, root = parse(text)) {
  const inserts = [];
  const visit = (n, inTemplate) => {
    for (const c of n.children) {
      const tpl = inTemplate || c.tag === 'template';
      if (isCustom(c) && !tpl && !c.attrs.some((a) => a.name === 'data-wf-src')) {
        inserts.push([c.openEnd - (c.selfClosing ? 2 : 1), ` data-wf-src="${c.start}"`]);
      }
      visit(c, tpl);
    }
  };
  visit(root, false);
  let out = text;
  for (const [pos, s] of inserts.sort((a, b) => b[0] - a[0])) out = out.slice(0, pos) + s + out.slice(pos);
  return out;
}

const escAttr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Nouvelle balise ouvrante après modification d'un attribut (valeur null = booléen présent, undefined = retiré). */
export function rewriteOpenTag(text, node, name, value) {
  const original = text.slice(node.start, node.openEnd);
  const tagName = original.match(/^<([^\s>/]+)/)[1];
  const parts = [];
  let done = false;
  for (const a of node.attrs) {
    if (a.name === name) {
      done = true;
      if (value !== undefined) parts.push(value === null ? name : `${name}="${escAttr(value)}"`);
    } else parts.push(text.slice(a.start, a.end));
  }
  if (!done && value !== undefined) parts.push(value === null ? name : `${name}="${escAttr(value)}"`);
  return `<${tagName}${parts.length ? ` ${parts.join(' ')}` : ''}${node.selfClosing ? ' />' : '>'}`;
}

/** Indentation de la ligne où commence une position. */
export const indentAt = (text, pos) => (text.slice(text.lastIndexOf('\n', pos - 1) + 1, pos).match(/^[ \t]*/) || [''])[0];

/** Réindente un bloc de texte (sa première ligne n'est pas préfixée). */
export function reindent(block, from, to) {
  return block.split('\n').map((l, i) => (i === 0 ? l : (l.startsWith(from) ? to + l.slice(from.length) : to + l.trimStart()))).join('\n');
}
