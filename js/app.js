import * as core from './core.js';
import { renderHeader, renderNav, renderPage, renderModal } from './views.js';
import { backup, defaults, openDatabase, readState, resultsCsv, saveState, validateBackup, WriteConflict } from './storage.js';
import { rules } from './rules.js';

const header = document.querySelector('#app-header');
const main = document.querySelector('#main');
const nav = document.querySelector('#app-nav');
const announcer = document.querySelector('#announcer');
const dialog = document.querySelector('#app-dialog');
const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('pickleassist-records') : null;
const darkSystem = matchMedia('(prefers-color-scheme: dark)');
const livePreview = Boolean(document.querySelector('script[data-live-preview]'));
const matchRoutes = new Set(['match', 'live', 'manual', 'correct']);
const occupied = new Set(['in-progress', 'paused', 'game-complete', 'between-games', 'result-pending']);
const routes = new Set(['home', 'bracket', 'matches', 'rules', 'teams', 'team', 'seeding', 'practice', 'settings',
  'backup', 'setup', 'history', ...matchRoutes]);

let store = { tournament: null, practice: null, preferences: { ...defaults }, revision: 0 };
let db, registration, installPrompt, modal, confirmAction, wakeLock;
let headerMarkup;
let applyingUpdate = false;
let saving = false;
let saved = 'saved';
let error = '';
let notice = '';
let retrySave;
let offlineReady = false;
let draft;
let preview;
let step = 1;
let query = '';
let filter = 'all';
let bracketMode = 'rounds';
const bracketZoom = { percent: 100, min: 60, max: 150 };

function currentRoute() {
  const [slug, rawId] = location.hash.slice(1).split('/');
  let id;
  try { id = decodeURIComponent(rawId ?? ''); } catch { id = ''; }
  return { route: routes.has(slug) ? slug : 'home', id };
}

function context(id) {
  for (const tournament of [store.tournament, store.practice]) {
    const match = tournament?.matches.find(record => record.id === id);
    if (match) return { match, matchTournament: tournament };
  }
  return { match: null, matchTournament: null };
}

function go(route, id) {
  const hash = '#' + route + (id ? '/' + encodeURIComponent(id) : '');
  if (location.hash === hash) render();
  else location.hash = hash;
}

function showStatus(message) {
  announcer.textContent = message;
}

function paintStatus() {
  const status = document.querySelector('#local-alert');
  status.replaceChildren();
  status.hidden = !error && !notice;
  if (status.hidden) return;
  const text = document.createElement('span');
  text.textContent = error || notice;
  status.append(text);
  if (error && retrySave) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.dataset.action = 'retry-save';
    retry.textContent = 'Retry save';
    status.append(retry);
  }
  if (error && store.tournament) {
    const link = document.createElement('a');
    link.href = '#backup';
    link.textContent = 'Backup';
    status.append(link);
  }
}

function render({ heading = false, chromeOnly = false } = {}) {
  const { route, id } = currentRoute();
  const match = matchRoutes.has(route) ? context(id) : {};
  const state = { ...store, ...match, route, id, teamId: id, team: store.tournament?.teams.find(team => team.id === id),
    livePreview, offlineReady, online: navigator.onLine, canInstall: Boolean(installPrompt), updateReady: Boolean(registration?.waiting),
    step, draft, preview, query, filter, bracketMode, bracketZoom, rules, saved };
  const theme = store.preferences.theme;
  document.documentElement.dataset.theme = theme === 'system' ? (darkSystem.matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.route = route;
  document.body.dataset.route = route;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.content = { dark: '#101411', light: '#f5f7f3', outdoor: '#ffffff' }[document.documentElement.dataset.theme];
  const focused = document.activeElement;
  const selector = focused instanceof HTMLElement && focused.matches('[data-action], [data-input], [data-pref]')
    ? ['action', 'input', 'pref', 'id', 'value'].filter(key => focused.dataset[key] !== undefined)
      .map(key => '[data-' + key + '="' + CSS.escape(focused.dataset[key]) + '"]').join('') +
      (focused.getAttribute('name') ? '[name="' + CSS.escape(focused.getAttribute('name')) + '"]' : '') : '';
  const selection = focused instanceof HTMLInputElement && typeof focused.selectionStart === 'number'
    ? [focused.selectionStart, focused.selectionEnd] : null;
  const openDetails = !heading && [...main.querySelectorAll('details')].map(item => item.open);
  const nextHeader = renderHeader(state);
  if (nextHeader !== headerMarkup) {
    header.innerHTML = nextHeader;
    headerMarkup = nextHeader;
  }
  if (chromeOnly && route !== 'settings') return;
  main.innerHTML = renderPage(state);
  const bracketRegion = main.querySelector('.bracket-scroll');
  if (bracketRegion) enableBracketPinch(bracketRegion);
  nav.innerHTML = renderNav(route);
  nav.hidden = route === 'live';
  paintStatus();
  if (openDetails) main.querySelectorAll('details').forEach((item, index) => {
    if (openDetails[index]) item.open = true;
  });
  if (heading) {
    window.scrollTo(0, 0);
    const title = main.querySelector('h1') ?? main;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  } else if (selector && !dialog.open) {
    const replacement = document.querySelector(selector);
    replacement?.focus({ preventScroll: true });
    if (selection && replacement instanceof HTMLInputElement) replacement.setSelectionRange(...selection);
  }
  tick();
  syncWakeLock();
}

function setBracketZoom(tree, requestedPercent) {
  const { percent, min, max } = bracketZoom;
  const next = Math.round(Math.max(min, Math.min(max, requestedPercent)));
  if (next === percent) return;
  tree.style.setProperty('--bracket-zoom', next + '%');
  bracketZoom.percent = next;
  main.querySelector('[data-bracket-zoom]').value = next + '%';
  main.querySelector('[data-action="bracket-zoom"][data-value="-10"]').setAttribute('aria-disabled', next === min);
  main.querySelector('[data-action="bracket-zoom"][data-value="10"]').setAttribute('aria-disabled', next === max);
}

function pinchGeometry(touches) {
  const first = touches[0];
  const second = touches[1];
  return {
    distance: Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY),
    x: (first.clientX + second.clientX) / 2,
    y: (first.clientY + second.clientY) / 2,
  };
}

function enableBracketPinch(region) {
  const tree = region.querySelector('.bracket-tree');
  let pinch;
  region.addEventListener('touchstart', event => {
    if (event.touches.length !== 2 || !event.cancelable) return;
    if (!Array.from(event.touches).every(touch => region.contains(touch.target))) return;
    const { distance, x, y } = pinchGeometry(event.touches);
    if (distance === 0) return;
    const { left, top } = tree.getBoundingClientRect();
    const { percent } = bracketZoom;
    pinch = { distance, percent, x: (x - left) / percent, y: (y - top) / percent };
    event.preventDefault();
  }, { passive: false });
  region.addEventListener('touchmove', event => {
    if (!pinch || event.touches.length !== 2 || !event.cancelable) return;
    event.preventDefault();
    const { distance, x, y } = pinchGeometry(event.touches);
    setBracketZoom(tree, pinch.percent * distance / pinch.distance);
    const { left, top } = tree.getBoundingClientRect();
    region.scrollLeft += left + pinch.x * bracketZoom.percent - x;
    window.scrollBy({ top: top + pinch.y * bracketZoom.percent - y, behavior: 'instant' });
  }, { passive: false });
  region.addEventListener('touchend', () => { pinch = undefined; });
  region.addEventListener('touchcancel', () => { pinch = undefined; });
}

async function syncWakeLock() {
  const desired = store.preferences.awake && currentRoute().route === 'live' && !document.hidden;
  if (!desired && wakeLock) {
    const previous = wakeLock;
    wakeLock = null;
    await previous.release().catch(() => {});
  }
  if (desired && !wakeLock && navigator.wakeLock) {
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch { /* Optional browser capability. */ }
  }
}

function tick() {
  for (const element of document.querySelectorAll('[data-timer]')) {
    const seconds = Math.max(0, Math.ceil((Number(element.dataset.timer) - Date.now()) / 1000));
    const label = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    if (element.textContent !== label) element.textContent = label;
  }
}

function fail(reason) {
  error = reason instanceof Error ? reason.message : String(reason);
  showStatus(error);
  paintStatus();
}

async function commit(change, after) {
  if (saving) return;
  error = '';
  notice = '';
  retrySave = undefined;
  if (!db) {
    fail('Local storage is unavailable. Reopen PickleAssist with browser storage enabled.');
    return;
  }
  const next = structuredClone(store);
  try { change(next); } catch (reason) { fail(reason); return; }
  saving = true;
  saved = 'saving';
  const expected = store.revision;
  try {
    store = await saveState(db, next, expected);
    saved = 'saved';
    channel?.postMessage(store.revision);
  } catch (reason) {
    if (reason instanceof WriteConflict) {
      try { store = await readState(db); } catch { /* Preserve the last readable snapshot. */ }
      fail('Another tab saved first. Check the current score before recording the rally again.');
    } else {
      retrySave = () => commit(change, after);
      fail('Local save failed. Check available storage, then retry the action.');
    }
    saved = 'error';
    render();
    return;
  } finally {
    saving = false;
  }
  after?.();
  render();
}

function openModal(descriptor, action) {
  modal = descriptor;
  confirmAction = action;
  dialog.innerHTML = renderModal(modal);
  if (!dialog.open) dialog.showModal();
}

function confirm(title, message, confirmLabel, action) {
  openModal({ title, message, confirmLabel, cancelLabel: 'Cancel' }, action);
}

function closeModal(accepted) {
  const action = accepted ? confirmAction : null;
  modal = undefined;
  confirmAction = undefined;
  dialog.close();
  action?.();
}

function speak(call) {
  if (!call || !('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return;
  const localVoice = speechSynthesis.getVoices().find(voice => voice.localService && voice.lang.startsWith('en'));
  if (!localVoice) {
    showStatus('An offline English voice is unavailable.');
    return;
  }
  const message = new SpeechSynthesisUtterance(Array.isArray(call) ? call.join(', ') : String(call).replace(/[-–]/g, ', '));
  message.voice = localVoice;
  speechSynthesis.cancel();
  speechSynthesis.speak(message);
}

function matchMutation(id, change, after) {
  return commit(state => {
    const tournament = state.tournament?.matches.some(match => match.id === id) ? state.tournament : state.practice;
    if (!tournament?.matches.some(match => match.id === id)) throw new Error('This match is unavailable.');
    change(tournament);
  }, after);
}

function matchAction(id, action) {
  return matchMutation(id, tournament => core.dispatchMatch(tournament, id, action), () => {
    const { match } = context(id);
    if (action.type === 'rally' && store.preferences.vibration) navigator.vibrate?.(18);
    const service = match?.game && core.getService(match.game);
    if (action.type === 'rally' && match.status === 'in-progress' && !match.game.break &&
        store.preferences.voice) speak(service?.call);
    if (match?.game) {
      const score = match.game.score.join(' to ');
      const label = match.status === 'game-complete' ? 'Game complete. ' :
        match.game.break === 'change-ends' ? 'Change ends. ' : '';
      showStatus(label + 'Score ' + score + (service?.call && match.status === 'in-progress' && !match.game.break
        ? '. Call ' + (Array.isArray(service.call) ? service.call.join(', ') : service.call) : ''));
    }
  });
}

function courtNames(count) {
  return Array.from({ length: count }, (_, index) => 'Court ' + (index + 1));
}

function ensureDraft() {
  if (draft) return;
  draft = structuredClone(core.sampleConfig());
  draft.name = 'Kanduli Camp Pickleball Doubles';
  draft.teamCount = draft.teams.length;
  draft.courtCount = draft.courts.length;
  draft.seeding = 'manual';
}

function formatsFor(count, previous = []) {
  const len = Math.ceil(Math.log2(count));
  return Array.from({ length: len }, (_, index) => previous[index] ??
    { bestOf: index >= len - 2 ? 3 : 1, target: 11 });
}

function readWizard(form, advance) {
  ensureDraft();
  const data = new FormData(form);
  if (step === 1) {
    const count = Number(data.get('teamCount'));
    const courts = Number(data.get('courtCount'));
    if (!Number.isInteger(count) || count < 2 || count > 64 || !Number.isInteger(courts) || courts < 0 || courts > 32) {
      throw new Error('Enter 2–64 teams and 0–32 courts.');
    }
    draft.name = String(data.get('name')).trim();
    draft.date = String(data.get('date'));
    draft.formats = formatsFor(count, count === draft.teamCount ? draft.formats : []);
    draft.teamCount = count;
    draft.courtCount = courts;
    draft.teams = core.placeholderTeams(count).map((team, index) => draft.teams[index] ?? team);
    draft.courts = courtNames(courts);
    if (count < 4) draft.thirdPlace = false;
    if (!core.quarterfinalByeCount(count)) draft.byeRound = 'opening';
  }
  if (step === 2) {
    draft.teams = draft.teams.map((team, index) => ({ ...team,
      name: String(data.get('teamName' + index)).trim(),
      players: ['playerA', 'playerB'].map((key, player) => ({ ...team.players[player],
        name: String(data.get(key + index)).trim() })) }));
  }
  if (step === 3) {
    draft.seeding = data.get('seeding') || 'manual';
    draft.randomize = draft.seeding === 'random' || draft.seeding === 'randomized';
    draft.thirdPlace = data.has('thirdPlace') && draft.teams.length >= 4;
    draft.byeRound = data.get('byeRound') ?? 'opening';
  }
  if (step === 4) {
    draft.formats = draft.formats.map((format, index) => ({
      bestOf: Number(data.get('bestOf' + index) ?? format.bestOf),
      target: Number(data.get('target' + index) ?? format.target),
    }));
    if (draft.thirdPlace) draft.thirdPlaceFormat = { bestOf: Number(data.get('thirdBestOf') ?? 1),
      target: Number(data.get('thirdTarget') ?? 11) };
  }
  if (advance && step < 5) {
    step += 1;
    render({ heading: true });
  } else if (advance) {
    const create = () => commit(state => {
      state.tournament = core.createTournament(draft);
    }, () => { draft = undefined; step = 1; go('bracket'); });
    if (store.tournament) {
      confirm('Replace this tournament?', 'The new draw will replace the current record. Export a backup first if you need to keep it.',
        'Replace tournament', create);
    } else create();
  }
}

function rightPlayers(data) {
  return [String(data.get('right0') ?? ''), String(data.get('right1') ?? '')];
}

function prepData(data) {
  const end = data.get('end0');
  const serving = data.get('servingTeam');
  return { court: data.get('court') || null, servingTeam: serving ? Number(serving) : undefined,
    rightPlayers: rightPlayers(data), ends: end ? [Number(end), 1 - Number(end)] : undefined };
}

function updateTeams(change, after) {
  return commit(state => {
    const tournament = state.tournament;
    if (!tournament) throw new Error('Create a tournament first.');
    if (tournament.locked) throw new Error('The draw is locked because tournament play started.');
    const teams = change(tournament.teams);
    const sameCount = teams.length === tournament.teams.length;
    state.tournament = core.createTournament({ ...tournament, teams,
      formats: sameCount ? tournament.formats : formatsFor(teams.length),
      thirdPlace: tournament.thirdPlace && teams.length >= 4,
      byeRound: core.quarterfinalByeCount(teams.length) ? tournament.byeRound : 'opening' });
  }, after);
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function submit(form) {
  const { id = currentRoute().id } = form.dataset;
  const data = new FormData(form);
  switch (form.dataset.form) {
    case 'setup': readWizard(form, true); break;
    case 'prepare': {
      const setup = prepData(data);
      if (!data.get('servingTeam') || !data.get('end0') || setup.rightPlayers.some(player => !player)) {
        throw new Error('Confirm the starting team, both starting players, and the court ends.');
      }
      await matchMutation(id, tournament => core.setupMatch(tournament, id, setup), () => go('live', id));
      break;
    }
    case 'next-game': await matchAction(id, { type: 'next-game', rightPlayers: rightPlayers(data) }); break;
    case 'manual': {
      const games = [];
      for (let index = 0; index < 3; index += 1) {
        const a = data.get('a' + index);
        const b = data.get('b' + index);
        if ((a == null || a === '') && (b == null || b === '')) continue;
        if (index !== games.length || a == null || b == null || a === '' || b === '') {
          throw new Error('Enter both scores for each game in order.');
        }
        games.push([Number(a), Number(b)]);
      }
      await matchMutation(id, tournament => core.manualResult(tournament, id, games, data.get('court') || null),
        () => go('live', id));
      break;
    }
    case 'team': {
      const team = { name: String(data.get('teamName')).trim(),
        players: ['playerA', 'playerB'].map(key => ({ name: String(data.get(key)).trim() })) };
      const tournament = store.tournament;
      if (id && tournament?.locked) {
        await commit(state => {
          const current = state.tournament.teams.find(item => item.id === id);
          if (!current || !team.name || team.players.some(player => !player.name) ||
            state.tournament.teams.some(item => item.id !== id && item.name.toLowerCase() === team.name.toLowerCase())) {
            throw new Error('Enter a unique team name and both player names.');
          }
          current.name = team.name;
          current.players.forEach((player, index) => { player.name = team.players[index].name; });
          core.validateTournament(state.tournament);
        }, () => go('teams'));
      } else {
        await updateTeams(teams => id ? teams.map(item => item.id === id ? { ...item, name: team.name,
          players: item.players.map((player, index) => ({ ...player, name: team.players[index].name })) } : item)
          : [...teams, team], () => go('teams'));
      }
      break;
    }
    case 'bulk': {
      const entries = String(data.get('entries')).split(/\r?\n/).filter(line => line.trim()).map(line => {
        const fields = line.split('|').map(value => value.trim());
        if (fields.length !== 3 || fields.some(value => !value)) throw new Error('Use Team | Player 1 | Player 2 on each line.');
        return { name: fields[0], players: fields.slice(1).map(name => ({ name })) };
      });
      if (currentRoute().route === 'setup') {
        if (entries.length !== draft.teamCount) throw new Error('Enter exactly ' + draft.teamCount + ' teams.');
        draft.teams = entries;
        render();
      } else await updateTeams(teams => [...teams, ...entries], () => go('teams'));
      break;
    }
    case 'seeding': {
      await updateTeams(teams => {
        const seeds = teams.map((_, index) => Number(data.get('seed' + index)));
        if (seeds.some(seed => !Number.isInteger(seed) || seed < 1 || seed > teams.length) ||
            new Set(seeds).size !== teams.length) throw new Error('Assign each seed exactly once.');
        return teams.map((team, index) => [seeds[index], team]).sort((a, b) => a[0] - b[0]).map(([, team]) => team);
      }, () => go('teams'));
      break;
    }
    case 'courts': {
      const courts = String(data.get('courtNames')).split(/\r?\n/).map(name => name.trim()).filter(Boolean);
      await commit(state => {
        core.validateCourts(courts);
        if (!state.tournament) throw new Error('Create a tournament before managing courts.');
        const inUse = state.tournament.matches.filter(match => occupied.has(match.status) && match.court);
        if (inUse.some(match => !courts.includes(match.court))) {
          throw new Error('Keep assigned court names until their matches are confirmed.');
        }
        state.tournament.courts = courts;
      }, () => { notice = 'Court settings saved.'; });
      break;
    }
    case 'restore': {
      const file = data.get('file');
      if (!file?.size || file.size > 32 * 1024 * 1024) throw new Error('Choose a PickleAssist backup file up to 32 MB.');
      let imported;
      try { imported = validateBackup(JSON.parse(await file.text()), core.validateTournament); }
      catch { throw new Error('This file is malformed or uses an unsupported PickleAssist backup format.'); }
      confirm('Restore tournament backup?', 'The backup will replace the current tournament and preferences.',
        'Restore backup', () => commit(state => Object.assign(state, imported), () => go('home')));
      break;
    }
    case 'correct': {
      const input = String(data.get('winners')).trim();
      if (input && !/^[12](?:\s*,\s*[12])*$/u.test(input)) throw new Error('Use 1 or 2 for each rally winner, separated by commas.');
      const winners = input ? input.split(',').map(winner => Number(winner) - 1) : [];
      const index = Number(data.get('index'));
      confirm('Apply rally correction?', 'PickleAssist will replay the game from the selected rally and recalculate the score and serving positions.',
        'Apply correction', () => matchMutation(id,
          tournament => core.dispatchMatch(tournament, id, { type: 'correct-rallies', index, winners }),
          () => go('live', id)));
      break;
    }
  }
}

let lastPointerRally = -Infinity;
async function act(button, event) {
  const { action, id = currentRoute().id, value } = button.dataset;
  const tournament = store.tournament;
  switch (action) {
    case 'modal-confirm': closeModal(true); return;
    case 'modal-cancel': closeModal(false); return;
    case 'retry-save': retrySave?.(); return;
    case 'sample': {
      const load = () => commit(state => { state.tournament = core.createTournament(core.sampleConfig()); }, () => go('home'));
      if (tournament) confirm('Replace this tournament?', 'Loading the sample replaces the current tournament.',
        'Load sample', load);
      else await load();
      return;
    }
    case 'setup-prev':
      if (step > 1) {
        const form = main.querySelector('[data-form="setup"]');
        if (form && form.checkValidity()) readWizard(form, false);
        step -= 1;
        render({ heading: true });
      }
      return;
    case 'bracket-mode': bracketMode = value; render(); return;
    case 'bracket-pan': {
      const region = main.querySelector('.bracket-scroll');
      const [firstRound, secondRound] = region.querySelectorAll('.tree-round');
      if (!secondRound) return;
      const step = secondRound.getBoundingClientRect().left - firstRound.getBoundingClientRect().left;
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
      region.scrollBy({ left: Number(value) * step, behavior });
      return;
    }
    case 'bracket-zoom': {
      const { percent } = bracketZoom;
      const region = main.querySelector('.bracket-scroll');
      const tree = region.querySelector('.bracket-tree');
      const offset = region.scrollLeft;
      const center = region.clientWidth / 2;
      setBracketZoom(tree, percent + Number(value));
      if (offset > 0) region.scrollLeft = (offset + center) * bracketZoom.percent / percent - center;
      return;
    }
    case 'randomize-teams':
      await updateTeams(teams => {
        for (let index = teams.length - 1; index > 0; index -= 1) {
          const other = Math.floor(Math.random() * (index + 1));
          [teams[index], teams[other]] = [teams[other], teams[index]];
        }
        return teams;
      }); return;
    case 'move-team':
      await updateTeams(teams => {
        const from = teams.findIndex(team => team.id === id);
        const to = from + Number(value);
        if (from < 0 || to < 0 || to >= teams.length) throw new Error('This team is already at the end of the seed list.');
        [teams[from], teams[to]] = [teams[to], teams[from]];
        return teams;
      }); return;
    case 'remove-team':
      confirm('Remove this team?', 'This changes the unlocked draw and its seed order.', 'Remove team',
        () => updateTeams(teams => teams.filter(team => team.id !== id), () => go('teams'))); return;
    case 'practice-start':
    case 'mock-start': {
      const scenario = action === 'mock-start' ? 'mock' : value || 'free';
      const start = () => commit(state => { state.practice = core.createPractice(scenario); }, () => {
        const match = store.practice.matches.find(item => item.status === 'in-progress' || item.status === 'ready');
        if (scenario === 'mock') go('bracket', 'practice');
        else go(match.status === 'ready' ? 'match' : 'live', match.id);
      });
      if (store.practice) confirm('Replace this practice session?', 'Your current practice session will be replaced.', 'Start practice', start);
      else await start();
      return;
    }
    case 'practice-reset':
      confirm('Reset practice?', 'This clears your current practice session.', 'Reset practice',
        () => commit(state => { state.practice = null; }, () => go('practice')));
      return;
    case 'rally': {
      if (event.detail > 0 && performance.now() - lastPointerRally < 240) return;
      if (event.detail > 0) lastPointerRally = performance.now();
      await matchAction(id, { type: 'rally', winner: Number(value) }); return;
    }
    case 'timeout':
      await matchAction(id, { type: 'timeout', team: Number(value) }); return;
    case 'forfeit':
      confirm('Record a forfeit?', 'Confirm the team that should advance. The bracket updates after result confirmation.',
        'Record forfeit', () => matchAction(id, { type: 'forfeit', winner: Number(value) })); return;
    case 'correct-result': {
      const { matchTournament } = context(id);
      if (!matchTournament) throw new Error('This match is unavailable.');
      const affected = core.correctionImpact(matchTournament, id);
      const downstream = affected.map(match => core.matchTitle(matchTournament, match)).join(', ');
      const consequence = downstream
        ? 'This can change the teams in ' + downstream + '. If any of those matches has started, the result is protected.'
        : 'The current result will be archived and this match will return to Ready.';
      confirm('Reopen this result?', consequence, 'Reopen match',
        () => matchMutation(id, record => core.correctResult(record, id), () => go('match', id)));
      return;
    }
    case 'correct-rallies': go('correct', id); return;
    case 'quick-rules':
      openModal({ title: 'Quick rules', message: 'Call the serving team’s score first. Winning on serve scores a point and the same server switches courts. If server 1 loses, their partner serves. If server 2 loses, call side out. Only the diagonal receiver can return serve.',
        cancelLabel: false, confirmLabel: 'Done' }); return;
    case 'backup-json':
      if (tournament) download('pickleassist-backup.json', JSON.stringify(backup(store), null, 2), 'application/json');
      return;
    case 'export-csv':
      if (tournament) download('pickleassist-results.csv', '\uFEFF' + resultsCsv(tournament), 'text/csv;charset=utf-8');
      return;
    case 'settings-reset':
      confirm('Erase tournament and practice?', 'Export a backup first if you need to keep the tournament record.',
        'Erase data', () => commit(state => {
          state.tournament = null;
          state.practice = null;
          state.preferences = { ...defaults };
        }, () => go('home'))); return;
    case 'announce': {
      const game = context(id).match?.game;
      if (game) speak(core.getService(game).call);
      return;
    }
    case 'install':
      if (installPrompt) {
        const prompt = installPrompt;
        installPrompt = undefined;
        await prompt.prompt();
        render();
      } else openModal({ title: 'Install PickleAssist', message: 'On Android, open the Chrome menu and choose Install app or Add to Home screen. On iPhone, open the Safari Share menu and choose Add to Home Screen. Check for Offline ready under Settings → App and records before going courtside.',
        cancelLabel: false, confirmLabel: 'Done' });
      return;
    case 'apply-update':
      if (saving || !registration?.waiting) return;
      {
        const latest = db ? await readState(db) : store;
        if (saving || !registration.waiting) return;
        if ([latest.tournament, latest.practice].some(record => record?.matches.some(match => occupied.has(match.status)))) {
          throw new Error('Finish the active matches before applying this update.');
        }
      }
      applyingUpdate = true;
      registration.waiting.postMessage('apply-update');
      return;
    case 'undo':
    case 'redo':
    case 'change-ends':
    case 'confirm-game':
    case 'confirm-match':
    case 'pause':
    case 'resume':
    case 'end-timeout':
      await matchAction(id, { type: action }); return;
  }
}

function navigate() {
  error = '';
  notice = '';
  preview = undefined;
  const { route } = currentRoute();
  if (route === 'setup') ensureDraft();
  if (route !== 'rules' && route !== 'history' && route !== 'matches') { query = ''; filter = 'all'; }
  render({ heading: true });
}

function checkOffline({ refresh = true } = {}) {
  const controller = navigator.serviceWorker?.controller;
  if (!controller) return;
  const messages = new MessageChannel();
  const timeout = setTimeout(() => messages.port1.close(), 3000);
  messages.port1.onmessage = event => {
    clearTimeout(timeout);
    messages.port1.close();
    const changed = offlineReady !== (event.data === true);
    offlineReady = event.data === true;
    if (refresh && changed) render({ chromeOnly: true });
  };
  controller.postMessage('cache-status', [messages.port2]);
}

async function enableOffline() {
  if (livePreview || !('serviceWorker' in navigator)) return;
  try {
    registration = await navigator.serviceWorker.register('./sw.js');
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (applyingUpdate) location.reload();
      else checkOffline();
    });
    registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', event => {
      if (event.target.state === 'installed' && registration.waiting) render({ chromeOnly: true });
    }));
    navigator.serviceWorker.ready.then(() => checkOffline());
    if (registration.waiting) render({ chromeOnly: true });
  } catch {
    offlineReady = false;
  }
}

if (!document.querySelector('#local-alert')) {
  const alertBox = document.createElement('div');
  alertBox.id = 'local-alert';
  alertBox.className = 'local-alert';
  alertBox.hidden = true;
  alertBox.setAttribute('role', 'status');
  main.before(alertBox);
}

document.addEventListener('submit', event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.dataset.form) return;
  event.preventDefault();
  submit(form).catch(fail);
});
document.addEventListener('click', event => {
  if (event.target.closest('.skip-link')) {
    event.preventDefault();
    main.focus();
    main.scrollIntoView({ block: 'start' });
    return;
  }
  const button = event.target.closest('button[data-action], a[data-action]');
  if (!button || button.disabled) return;
  event.preventDefault();
  if (['timeout', 'pause'].includes(button.dataset.action)) {
    const menu = button.closest('details.tool-menu');
    if (menu) {
      menu.open = false;
      menu.querySelector('summary')?.focus({ preventScroll: true });
    }
  }
  act(button, event).catch(fail);
});
document.addEventListener('input', event => {
  if (event.target.dataset.input === 'query') {
    query = event.target.value;
    render();
  }
});
document.addEventListener('change', event => {
  const input = event.target;
  if (input.dataset.pref && Object.hasOwn(defaults, input.dataset.pref)) {
    const value = input.type === 'checkbox' ? input.checked : input.value;
    commit(state => { state.preferences[input.dataset.pref] = value; });
  } else if (input.dataset.input === 'filter') {
    filter = input.value;
    render();
  } else if (input.dataset.input === 'preview') {
    preview = prepData(new FormData(input.form));
    render();
  }
});
dialog.addEventListener('close', () => {
  modal = undefined;
  confirmAction = undefined;
});
window.addEventListener('hashchange', navigate);
window.addEventListener('online', () => { checkOffline(); render({ chromeOnly: true }); });
window.addEventListener('offline', () => render({ chromeOnly: true }));
document.addEventListener('visibilitychange', () => {
  syncWakeLock();
  if (!document.hidden) checkOffline();
});
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  render({ chromeOnly: true });
});
window.addEventListener('appinstalled', () => { installPrompt = undefined; render({ chromeOnly: true }); });
darkSystem.addEventListener('change', () => { if (store.preferences.theme === 'system') render(); });
channel?.addEventListener('message', async ({ data: revision }) => {
  if (!db || saving || revision <= store.revision) return;
  try {
    const latest = await readState(db);
    if (!saving && latest.revision > store.revision) { store = latest; render(); }
  }
  catch { fail('The latest records from another tab could not be loaded.'); }
});
setInterval(tick, 250);

try {
  db = await openDatabase();
  store = await readState(db);
} catch {
  saved = 'error';
  error = 'Local storage is unavailable. Enable site storage before starting a match.';
}
if (currentRoute().route === 'setup') ensureDraft();
render();
enableOffline();
