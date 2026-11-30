/*
 * Composants du projet écrits en JavaScript (préfixe app-).
 * - app-page-header : composite (n'assemble que des wf-*)
 * - app-timeslots   : nouvelle primitive, avec ses styles dans app.css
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

WF.define('app-timeslots', {
  description: 'Créneaux horaires d\'une salle : libres, occupés (barrés) et choisis.',
  attrs: {
    label: 'Libellé au-dessus de la grille',
    slots: 'Créneaux : 08:00|09:00|10:00 ; « * » devant = occupé, « + » devant = choisi',
  },
  example: '<app-timeslots label="Créneaux du 30/11" slots="08:00|*09:00|*10:00|+11:00|14:00|15:00"></app-timeslots>',
  render(el) {
    const cells = el.list('slots').map((s) => {
      const state = s.startsWith('*') ? 'is-busy' : s.startsWith('+') ? 'is-selected' : '';
      return `<li class="${state}">${WF.esc(s.replace(/^[*+]/, ''))}</li>`;
    }).join('');
    return `${el.attr('label') ? `<span class="app-timeslots-label">${WF.esc(el.attr('label'))}</span>` : ''}<ul class="app-timeslots">${cells}</ul>`;
  },
});
