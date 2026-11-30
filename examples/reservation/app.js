/*
 * Composants du projet écrits en JavaScript (préfixe app-).
 * - app-page-header : composite (n'assemble que des wf-*)
 * - app-stepper     : nouvelle primitive, avec ses styles dans app.css
 */

WF.define('app-page-header', {
  description: 'En-tête de page de liste : titre, sous-titre et action principale.',
  attrs: { title: 'Titre', subtitle: 'Sous-titre', action: 'Libellé du bouton principal', href: 'Lien du bouton' },
  example: '<app-page-header title="Clients" subtitle="248 clients" action="+ Ajouter"></app-page-header>',
  render: (el) => `
    <wf-heading title="${WF.esc(el.attr('title'))}" subtitle="${WF.esc(el.attr('subtitle'))}">
      ${el.content}
      ${el.attr('action') ? `<wf-button primary href="${WF.esc(el.attr('href', '#'))}">${WF.esc(el.attr('action'))}</wf-button>` : ''}
    </wf-heading>`,
});

WF.define('app-stepper', {
  description: 'Indicateur d\'étapes d\'un formulaire en plusieurs temps.',
  attrs: { steps: 'Étapes : Infos|Options|Confirmation', current: 'Numéro de l\'étape en cours (à partir de 1)' },
  example: '<app-stepper steps="Informations|Équipements|Confirmation" current="2"></app-stepper>',
  render(el) {
    const cur = el.num('current', 1);
    return `<ol class="app-stepper">${el.list('steps').map((s, i) => {
      const n = i + 1;
      const state = n < cur ? 'is-done' : n === cur ? 'is-current' : '';
      return `<li class="${state}"><span class="app-stepper-dot">${n < cur ? WF.icon('check') : n}</span>${WF.esc(s)}</li>`;
    }).join('')}</ol>`;
  },
});
