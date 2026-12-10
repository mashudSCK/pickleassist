import { createGame, getMatch, getService, matchTitle, quarterfinalByeCount, tournamentProgress } from './core.js';
import { rulebook } from './rules.js';

const glyphs = {
  home: '<path d="m3 10 9-7 9 7v10H3zM9 20v-7h6v7"/>',
  bracket: '<path d="M3 4h5v6H3m0 4h5v6H3m5-13h5v10H8m5-5h5m0-3h3v6h-3z"/>',
  matches: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 13h6m-6 3h6"/>',
  rules: '<path d="M4 5h6a2 2 0 0 1 2 2v13a3 3 0 0 0-3-2H4zm16 0h-6a2 2 0 0 0-2 2v13a3 3 0 0 1 3-2h5z"/>',
  settings: '<path d="M5 7h14M5 12h14M5 17h14"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="11" cy="17" r="2"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6 6-6-6 6-6"/>',
  teams: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 1 1 0 6m0 3a5 5 0 0 1 4 5v1"/>',
  practice: '<path d="m10 14-6 6m7-4-3-3m0 0 5-7a5 5 0 1 1 6 8l-8 4z"/><circle cx="5" cy="6" r="2"/>',
  backup: '<path d="M12 3v12m-4-4 4 4 4-4m-12 5v5h16v-5"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  undo: '<path d="M9 5 4 10l5 5m-5-5h11a5 5 0 0 1 0 10"/>',
  redo: '<path d="m15 5 5 5-5 5m5-5H9a5 5 0 0 0 0 10"/>',
  timer: '<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2 2m-5-13h6m3 3 2 2"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  trophy: '<path d="M8 4h8v7a4 4 0 0 1-8 0zm0 2H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4m-4 2v5m-4 0h8"/>',
  court: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M12 5v14M8 5v14m8-14v14M3 12h5m8 0h5"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  speaker: '<path d="M4 9h4l5-4v14l-5-4H4zm12 0a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
};

export const escapeHtml = (value = '') => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const esc = escapeHtml;
const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[name]}</svg>`;
const checked = value => value ? ' checked' : '';
const selected = value => value ? ' selected' : '';
const disabled = value => value ? ' disabled' : '';
const action = (name, title, { id, value, kind = 'secondary', off = false, symbol, label, focus = false } = {}) =>
  `<button class="button ${kind}" type="button" data-action="${name}"${id == null ? '' : ` data-id="${esc(id)}"`}${value == null ? '' : ` data-value="${esc(value)}"`}${label ? ` aria-label="${esc(label)}"` : ''}${focus ? ' autofocus' : ''}${disabled(off)}>${symbol ? icon(symbol) : ''}${esc(title)}</button>`;
const link = (href, title, kind = 'secondary', symbol) => `<a class="button ${kind}" href="#${esc(href)}">${symbol ? icon(symbol) : ''}${esc(title)}</a>`;
const back = (href, title) => link(href, title, 'quiet back-link', 'back');
const submit = title => `<button type="submit" class="button primary">${esc(title)}${icon('arrow')}</button>`;
const pad = number => String(number).padStart(2, '0');
const statusLabels = { pending: 'Pending', bye: 'Automatic bye', ready: 'Ready', 'in-progress': 'In progress', paused: 'Paused', 'game-complete': 'Game complete', 'between-games': 'Between games', 'result-pending': 'Confirm result', completed: 'Completed', forfeited: 'Forfeited' };
const liveStatuses = new Set(['in-progress', 'paused', 'game-complete', 'between-games', 'result-pending']);
const doneStatuses = new Set(['completed', 'forfeited']);
const status = match => `<span class="status status-${match.status}">${statusLabels[match.status] ?? 'Pending'}</span>`;
const format = ({ bestOf, target }) => `${bestOf === 1 ? 'Single game' : 'Best of 3'} to ${target} · Win by 2`;
const dateText = date => date ? new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : '';
const teamById = (tournament, id) => tournament?.teams.find(team => team.id === id);
const matchTeams = (tournament, match) => match.teams.map(id => teamById(tournament, id));
const activeMatches = tournament => tournament?.matches.filter(match => liveStatuses.has(match.status)) ?? [];
const listTitle = (title, description = '', controls = '') => `<div class="page-title"><div><h1>${esc(title)}</h1>${description ? `<p>${esc(description)}</p>` : ''}</div>${controls}</div>`;
const empty = (title, body, controls = '') => `<section class="panel empty"><h2>${esc(title)}</h2><p>${esc(body)}</p>${controls}</section>`;

export function renderHeader({ route }) {
  const backToScoring = ['live', 'match', 'manual', 'correct'].includes(route);
  return `<div class="header-inner">
    <a class="brand" href="#home" aria-label="PickleAssist home"><img src="./assets/icons/icon.svg" alt="" width="38" height="38"><span>Pickle<span class="brand-accent">Assist</span></span></a>
    ${backToScoring ? '' : '<a class="button quiet header-settings" href="#settings" aria-label="Settings"' + (route === 'settings' ? ' aria-current="page"' : '') + '>' + icon('settings') + '</a>'}
  </div>`;
}

export function renderNav(route) {
  if (['live', 'match', 'manual', 'correct'].includes(route)) return '';
  const current = route === 'history' ? 'matches' : route;
  return `<div class="nav-inner">${['home', 'bracket', 'matches', 'rules'].map(key => `<a href="#${key}"${current === key ? ' aria-current="page"' : ''}>${icon(key)}<span>${key[0].toUpperCase()}${key.slice(1)}</span></a>`).join('')}</div>`;
}

export function renderModal(modal) {
  if (!modal) return '';
  return `<div class="dialog-content"><h1 id="dialog-title">${esc(modal.title)}</h1><p>${esc(modal.message)}</p>${modal.body ?? ''}<div class="button-row">${modal.cancelLabel === false ? '' : action('modal-cancel', modal.cancelLabel ?? 'Cancel', {focus: true})}${action('modal-confirm', modal.confirmLabel ?? 'Continue', {kind: 'primary', focus: modal.cancelLabel === false})}</div></div>`;
}

function quickLink(href, label, sub, symbol) {
  return `<a href="#${href}" class="quick-link"><span class="quick-icon">${icon(symbol)}</span><span><strong>${esc(label)}</strong><small>${esc(sub)}</small></span>${icon('arrow')}</a>`;
}

function dashboard(state) {
  const { tournament } = state;
  const progress = tournament ? tournamentProgress(tournament) : null;
  const active = activeMatches(tournament);
  const ready = tournament?.matches.find(match => match.status === 'ready');
  const next = active[0] ?? ready;
  const champion = teamById(tournament, progress?.champion);
  const quick = [
    ['bracket', 'Bracket', 'Rounds and progression', 'bracket'], ['teams', 'Teams', 'Registration and seeding', 'teams'],
    ['practice', 'Practice', 'Rehearse scoring', 'practice'], ['rules', 'Rulebook', 'Offline officiating guide', 'rules'],
    ['history', 'Match history', 'Results and corrections', 'matches'], ['backup', 'Backup', 'Export or restore records', 'backup'],
  ];
  return `<div class="page dashboard">${listTitle('Tournament desk', 'Your courtside companion.')}
    ${state.updateReady ? `<div class="notice" role="status">An app update is available. ${action('apply-update', 'Apply update', {off: active.length > 0 || activeMatches(state.practice).length > 0})}</div>` : ''}
    <section class="${tournament ? 'tournament-hero' : 'tournament-intro'}"><div class="hero-content">${tournament ? '<p class="eyebrow">Active tournament</p>' : ''}
      <h2>${esc(tournament?.name ?? 'Set up your event')}</h2>
      <p>${tournament ? `${esc(dateText(tournament.date))} · Doubles single elimination` : 'Register teams, draw the bracket, and score your first doubles match.'}</p>
      ${progress ? `<dl class="hero-stats"><div><dt>Teams</dt><dd>${tournament.teams.length}</dd></div><div><dt>Players</dt><dd>${tournament.teams.length * 2}</dd></div><div><dt>Matches</dt><dd>${progress.total}</dd></div></dl>` : ''}
      ${progress ? `<div class="progress-info"><div><strong>Tournament progress</strong><span>${progress.completed} of ${progress.total} completed</span></div><progress max="${progress.total}" value="${progress.completed}" aria-label="Tournament progress"></progress></div>` : ''}
      <div class="button-row hero-actions">${champion ? `<p class="champion">${icon('trophy')} Champion · ${esc(champion.name)}</p>` : ''}
      ${next ? link(`${active.length ? 'live' : 'match'}/${next.id}`, active.length ? 'Resume match' : 'Start match', 'primary', 'arrow') : tournament ? link('bracket', 'View bracket', 'primary', 'bracket') : `${link('setup', 'Set up tournament', 'primary', 'arrow')}${action('sample', 'Use sample tournament', {kind: 'secondary'})}`}</div>
    </div>${tournament ? '<svg class="hero-court" viewBox="0 0 440 200" aria-hidden="true"><path d="M3 3h434v194H3zM220 3v194M151 3v194m138-194v194M3 100h148m138 0h148"/><circle cx="89" cy="56" r="13"/><circle cx="349" cy="144" r="9"/><path class="hero-serve" d="m89 56 260 88"/></svg>' : ''}</section>
    ${tournament ? `<section class="dashboard-section"><div class="section-title"><h2>Court activity</h2>${link('matches', 'View matches', 'quiet', 'arrow')}</div>${courtList(tournament)}</section>` : ''}
    <section class="dashboard-section"><div class="section-title"><h2>Courtside tools</h2></div><div class="quick-grid">${quick.map(args => quickLink(...args)).join('')}</div></section>
  </div>`;
}

function courtList(tournament, { showSetupLink = true } = {}) {
  const active = activeMatches(tournament);
  const groups = tournament.courts.map(name => [name, active.find(match => match.court === name)]);
  for (const match of active.filter(item => !item.court)) groups.push(['Unassigned court', match]);
  if (groups.length === 0) return `<p class="inline-empty">Court count is optional.${showSetupLink ? ' ' + link('settings', 'Configure courts', 'quiet') : ''}</p>`;
  return `<div class="court-list">${groups.map(([name, match]) => {
    const teams = match ? matchTeams(tournament, match) : [];
    return `<article class="court-row"><div class="quick-icon">${icon('court')}</div><div><h3>${esc(name)}</h3>${match ? `<p>${teams.map(team => esc(team?.name)).join(' vs ')}</p>` : ''}</div>${match ? `<div class="court-row-score">${match.game?.score.join('–') ?? ''}${link(`live/${match.id}`, match.status === 'paused' ? 'Resume paused match' : 'Open match', 'quiet')}</div>` : '<span class="status status-ready">Available</span>'}</article>`;
  }).join('')}</div>`;
}

function matchRoute(match) {
  return `${liveStatuses.has(match.status) ? 'live' : 'match'}/${match.id}`;
}

function matchEntry(tournament, match, className = 'match-row') {
  const teams = matchTeams(tournament, match);
  const scores = [...displayScore(match), ...(match.game ? [match.game.score] : [])];
  const teamRows = teams.map((team, index) => {
    const winner = team && team.id === match.winner;
    const source = match.sources[index];
    const feeder = source?.match ? getMatch(tournament, source.match) : null;
    const byeNote = feeder?.status === 'bye' ? (team ? 'Advanced by bye' : 'Quarterfinal bye') : '';
    return `<div class="match-team${winner ? ' match-winner' : ''}"><span>${winner ? icon('check') : ''}${esc(team?.name ?? 'To be determined')}${byeNote ? `<small class="match-bye-note">${byeNote}</small>` : ''}</span><span class="match-score">${scores.map(score => score[index]).join(' · ')}</span></div>`;
  }).join('');
  const information = `<div class="match-meta"><strong>${matchTitle(tournament, match)}</strong>${status(match)}</div>${teamRows}${match.court ? `<div class="match-court">${icon('court')}${esc(match.court)}</div>` : ''}`;
  return match.status === 'pending' ? `<article class="${className}">${information}</article>` : `<a class="${className}" href="#${matchRoute(match)}">${information}</a>`;
}

function matchRows(tournament, matches) {
  return `<ul class="match-list" role="list">${matches.map(match => `<li>${matchEntry(tournament, match)}</li>`).join('')}</ul>`;
}

function roundGroups(tournament) {
  const groups = new Map();
  for (const match of tournament.matches) {
    if (!groups.has(match.label)) groups.set(match.label, []);
    groups.get(match.label).push(match);
  }
  return [...groups.entries()];
}

function roundSection(tournament, [label, matches]) {
  return `<section class="round-section"><h2>${esc(label)}</h2><div class="match-grid">${matches.filter(match => match.status !== 'bye').map(match => matchEntry(tournament, match, 'match-card')).join('')}</div></section>`;
}

function byeCard(tournament, match) {
  const winner = teamById(tournament, match.winner);
  const source = match.sources.find(item => item.match);
  const entrant = winner?.name ?? (source ? `Winner of ${matchTitle(tournament, getMatch(tournament, source.match))}` : 'To be determined');
  return `<article class="bye-card"><strong>Bye</strong><span>${esc(entrant)}</span></article>`;
}

function bracketTree(tournament, rounds, { percent, min, max }) {
  // Keep a slot for each feeder into the second round, including an empty feeder.
  const opening = rounds[1]?.[1].flatMap(match =>
    match.sources.map(source => source.match ? getMatch(tournament, source.match) : null)) ?? rounds[0][1];
  return `<div class="bracket-tree-toolbar">
    <div class="bracket-pan" role="group" aria-label="Scroll bracket">
      ${action('bracket-pan', '', { value: -1, label: 'Scroll bracket left', symbol: 'back', kind: 'quiet' })}
      ${action('bracket-pan', '', { value: 1, label: 'Scroll bracket right', symbol: 'arrow', kind: 'quiet' })}
    </div>
    <p class="sr-only" id="bracket-scroll-hint">Swipe or use the arrow keys to see more rounds. Pinch or use the zoom buttons to change the bracket size.</p>
    <div class="bracket-zoom" role="group" aria-label="Bracket zoom">
      <button class="button quiet" type="button" data-action="bracket-zoom" data-value="-10" aria-label="Zoom out" aria-disabled="${percent <= min}">−</button>
      <output data-bracket-zoom aria-label="Zoom level">${percent}%</output>
      <button class="button quiet" type="button" data-action="bracket-zoom" data-value="10" aria-label="Zoom in" aria-disabled="${percent >= max}">+</button>
    </div>
  </div>
    <div class="bracket-scroll" tabindex="0" role="region" aria-label="Bracket tree" aria-describedby="bracket-scroll-hint">
      <div class="bracket-tree" style="--opening-matches:${opening.length}; --bracket-zoom:${percent}%">
        ${rounds.map(([label, matches], index) => `<section class="tree-round" style="--round-span:${2 ** index}"><h2>${esc(label)}</h2>
          ${(index === 0 ? opening : matches).map(match => !match
            ? '<div class="tree-node tree-empty" aria-hidden="true"></div>'
            : `<div class="tree-node">${match.status === 'bye' ? byeCard(tournament, match) : matchEntry(tournament, match, 'match-card')}</div>`).join('')}
        </section>`).join('')}
      </div>
    </div>`;
}

function bracket(state) {
  const practice = state.id === 'practice';
  const tournament = practice ? state.practice : state.tournament;
  if (!tournament) return `<div class="page">${listTitle('Bracket')}${empty('No bracket yet', 'Create a tournament to generate the draw.', link('setup', 'Set up tournament', 'primary'))}</div>`;
  const rounds = roundGroups(tournament);
  const tree = state.bracketMode === 'tree';
  const champion = teamById(tournament, tournamentProgress(tournament).champion);
  const mainRounds = rounds.filter(([label]) => label !== 'Third place');
  const third = rounds.find(([label]) => label === 'Third place');
  return `<div class="page">${practice ? back('practice', 'Practice') : ''}${listTitle(practice ? 'Practice bracket' : 'Tournament bracket', tournament.name)}
    ${champion ? `<div class="notice champion">${icon('trophy')} Champion · ${esc(champion.name)}</div>` : ''}
    <div class="segmented" role="group" aria-label="Bracket display"><button type="button" data-action="bracket-mode" data-value="rounds" aria-pressed="${!tree}">By round</button><button type="button" data-action="bracket-mode" data-value="tree" aria-pressed="${tree}">Bracket tree</button></div>
    ${tree ? bracketTree(tournament, mainRounds, state.bracketZoom) + (third ? roundSection(tournament, third) : '')
      : rounds.map(round => roundSection(tournament, round)).join('')}
  </div>`;
}

function matchList(state) {
  const { tournament, route } = state;
  const history = route === 'history';
  const title = history ? 'Match history' : 'Matches';
  if (!tournament) return `<div class="page matches-page">${listTitle(title)}${empty('No tournament matches', 'Set up a tournament to see its matches here.', link('setup', 'Set up tournament', 'primary'))}</div>`;
  const query = (state.query ?? '').toLowerCase().trim();
  const filter = state.filter ?? (history ? 'played' : 'all');
  const matches = tournament.matches.filter(match => {
    if (match.status === 'bye') return false;
    if (filter === 'played' && !liveStatuses.has(match.status) && !doneStatuses.has(match.status)) return false;
    if (filter === 'active' && !liveStatuses.has(match.status)) return false;
    if (filter === 'completed' && !doneStatuses.has(match.status)) return false;
    if (filter === 'ready' && match.status !== 'ready') return false;
    return [matchTitle(tournament, match), match.label, match.court, ...matchTeams(tournament, match).map(team => team?.name)].join(' ').toLowerCase().includes(query);
  });
  return `<div class="page matches-page">${listTitle(title, tournament.name, history ? link('matches', 'All matches', 'quiet') : link('history', 'Match history', 'quiet'))}
    ${history ? '' : `<section class="dashboard-section court-overview"><div class="section-title"><h2>Courts</h2>${link('settings', 'Configure courts', 'quiet')}</div>${courtList(tournament, { showSetupLink: false })}</section>`}
    <div class="filter-row"><label>Search matches<input type="search" data-input="query" value="${esc(state.query)}" placeholder="Team, round, or court"></label><label>Status<select data-input="filter">${[['all', 'All statuses'], ['played', 'Active or completed'], ['ready', 'Ready'], ['active', 'Active'], ['completed', 'Completed']].map(([value, label]) => `<option value="${value}"${selected(value === filter)}>${label}</option>`).join('')}</select></label></div>
    ${matches.length ? matchRows(tournament, matches) : empty('No matches found', 'Try a different search or status filter.')}
  </div>`;
}

function teams(state) {
  const { tournament } = state;
  if (!tournament) return `<div class="page">${listTitle('Teams')}${empty('No teams registered', 'Register your doubles teams during tournament setup.', link('setup', 'Set up tournament', 'primary'))}</div>`;
  const controls = tournament.locked ? '' : link('team', 'Add team', 'primary', 'plus');
  return `<div class="page">${listTitle('Teams', `${tournament.teams.length} teams · ${tournament.teams.length * 2} players`, controls)}
    ${tournament.locked ? '<p class="notice">The draw is locked because play has started. Team and player names can still be corrected.</p>' : `<div class="button-row">${action('randomize-teams', 'Randomize seeding')}${link('seeding', 'Set manual seeding')}</div>${bulkTeams()}`}
    <ol class="team-list">${tournament.teams.map((team, index) => `<li class="team-row"><span class="seed" aria-label="Seed ${index + 1}">${pad(index + 1)}</span><div><h2>${esc(team.name)}</h2><p>${team.players.map(player => esc(player.name)).join(' · ')}</p></div><span class="team-state">${teamStatus(tournament, team.id)}</span>${link(`team/${team.id}`, 'Edit', 'quiet')}</li>`).join('')}</ol></div>`;
}

function teamStatus(tournament, id) {
  if (tournamentProgress(tournament).champion === id) return 'Champion';
  const played = tournament.matches.filter(match => match.teams.includes(id));
  if (played.some(match => liveStatuses.has(match.status))) return 'On court';
  if (played.some(match => match.status === 'ready')) return 'Ready';
  if (played.some(match => doneStatuses.has(match.status) && match.winner !== id)) return 'Eliminated';
  return 'Registered';
}

function teamEditor(state) {
  const { tournament } = state;
  if (!tournament) return teams(state);
  const team = state.team ?? teamById(tournament, state.teamId ?? state.id);
  return `<div class="page compact">${back('teams', 'Teams')}${listTitle(team ? 'Edit team' : 'Add team')}
    <form class="panel form" data-form="team"${team ? ` data-id="${esc(team.id)}"` : ''}>${teamFields(team)}<div class="button-row">${submit(team ? 'Save team' : 'Add team')}${team && !tournament.locked ? action('remove-team', 'Remove team', {id: team.id, kind: 'danger'}) : ''}</div></form></div>`;
}

function seedEditor(state) {
  const { tournament } = state;
  if (!tournament || tournament.locked) return teams(state);
  return `<div class="page compact">${back('teams', 'Teams')}${listTitle('Manual seeding', 'Give each team a unique seed from 1 through the team count.')}
    <form class="panel form" data-form="seeding">${tournament.teams.map((team, index) => `<label class="seed-field"><span>${esc(team.name)}</span><input type="number" required min="1" max="${tournament.teams.length}" name="seed${index}" value="${index + 1}"></label>`).join('')}${submit('Save seeding')}</form></div>`;
}

function teamFields(team, suffix = '') {
  return `<label>Team name<input name="teamName${suffix}" maxlength="80" required value="${esc(team?.name)}"></label><label>Player 1<input name="playerA${suffix}" maxlength="80" required value="${esc(team?.players?.[0]?.name)}"></label><label>Player 2<input name="playerB${suffix}" maxlength="80" required value="${esc(team?.players?.[1]?.name)}"></label>`;
}

function bulkTeams() {
  return `<details class="panel disclosure"><summary>Bulk registration</summary><form data-form="bulk" class="form"><label>One team per line, in seed order<textarea name="entries" required rows="5" placeholder="Team A | Player 1 | Player 2"></textarea></label>${submit('Use these teams')}</form></details>`;
}

const setupSteps = ['Details', 'Teams', 'Bracket', 'Scoring', 'Review'];
function roundLabel(index, count) {
  return ['Final', 'Semifinal', 'Quarterfinal'][count - index - 1] ?? `Round ${index + 1}`;
}

function formatFields(label, value, suffix) {
  return `<fieldset class="format-field"><legend>${esc(label)}</legend><label>Games<select name="${suffix === 'third' ? 'thirdBestOf' : `bestOf${suffix}`}"><option value="1"${selected(value?.bestOf !== 3)}>Single game</option><option value="3"${selected(value?.bestOf === 3)}>Best of three</option></select></label><label>Target score<select name="${suffix === 'third' ? 'thirdTarget' : `target${suffix}`}">${[11, 15, 21].map(target => `<option value="${target}"${selected(target === (value?.target ?? 11))}>${target} points</option>`).join('')}</select></label></fieldset>`;
}

function setup(state) {
  const step = state.step ?? 1;
  const draft = state.draft ?? {};
  const entries = draft.teams ?? [];
  const count = draft.teamCount ?? (entries.length || 14);
  const rounds = Math.ceil(Math.log2(count));
  const thirdPlace = count >= 4 && draft.thirdPlace;
  const quarterfinalByes = quarterfinalByeCount(count);
  const openingByes = 2 ** rounds - count;
  const useQuarterfinalByes = draft.byeRound === 'quarterfinal';
  const byeCount = useQuarterfinalByes ? quarterfinalByes + count % 2 : openingByes;
  const showByeCount = step !== 3 || !quarterfinalByes;
  const byeOptions = quarterfinalByes ? `<fieldset class="bye-options"><legend>Bye placement</legend>
    <label class="check-row"><input type="radio" name="byeRound" value="opening"${checked(!useQuarterfinalByes)}>Round 1 (default) · ${openingByes} byes</label>
    <label class="check-row"><input type="radio" name="byeRound" value="quarterfinal" aria-describedby="quarterfinal-bye-help"${checked(useQuarterfinalByes)}>Quarterfinals · ${quarterfinalByes} ${quarterfinalByes === 1 ? 'bye' : 'byes'}</label>
    <p class="hint" id="quarterfinal-bye-help">Winners on these bye paths go straight from Round 1 to the semifinals.${count % 2 ? ' This draw still needs one Round 1 bye.' : ''}</p>
  </fieldset>` : '';
  const summary = `<dl class="metrics"><div><dt>Bracket slots</dt><dd>${2 ** rounds}</dd></div><div><dt>${showByeCount ? 'Automatic byes' : 'Teams'}</dt><dd>${showByeCount ? byeCount : count}</dd></div><div><dt>Competitive matches</dt><dd>${count - 1 + Number(Boolean(thirdPlace))}</dd></div></dl>`;
  const details = `<label>Tournament name<input name="name" maxlength="100" value="${esc(draft.name)}" required></label><label>Tournament date<input name="date" type="date" value="${esc(draft.date ?? '2026-12-21')}" required></label><label>Number of teams<input name="teamCount" type="number" min="2" max="64" value="${count}" required></label><label>Number of courts <span class="hint">Optional</span><input name="courtCount" type="number" min="0" max="32" value="${draft.courtCount ?? draft.courts?.length ?? ''}"></label>`;
  const registration = `<p class="subtext">Team and player names can be corrected after the bracket is created.</p><div class="registration-grid">${entries.map((team, index) => `<fieldset><legend>Seed ${index + 1}</legend>${teamFields(team, index)}</fieldset>`).join('')}</div>`;
  const config = `${summary}<label>Seeding<select name="seeding"><option value="manual"${selected(!draft.randomize)}>Manual · use registration order</option><option value="random"${selected(draft.randomize)}>Random draw</option></select></label>${byeOptions}<label class="check-row"><input type="checkbox" name="thirdPlace" value="true"${checked(thirdPlace)}${disabled(count < 4)}>Include third-place match</label>${count < 4 ? '<p class="subtext">A third-place match requires at least four teams.</p>' : ''}`;
  const scoring = `<p class="subtext">Traditional doubles side-out scoring. All games are win by two.</p>${Array.from({length: rounds}, (_, index) => formatFields(roundLabel(index, rounds), draft.formats?.[index] ?? {bestOf: index >= rounds - 2 ? 3 : 1}, index)).join('')}${thirdPlace ? formatFields('Third place', draft.thirdPlaceFormat, 'third') : ''}`;
  const review = `<div><h2>${esc(draft.name)}</h2><p>${esc(dateText(draft.date))} · ${count} doubles teams · ${draft.courtCount ?? draft.courts?.length ?? 0} courts</p></div>${summary}<p>${draft.randomize ? 'Random draw' : 'Manual seeding'}${thirdPlace ? ' · Third-place match' : ''}</p>${useQuarterfinalByes ? `<p>Quarterfinal byes · ${quarterfinalByes}${count % 2 ? ' · Round 1 byes · 1' : ''}</p>` : ''}<ul class="simple-list">${draft.formats?.map((item, index) => `<li>${roundLabel(index, rounds)} · ${esc(format(item))}</li>`).join('') ?? ''}${thirdPlace ? `<li>Third place · ${esc(format(draft.thirdPlaceFormat ?? {bestOf: 1, target: 11}))}</li>` : ''}</ul><p class="subtext">Rules basis · 2026 USA Pickleball, pending organizer approval.</p>`;
  return `<div class="page${step === 2 ? '' : ' compact'}">${back('home', 'Home')}${listTitle('Set up tournament')}
    <ol class="steps" aria-label="Tournament setup progress">${setupSteps.map((label, index) => `<li${index + 1 === step ? ' aria-current="step"' : ''}><span>${index + 1}</span>${label}</li>`).join('')}</ol>
    ${step === 2 ? bulkTeams() : ''}<form class="form" data-form="setup" data-step="${step}"><h2>${setupSteps[step - 1]}</h2>${[details, registration, config, scoring, review][step - 1]}<div class="button-row">${step > 1 ? action('setup-prev', 'Previous', {symbol: 'back'}) : ''}${submit(step === setupSteps.length ? 'Create tournament' : 'Continue')}</div></form></div>`;
}

function selectPlayer(team, index, chosen, preview = false) {
  return `<label>${esc(team.name)} · player starting on the right<select name="right${index}" required${preview ? ' data-input="preview"' : ''}><option value="">Choose a player</option>${team.players.map(player => `<option value="${esc(player.id)}"${selected(player.id === chosen)}>${esc(player.name)}</option>`).join('')}</select></label>`;
}

function courtPicker(tournament, match, chosen, preview = false) {
  const occupied = new Set(activeMatches(tournament).filter(item => item.id !== match.id).map(item => item.court));
  if (chosen && !tournament.courts.includes(chosen)) occupied.add(chosen);
  return `<label>Court<select name="court"${preview ? ' data-input="preview"' : ''}><option value="">Unassigned</option>${tournament.courts.map(court => `<option value="${esc(court)}"${selected(court === chosen)}${disabled(occupied.has(court))}>${esc(court)}${occupied.has(court) ? ' · occupied' : ''}</option>`).join('')}</select></label>`;
}

function prepare(state, tournament, match) {
  const teams = matchTeams(tournament, match);
  const preview = state.preview ?? {};
  const servingTeam = preview.servingTeam;
  const previewData = createGame({
    format: match.format,
    players: teams.map(team => team.players.map(player => player.id)),
    ends: preview.ends ?? [0, 1],
    rightPlayers: teams.map((team, index) => preview.rightPlayers?.[index] || team.players[0].id),
    servingTeam: servingTeam ?? 0,
  });
  return `<div class="page">${back(tournament.practice ? 'practice' : 'matches', tournament.practice ? 'Practice' : 'Matches')}${listTitle(matchTitle(tournament, match), `${match.label} · ${format(match.format)}`)}
    <div class="prepare-grid"><section class="panel"><h2>Court preview</h2><div id="court-preview">${renderCourt(teams, previewData, servingTeam != null && preview.rightPlayers?.every(Boolean))}</div><ul class="identity-list">${teams.map(team => `<li><strong>${esc(team.name)}</strong><span>${team.players.map(player => esc(player.name)).join(' · ')}</span></li>`).join('')}</ul></section>
    <form class="panel form" data-form="prepare" data-id="${esc(match.id)}"><h2>Starting positions</h2><p class="subtext">Use a fair draw, such as a coin toss. The winner chooses to serve, receive, choose an end, or defer. Confirm which player starts on the right for each team.</p>
      ${courtPicker(tournament, match, preview.court, true)}<label>First serving team<select name="servingTeam" required data-input="preview"><option value="">Choose a team</option>${teams.map((team, index) => `<option value="${index}"${selected(index === servingTeam)}>${esc(team.name)}</option>`).join('')}</select></label>
      ${teams.map((team, index) => selectPlayer(team, index, preview.rightPlayers?.[index], true)).join('')}
      <label>${esc(teams[0].name)} starts at<select name="end0" data-input="preview" required><option value="">Choose an end</option><option value="0"${selected(preview.ends?.[0] === 0)}>End A · left of diagram</option><option value="1"${selected(preview.ends?.[0] === 1)}>End B · right of diagram</option></select></label>
      ${servingTeam != null && preview.rightPlayers?.[servingTeam] ? `<p class="notice">Initial server · ${esc(teams[servingTeam].players.find(player => player.id === preview.rightPlayers[servingTeam])?.name)}</p>` : ''}
      <div class="button-row">${submit('Start match')}${tournament.practice ? '' : link(`manual/${match.id}`, 'Enter result manually', 'quiet')}</div></form></div></div>`;
}

function displayScore(match) {
  return match.games.map(game => Array.isArray(game) ? game : game.score);
}

function resultPanel(tournament, match) {
  const teams = matchTeams(tournament, match);
  const winner = teamById(tournament, match.winner) ?? matchTeams(tournament, match)[match.matchWinner];
  const recorded = displayScore(match);
  const reason = match.audit?.findLast(record => record.type === 'forfeit')?.reason;
  return `<section class="panel result-panel"><div class="section-title"><h2>${winner ? `${esc(winner.name)} wins` : 'Match result'}</h2>${match.status !== 'result-pending' ? status(match) : ''}</div>
    ${recorded.length ? `<table class="result-table"><caption class="sr-only">Game scores</caption><thead><tr><th scope="col">Game</th>${teams.map(team => `<th scope="col">${esc(team?.name)}</th>`).join('')}</tr></thead><tbody>${recorded.map((score, index) => `<tr><th scope="row">${index + 1}</th><td>${score[0]}</td><td>${score[1]}</td></tr>`).join('')}</tbody></table>` : ''}
    ${reason ? `<p>Forfeit reason · ${esc(reason)}</p>` : ''}${match.court ? `<p>Court · ${esc(match.court)}</p>` : ''}${match.completedAt ? `<p>Confirmed ${esc(new Date(match.completedAt).toLocaleString())}</p>` : ''}
    ${match.status === 'result-pending' ? `<div class="button-row">${action('confirm-match', 'Confirm match result', {id: match.id, kind: 'primary', symbol: 'check'})}${action('correct-result', 'Reopen result', {id: match.id})}</div>` : tournament.practice ? '' : `<div class="button-row">${action('correct-result', 'Correct result', {id: match.id})}${link('bracket', 'View bracket', 'quiet', 'bracket')}</div>`}</section>`;
}

function matchPage(state) {
  const { match } = state;
  const tournament = state.matchTournament ?? state.tournament;
  if (!match || !tournament) return `<div class="page">${empty('Match unavailable', 'Open a match from the schedule.', link('matches', 'View matches', 'primary'))}</div>`;
  if (match.status === 'ready') return prepare(state, tournament, match);
  if (liveStatuses.has(match.status)) return live(state);
  return `<div class="page compact">${back(tournament.practice ? 'practice' : 'matches', tournament.practice ? 'Practice' : 'Matches')}${listTitle(matchTitle(tournament, match), `${match.label} · ${format(match.format)}`)}
    ${doneStatuses.has(match.status) ? resultPanel(tournament, match) : empty(statusLabels[match.status], match.status === 'bye' ? 'This team advances automatically.' : 'Both teams must be determined before this match can start.')}</div>`;
}

const abbrev = value => [...String(value ?? '')].length > 13 ? `${[...value].slice(0, 12).join('')}…` : value;

export function renderCourt(teams, game, showService = true) {
  const service = getService(game);
  const markers = [];
  for (const [teamIndex, pair] of service.positions.entries()) {
    const end = game.ends[teamIndex];
    for (const [sideIndex, playerId] of pair.entries()) {
      const player = teams[teamIndex]?.players.find(item => item.id === playerId);
      markers.push({
        x: end === 0 ? 84 : 356,
        y: (end === 0) === (sideIndex === 0) ? 146 : 53,
        player,
        role: showService && playerId === service.server ? 'server' : showService && playerId === service.receiver ? 'receiver' : '',
      });
    }
  }
  const server = markers.find(marker => marker.role === 'server');
  const receiver = markers.find(marker => marker.role === 'receiver');
  const caption = server && receiver ? `${server.player?.name} serves diagonally to ${receiver.player?.name} from the ${service.side} service court.` : 'Four starting service positions. The diagram shows court ends A and B.';
  return `<figure class="court-figure"><svg class="court-svg" viewBox="0 0 440 200" role="img" aria-label="${esc(caption)}">
    <defs><marker id="serve-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#ffd04e"/></marker></defs>
    <path class="court-surface" d="M1 1h438v198H1z"/><path class="court-kitchen" d="M151 1h138v198H151z"/><path class="court-lines" d="M2 2h436v196H2zM151 2v196m138-196v196M2 100h149m138 0h149"/><path class="court-net" d="M220 1v198"/>
    ${server && receiver ? `<path class="serve-arrow" d="M${server.x + (receiver.x - server.x) * .09} ${server.y + (receiver.y - server.y) * .09} L${server.x + (receiver.x - server.x) * .87} ${server.y + (receiver.y - server.y) * .87}" marker-end="url(#serve-arrow)"/>` : ''}
    ${markers.map(({ x, y, player, role }) => `<g class="court-marker${role ? ` marker-${role}` : ''}"><circle cx="${x}" cy="${y}" r="12"/><text class="marker-letter" x="${x}" y="${y + 4}">${role ? role[0].toUpperCase() : '·'}</text><text class="marker-name" x="${x}" y="${y + 32}">${esc(abbrev(player?.name))}</text></g>`).join('')}
  </svg><figcaption><span><strong>End A</strong> · ${esc(teams[game.ends.indexOf(0)]?.name)}</span><span><strong>End B</strong> · ${esc(teams[game.ends.indexOf(1)]?.name)}</span></figcaption></figure>`;
}

const callout = (label, text) => `<div class="next-action"><strong>${esc(label)}</strong><p>${esc(text)}</p></div>`;

function rallyExplanation(game, teams) {
  const { type, team } = game.lastAction ?? {};
  const name = teams[team]?.name;
  const explanations = {
    point: `${name} scores. The same server switches service courts.`,
    'server-transfer': 'First server loses the rally. The second server takes over.',
    'side-out': `Side out. ${name} begins from the right service court.`,
    'end-change-required': 'Change ends before continuing. The server stays the same.',
    'change-ends': 'Ends changed. Continue with the same server and score.',
    timeout: 'Standard timeout. Give a 15-second warning before resuming.',
    'end-timeout': 'Timeout ended. Continue with the same server and score.',
    'game-won': `${name} wins the game. Confirm the result or undo the last rally.`,
  };
  if (game.score[0] === game.score[1] && game.score[0] >= game.target - 1 && game.winner == null) {
    return `${game.score[0]}–${game.score[1]}. Continue until one team leads by two.`;
  }
  return explanations[type] ?? 'Call the score before serving. Choose the team that wins the rally.';
}

function timer(deadline, prefix) {
  if (!Number.isFinite(deadline)) return '';
  return `<div class="timer-line">${icon('timer')}<span>${esc(prefix)}</span><time data-timer="${deadline}">${clockText(deadline)}</time></div>`;
}

function clockText(deadline) {
  const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  return `${Math.floor(remaining / 60)}:${pad(remaining % 60)}`;
}

function scoreboard(tournament, match, teams) {
  const { game } = match;
  const tally = [0, 1].map(index => match.games.filter(result => result.winner === index).length);
  return `<section class="scoreboard" aria-label="Scoreboard"><div class="scoreboard-head"><span>Game ${game.number} of ${match.format.bestOf}</span><span>${match.format.target} points · Win by 2</span></div>
    <div class="score-panels">${teams.map((team, index) => `<div class="score-panel${index === game.servingTeam ? ' serving' : ''}"><div class="score-team"><strong>${esc(team.name)}</strong>${index === game.servingTeam ? '<span class="serve-chip">Serving</span>' : ''}</div><div class="score-line"><span class="score-number" aria-label="${esc(team.name)} score ${game.score[index]}">${game.score[index]}</span>${match.format.bestOf === 3 ? `<span class="score-tally">${tally[index]} ${tally[index] === 1 ? 'game' : 'games'}</span>` : ''}</div></div>`).join('')}</div>
    <div class="scoreboard-foot"><span>${esc(match.court ?? 'Unassigned court')}</span><span>${tournament.practice ? 'Practice session' : statusLabels[match.status]}</span></div></section>`;
}

function currentPlayer(teams, id) {
  return teams.flatMap(team => team.players).find(player => player.id === id)?.name ?? 'Player';
}

function callScore(state, teams, match, service) {
  const speaking = state.preferences?.voice && typeof globalThis.speechSynthesis !== 'undefined';
  return `<section class="call-panel" aria-label="Service call"><div class="call-main"><div><p class="eyebrow">Announce the score</p><p class="score-call" aria-label="Score call ${esc(service.call)}">${esc(service.call)}</p></div>${speaking ? action('announce', '', {id: match.id, kind: 'quiet icon-button', symbol: 'speaker', label: 'Speak the score'}) : ''}</div>
    <div class="service-info"><div><span class="service-label server-label">Server ${service.serverNumber}</span><strong>${esc(currentPlayer(teams, service.server))}</strong></div><div><span class="service-label receiver-label">Receiver</span><strong>${esc(currentPlayer(teams, service.receiver))}</strong></div><p class="service-side">${service.side === 'right' ? 'Right' : 'Left'} service court</p></div></section>`;
}

function gameControls(match, teams) {
  if (match.status === 'paused') return `<div class="notice court-break"><strong>Match paused</strong><p>The score and serving positions are saved.</p>${action('resume', 'Resume match', {id: match.id, kind: 'primary'})}</div>`;
  if (match.status === 'game-complete') return `<div class="notice court-break"><strong>${esc(teams[match.game.winner]?.name)} wins game ${match.game.number}</strong><p>Final score · ${match.game.score.join('–')}</p>${action('confirm-game', 'Confirm game result', {id: match.id, kind: 'primary', symbol: 'check'})}</div>`;
  if (match.game.break === 'change-ends') return `<div class="notice court-break"><strong>Change ends now</strong>${timer(match.game.deadline, 'End change')}<p>Keep the same server, score, and service side.</p>${action('change-ends', 'Confirm ends changed', {id: match.id, kind: 'primary', symbol: 'check'})}</div>`;
  if (match.game.break === 'timeout') return `<div class="notice court-break"><strong>Standard timeout</strong>${timer(match.game.deadline, 'Remaining')}<p>Give a 15-second warning before resuming play.</p>${action('end-timeout', 'End timeout', {id: match.id, kind: 'primary'})}</div>`;
  return `<div class="rally-buttons" aria-label="Who won the rally?">${teams.map((team, index) => action('rally', `${team.name} wins rally`, {id: match.id, value: index, kind: index === match.game.servingTeam ? 'primary rally' : 'secondary rally'})).join('')}</div>`;
}

function liveTools(match, teams) {
  const game = match.game;
  const allowances = match.format.target === 21 ? 3 : 2;
  const canTimeout = match.status === 'in-progress' && !game.break;
  return `<div class="live-tools">
    ${action('undo', 'Undo', {id: match.id, off: !game.events?.length || match.status === 'paused', symbol: 'undo', kind: 'quiet tool-button'})}
    ${action('redo', 'Redo', {id: match.id, off: !game.redo?.length || match.status === 'paused', symbol: 'redo', kind: 'quiet tool-button'})}
    <details class="tool-menu"><summary class="button quiet tool-button">${icon('timer')}Timeout</summary><div class="tool-options"><p>Standard timeouts remaining</p>${teams.map((team, index) => action('timeout', `${team.name} · ${allowances - game.timeoutUsed[index]} left`, {id: match.id, value: index, off: !canTimeout || game.timeoutUsed[index] >= allowances})).join('')}</div></details>
    <details class="tool-menu"><summary class="button quiet tool-button">${icon('more')}More</summary><div class="tool-options">${action('pause', 'Pause match', {id: match.id, off: match.status !== 'in-progress'})}${link(`correct/${match.id}`, 'Correct rally history')}${action('quick-rules', 'Quick rules', {symbol: 'rules'})}${teams.map((team, index) => action('forfeit', `Record forfeit by ${team.name}`, {id: match.id, value: 1 - index, kind: 'danger'})).join('')}</div></details>
  </div>`;
}

function recentActions(match, teams) {
  const rallies = match.game.events?.filter(event => event.type === 'rally') ?? [];
  if (rallies.length === 0) return '';
  return `<details class="disclosure recent-actions"><summary>Recent rallies</summary><ol start="${Math.max(1, rallies.length - 5)}">${rallies.slice(-6).map(event => `<li>${esc(teams[event.winner]?.name)} won the rally</li>`).join('')}</ol></details>`;
}

function nextGame(match, previous, teams) {
  const nextServer = 1 - previous.initialServingTeam;
  return `<section class="panel form"><h2>Change ends for game ${previous.number + 1}</h2>${timer(match.deadline, 'Between games')}<p>Initial service switches to ${esc(teams[nextServer]?.name)}. Confirm which player starts on the right for each team.</p>
    <form data-form="next-game" data-id="${esc(match.id)}" class="form">${teams.map((team, index) => selectPlayer(team, index, previous.rightPlayers[index])).join('')}${submit(`Start game ${previous.number + 1}`)}</form></section>`;
}

function live(state) {
  const { match } = state;
  const tournament = state.matchTournament ?? state.tournament;
  if (!match || !tournament || !liveStatuses.has(match.status)) return matchPage(state);
  const teams = matchTeams(tournament, match);
  const returnTo = tournament.practice ? 'practice' : 'matches';
  const label = tournament.practice ? 'Practice' : 'Matches';
  const mock = tournament.scenario === 'mock';
  const title = tournament.practice && !mock ? 'Practice scoring' : matchTitle(tournament, match);
  const context = tournament.practice && !mock ? scenarios.find(item => item[0] === tournament.scenario)?.[1] : `${mock ? 'Practice · ' : ''}${match.label}`;
  const heading = `<div class="live-title">${back(returnTo, label)}<div><h1>${esc(title)}</h1><p>${esc(context)}</p></div></div>`;
  if (match.status === 'result-pending') return `<div class="page compact live-page">${heading}${resultPanel(tournament, match)}</div>`;
  if (match.status === 'between-games') {
    const previous = match.games.at(-1).game;
    return `<div class="page compact live-page">${heading}<div class="between-games">${scoreboard(tournament, {...match, game: previous}, teams)}${nextGame(match, previous, teams)}</div></div>`;
  }
  const service = getService(match.game);
  const saved = state.saved === 'saving' ? 'Saving…' : state.saved === 'error' ? 'Save failed. Retry or export a backup.' : 'Saved locally';
  return `<div class="page live-page">${heading}<div class="live-grid"><div class="live-score">${scoreboard(tournament, match, teams)}${callScore(state, teams, match, service)}</div>
    <section class="court-panel" aria-label="Service positions"><div class="section-title"><h2>Service positions</h2><div class="court-key"><span class="server-label">S Server</span><span class="receiver-label">R Receiver</span></div></div>${renderCourt(teams, match.game)}</section>
    <section class="rally-panel" aria-label="Scoring controls">${gameControls(match, teams)}${liveTools(match, teams)}</section>
    <aside class="live-notes">${callout('Next action', rallyExplanation({...match.game, target: match.format.target}, teams))}${recentActions(match, teams)}<p class="saved-line${state.saved === 'error' ? ' save-error' : ''}" role="status">${icon('check')}${saved}</p></aside></div></div>`;
}

function manual(state) {
  const { match } = state;
  const tournament = state.matchTournament ?? state.tournament;
  if (!tournament || match?.status !== 'ready') return matchPage(state);
  const teams = matchTeams(tournament, match);
  return `<div class="page compact">${back(`match/${match.id}`, matchTitle(tournament, match))}${listTitle('Enter result manually', format(match.format))}
    <form class="panel form" data-form="manual" data-id="${esc(match.id)}"><p>Use the game scores from the other court. You’ll confirm the match before either team advances.</p>${courtPicker(tournament, match)}
    ${Array.from({length: match.format.bestOf}, (_, index) => `<fieldset class="format-field"><legend>Game ${index + 1}${index === 2 ? ' · if played' : ''}</legend>${teams.map((team, teamIndex) => `<label>${esc(team.name)}<input name="${teamIndex === 0 ? 'a' : 'b'}${index}" type="number" min="0" inputmode="numeric"${index < (match.format.bestOf === 3 ? 2 : 1) ? ' required' : ''}></label>`).join('')}</fieldset>`).join('')}${submit('Review result')}</form></div>`;
}

function correct(state) {
  const { match } = state;
  const tournament = state.matchTournament ?? state.tournament;
  if (!tournament || !match?.game) return matchPage(state);
  const teams = matchTeams(tournament, match);
  const rallies = match.game.events?.filter(event => event.type === 'rally') ?? [];
  const winner = event => teams[event.winner]?.name ?? 'Team';
  return `<div class="page compact">${back(`live/${match.id}`, matchTitle(tournament, match))}${listTitle('Correct rally history', `Game ${match.game.number}`)}
    ${rallies.length ? `<form class="panel form" data-form="correct" data-id="${esc(match.id)}"><p>Rebuild the score and serving positions from an earlier rally. Later rallies will be replaced by the sequence you enter here.</p><label>Replace from rally<select name="index" required><option value="">Choose a rally</option>${rallies.map((event, index) => `<option value="${index}">${index + 1} · ${esc(winner(event))}</option>`).join('')}</select></label><label>Replacement rally winners <span class="hint">Optional</span><textarea name="winners" rows="3" aria-describedby="winner-format" placeholder="1, 2, 1"></textarea></label><p id="winner-format" class="subtext">Use 1 for ${esc(teams[0].name)} and 2 for ${esc(teams[1].name)}, separated by commas. Leave blank to remove the selected rally and all later rallies.</p>${submit('Review correction')}</form>` : empty('No rallies to correct', 'Record a rally before correcting its history.')}</div>`;
}

const scenarios = [
  ['free', 'Free scoring', 'Start at 0–0–2 and score at your own pace.'],
  ['rotation', 'Opening service', 'Win on serve, then see what happens when the opening server loses a rally.'],
  ['side-out', 'Side-out', 'Start with server 2 facing a service change. Let the receiving team win the next rally.'],
  ['parity', 'Odd and even scores', 'Start at one point and watch the same server switch courts after scoring.'],
  ['deuce', 'Win by two', 'Start at 10–10. A one-point lead keeps the game going.'],
  ['best-of-three', 'Best of three', 'Rehearse game confirmation, changing ends, and starting the next game.'],
];

function practice(state) {
  const { practice: record } = state;
  const resume = activeMatches(record)[0] ?? record?.matches.find(match => match.status === 'ready');
  const mock = record?.scenario === 'mock';
  return `<div class="page">${listTitle('Practice court', 'Use the live scoring tools in a separate practice session.')}
    ${record ? `<section class="panel practice-resume"><div><h2>${esc(mock ? 'Mock tournament' : scenarios.find(item => item[0] === record.scenario)?.[1] ?? 'Practice session')}</h2><p>${mock ? `${tournamentProgress(record).completed} of ${tournamentProgress(record).total} matches completed` : resume ? 'Session in progress' : 'Session complete'}</p></div>${resume ? link(matchRoute(resume), 'Resume practice', 'primary', 'arrow') : ''}${mock ? link('bracket/practice', 'Practice bracket') : ''}${action('practice-reset', 'Reset practice', {kind: 'quiet'})}</section>` : ''}
    <section class="dashboard-section"><div class="section-title"><h2>Scoring scenarios</h2></div><div class="practice-grid">${scenarios.map(([value, label, description]) => `<article class="practice-row"><div><h3>${esc(label)}</h3><p>${esc(description)}</p></div>${action('practice-start', 'Start', {value, label: `Start ${label.toLowerCase()}`, symbol: 'arrow'})}</article>`).join('')}</div></section>
    <section class="panel practice-resume"><div><h2>Mock tournament</h2><p>Run through a separate fourteen-team bracket before tournament day.</p></div>${action('mock-start', 'Start mock tournament', {value: 'mock', symbol: 'bracket'})}</section></div>`;
}

function ruleSources(item) {
  const links = item.sources.map(({ page, label }) =>
    `<li><a href="${rulebook}#page=${page}" target="_blank" rel="noopener noreferrer">${esc(label)}</a></li>`);
  return `<ul class="rule-ref rule-sources" role="list">${links.join('')}</ul>`;
}

function rulesPage(state) {
  const query = (state.query ?? '').trim().toLowerCase();
  const references = (state.rules ?? []).filter(item =>
    [item.title, item.category, item.text, item.reference, ...item.sources.map(source => source.label)]
      .join(' ').toLowerCase().includes(query));
  return `<div class="page compact">${listTitle('Rulebook', 'Courtside reference for traditional doubles side-out scoring.')}
    <div class="rules-notice"><strong>2026 USA Pickleball</strong><p>Provisional basis for this tournament. Confirm adoption and local procedures with the organizer.</p><a href="${rulebook}" target="_blank" rel="noopener noreferrer">Official 2026 rulebook (requires internet)</a></div>
    <label class="rule-search">Search rules<input type="search" data-input="query" placeholder="Search by topic or rule" value="${esc(state.query)}"></label>
    ${references.length ? `<div class="rule-list">${references.map(item => `<details class="rule-item"${query ? ' open' : ''}><summary><span><small>${esc(item.category)}</small><strong>${esc(item.title)}</strong></span></summary><div><p>${esc(item.text)}</p>${ruleSources(item)}</div></details>`).join('')}</div>` : empty('No matching rules', 'Try a related term, such as side-out, kitchen, or timeout.')}</div>`;
}

function settings(state) {
  const { preferences = {}, tournament, canInstall, livePreview, offlineReady, online = true } = state;
  const supportsVoice = typeof globalThis.speechSynthesis !== 'undefined';
  const supportsVibration = 'vibrate' in (globalThis.navigator ?? {});
  const supportsWake = 'wakeLock' in (globalThis.navigator ?? {});
  return `<div class="page compact">${listTitle('Settings')}
    ${state.updateReady ? `<div class="notice" role="status">An app update is available. ${action('apply-update', 'Apply update', {off: activeMatches(tournament).length > 0 || activeMatches(state.practice).length > 0})}</div>` : ''}
    <section class="panel settings-panel"><h2>Appearance</h2><fieldset><legend class="sr-only">Color theme</legend><div class="theme-options">${[['dark', 'Dark'], ['light', 'Light'], ['outdoor', 'Outdoor'], ['system', 'System']].map(([value, label]) => `<label class="theme-choice"><input type="radio" name="theme" value="${value}" data-pref="theme"${checked((preferences.theme ?? 'dark') === value)}>${label}</label>`).join('')}</div></fieldset></section>
    <section class="panel settings-panel"><h2>Live scoring</h2>${[[supportsVoice, 'voice', 'Voice score announcements'], [supportsVibration, 'vibration', 'Vibration when recording a rally'], [supportsWake, 'awake', 'Keep the screen awake']].map(([available, key, label]) => `<label class="check-row preference-row"><input type="checkbox" data-pref="${key}"${checked(preferences[key])}${disabled(!available)}><span>${label}${available ? '' : '<small>Unavailable in this browser</small>'}</span></label>`).join('')}</section>
    ${tournament ? `<section class="panel settings-panel"><h2>Tournament courts</h2><form class="form" data-form="courts"><label>One court name per line<textarea name="courtNames" rows="4" placeholder="Court 1">${esc(tournament.courts.join('\n'))}</textarea></label><p class="subtext">Leave blank to score without assigning courts. Keep names of courts with active matches.</p>${submit('Save courts')}</form></section>` : ''}
    <section class="panel settings-panel"><h2>App and records</h2><p>PickleAssist 1.0.0 · 2026 USA Pickleball provisional rules</p><p class="offline-status${offlineReady ? ' offline-ready' : ''}">${livePreview ? 'Live preview' : offlineReady ? 'Offline ready' : online ? 'Offline setup pending' : 'Offline'}</p><div class="button-row">${action('install', canInstall ? 'Install app' : 'Installation instructions')}${link('backup', 'Backup and restore', 'secondary', 'backup')}</div></section>
    ${tournament || state.practice ? `<section class="panel settings-panel"><h2>Reset</h2><p>Export a backup before erasing the records on this device.</p>${action('settings-reset', 'Erase local records', {kind: 'danger'})}</section>` : ''}</div>`;
}

function backupPage(state) {
  const { tournament } = state;
  return `<div class="page compact">${listTitle('Backup and restore', 'Keep a copy of the tournament outside browser storage.')}
    <section class="panel settings-panel"><h2>Export tournament</h2><p>${tournament ? `${esc(tournament.name)} · ${tournament.teams.length} teams` : 'Create a tournament before exporting its records.'}</p><div class="button-row">${action('backup-json', 'Download JSON backup', {kind: 'primary', symbol: 'backup', off: !tournament})}${action('export-csv', 'Export results CSV', {off: !tournament})}</div><p class="subtext">Backups include active matches, game and rally history, and app preferences. Browser data can be cleared by your device or browser.</p></section>
    <section class="panel settings-panel"><h2>Restore a backup</h2><p>PickleAssist checks the selected file before asking you to replace the current record.</p><form class="form" data-form="restore"><label>PickleAssist JSON file<input name="file" type="file" accept=".json,application/json" required></label>${submit('Review backup')}</form></section></div>`;
}

export function renderPage(state) {
  const views = {home: dashboard, bracket, matches: matchList, history: matchList, teams, team: teamEditor,
    seeding: seedEditor, setup, match: matchPage, live, practice, rules: rulesPage, settings, backup: backupPage,
    manual, correct};
  return (views[state.route] ?? dashboard)(state);
}
