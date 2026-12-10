export const VERSION = '1.0.0';

const TARGETS = [11, 15, 21];
const END_CHANGE_SCORE = { 11: 6, 15: 8, 21: 11 };
const TERMINAL = ['completed', 'forfeited', 'bye'];
const IN_PLAY = ['in-progress', 'paused', 'game-complete', 'between-games', 'result-pending'];
const SINGLE = { bestOf: 1, target: 11 };
const SERIES = { bestOf: 3, target: 11 };
const ID = /^[\w.-]{1,64}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;
function same(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' ||
    Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && same(a[key], b[key]));
}
const sideIndex = value => value === 0 || value === 1;
const timestamp = value => Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function cleanName(value, label, max = 80) {
  check(typeof value === 'string' && value.trim().length && value.length <= max && !CONTROL.test(value),
    `Enter a valid ${label} (up to ${max} characters).`);
  return value.trim();
}

function uid(value, label) {
  check(typeof value === 'string' && ID.test(value), `Invalid ${label} identifier.`);
  return value;
}

function unique(items, label) {
  check(new Set(items.map(value => value.toLowerCase())).size === items.length, `${label} must be distinct.`);
}

function validDate(value) {
  const parsed = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value);
  check(parsed && Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value,
    'Enter a valid tournament date.');
  return value;
}

export function validateCourts(courts) {
  check(Array.isArray(courts) && courts.length <= 64, 'Use zero to 64 courts.');
  const names = courts.map(court => cleanName(court, 'court name', 40));
  unique(names, 'Court names');
  return names;
}

function normalizeTeams(teams) {
  check(Array.isArray(teams) && teams.length >= 2 && teams.length <= 64, 'Register 2 to 64 teams.');
  const teamIds = teams.flatMap(team => team?.id == null ? [] : [uid(team.id, 'team')]);
  const playerIds = teams.flatMap(team => Array.isArray(team?.players)
    ? team.players.flatMap(player => player?.id == null ? [] : [uid(player.id, 'player')]) : []);
  unique(teamIds, 'Team IDs');
  unique(playerIds, 'Player IDs');
  const unusedId = (ids, prefix) => {
    let index = 1;
    while (ids.some(id => id.toLowerCase() === prefix + index)) index++;
    const id = prefix + index;
    ids.push(id);
    return id;
  };
  const result = teams.map(team => {
    check(team && Array.isArray(team.players) && team.players.length === 2, 'Each team needs two players.');
    const players = team.players.map(player => ({
      id: player?.id ?? unusedId(playerIds, 'p'),
      name: cleanName(player?.name, 'player name'),
    }));
    unique(players.map(player => player.name), 'Players on a team');
    return { id: team.id ?? unusedId(teamIds, 't'), name: cleanName(team.name, 'team name'), players };
  });
  unique(result.map(team => team.name), 'Team names');
  return result;
}

export function roundLabels(teamCount) {
  check(Number.isInteger(teamCount) && teamCount >= 2 && teamCount <= 64, 'Register 2 to 64 teams.');
  const depth = Math.ceil(Math.log2(teamCount));
  return Array.from({ length: depth }, (_, index) =>
    ['Final', 'Semifinal', 'Quarterfinal'][depth - index - 1] ?? `Round ${index + 1}`);
}

function normalizeFormat(format) {
  check(format && [1, 3].includes(format.bestOf) && TARGETS.includes(format.target),
    'Choose one or three games to 11, 15, or 21.');
  return { bestOf: format.bestOf, target: format.target };
}

function shuffle(list) {
  for (let index = list.length - 1; index > 0; index--) {
    const selected = Math.floor(Math.random() * (index + 1));
    [list[index], list[selected]] = [list[selected], list[index]];
  }
}

export function placeholderTeams(count = 14) {
  return Array.from({ length: count }, (_, index) => {
    const letter = index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
    return {
      name: `Team ${letter}`,
      players: [{ name: `Player ${letter}1` }, { name: `Player ${letter}2` }],
    };
  });
}

export function sampleConfig() {
  return {
    name: 'December 21 Pickleball Doubles',
    date: '2026-12-21',
    teams: placeholderTeams(),
    courts: [],
    formats: [{ ...SINGLE }, { ...SINGLE }, { ...SERIES }, { ...SERIES }],
    thirdPlace: false,
    thirdPlaceFormat: { ...SINGLE },
  };
}

function matchRecord(number, round, label, format, sources) {
  return {
    id: `m${number}`, number, round, label, format, sources,
    teams: [null, null], status: 'pending', court: null, winner: null,
    games: [], game: null, deadline: null, outcome: null, tally: [0, 0],
    startedAt: null, completedAt: null, audit: [],
  };
}

export function quarterfinalByeCount(teamCount) {
  return teamCount > 8 ? Math.max(0, 8 - Math.ceil(teamCount / 2)) : 0;
}

function byeSides(pairCount, byeCount) {
  // Spread byes across the draw, alternating sides within their pair.
  return new Map(Array.from({ length: byeCount }, (_, index) => [
    byeCount === 1 ? 0 : Math.round(index * (pairCount - 1) / (byeCount - 1)),
    index % 2 === 0 ? 1 : 0,
  ]));
}

function openingPairs(teams, legacyByes) {
  const pairCount = 2 ** (roundLabels(teams.length).length - 1);
  const byes = byeSides(pairCount, pairCount * 2 - teams.length);
  let byeSeed = 0;
  let playingSeed = legacyByes ? 0 : byes.size;
  return Array.from({ length: pairCount }, (_, index) => {
    const emptySide = byes.get(index);
    return [0, 1].map(side => {
      if (side === emptySide) return null;
      const seed = emptySide !== undefined && !legacyByes ? byeSeed++ : playingSeed++;
      return teams[seed].id;
    });
  });
}

function quarterfinalOpeningPairs(teams) {
  const byes = byeSides(4, quarterfinalByeCount(teams.length));
  let needsOpeningBye = teams.length % 2 === 1;
  let byeSeed = Number(needsOpeningBye);
  let playingSeed = byeSeed + byes.size;
  let lowestSeed = teams.length - 1;
  return Array.from({ length: 8 }, (_, index) => {
    const emptySide = byes.get(Math.floor(index / 2));
    if (emptySide === index % 2) return null;
    if (emptySide !== undefined) return [teams[byeSeed++].id, teams[lowestSeed--].id];
    // Give the odd team a Round 1 bye on a path with a playable quarterfinal.
    if (needsOpeningBye) {
      needsOpeningBye = false;
      return [teams[0].id, null];
    }
    return [teams[playingSeed++].id, teams[playingSeed++].id];
  });
}

function bracketMatches(teams, formats, thirdPlace, thirdPlaceFormat, { byeRound, legacyByes = false } = {}) {
  const labels = roundLabels(teams.length);
  const opening = byeRound === 'quarterfinal' ? quarterfinalOpeningPairs(teams) : openingPairs(teams, legacyByes);
  const matches = [];
  let previousRound = [];
  for (const [round, label] of labels.entries()) {
    const currentRound = [];
    const count = opening.length / 2 ** round;
    for (let index = 0; index < count; index++) {
      if (round === 0 && opening[index] === null) {
        currentRound.push(null);
        continue;
      }
      const sources = round === 0 ? opening[index].map(team => ({ team })) : [0, 1].map(side => {
        const feeder = previousRound[index * 2 + side];
        return feeder ? { match: feeder.id, outcome: 'winner' } : { team: null };
      });
      const match = matchRecord(matches.length + 1, round, label, formats[round], sources);
      if (sources.some(source => source.team === null)) match.status = 'bye';
      matches.push(match);
      currentRound.push(match);
    }
    previousRound = currentRound;
  }
  if (thirdPlace) {
    const sources = matches.filter(match => match.label === 'Semifinal')
      .map(match => ({ match: match.id, outcome: 'loser' }));
    matches.push(matchRecord(matches.length + 1, labels.length, 'Third place', thirdPlaceFormat, sources));
  }
  return matches;
}

function sourceTeam(source, matches) {
  if ('team' in source) return source.team;
  const from = matches.find(match => match.id === source.match);
  if (!TERMINAL.includes(from.status)) return null;
  return source.outcome === 'winner' ? from.winner : from.teams.find(team => team !== from.winner);
}

function updateBracket(tournament) {
  for (const match of tournament.matches) {
    if (['pending', 'ready', 'bye'].includes(match.status)) {
      match.teams = match.sources.map(source => sourceTeam(source, tournament.matches));
      if (match.status === 'bye') match.winner = match.teams.find(Boolean) ?? null;
      else match.status = match.teams.every(Boolean) ? 'ready' : 'pending';
    }
  }
}

export function createTournament(config) {
  const teams = normalizeTeams(config.teams);
  if (config.randomize) shuffle(teams);
  const labels = roundLabels(teams.length);
  const formats = labels.map((label, round) =>
    normalizeFormat(config.formats?.[round] ?? (['Semifinal', 'Final'].includes(label) ? SERIES : SINGLE)));
  const thirdPlace = config.thirdPlace === true;
  check(!thirdPlace || teams.length >= 4, 'Third place needs at least four teams.');
  const thirdPlaceFormat = normalizeFormat(config.thirdPlaceFormat ?? SINGLE);
  const byeRound = config.byeRound ?? 'opening';
  check(byeRound === 'opening' || (byeRound === 'quarterfinal' && quarterfinalByeCount(teams.length)),
    'Quarterfinal byes are available for 9–14 teams.');
  const tournament = {
    id: uid(config.id ?? crypto.randomUUID(), 'tournament'),
    name: cleanName(config.name, 'tournament name'), date: validDate(config.date),
    teams, courts: validateCourts(config.courts ?? []), formats, thirdPlace, thirdPlaceFormat,
    byeRound, matches: bracketMatches(teams, formats, thirdPlace, thirdPlaceFormat, { byeRound }),
    locked: false, practice: false, scenario: null,
  };
  updateBracket(tournament);
  return tournament;
}

export function getMatch(tournament, id) {
  const match = tournament?.matches.find(item => item.id === id);
  check(match, 'Match not found.');
  return match;
}

export function matchDisplayNumber(tournament, match) {
  if (match.status === 'bye') return null;
  const skipped = tournament.matches.filter(item => item.number < match.number && item.status === 'bye').length;
  return match.number - skipped;
}

export function matchTitle(tournament, match) {
  const number = matchDisplayNumber(tournament, match);
  return number === null ? 'Automatic bye' : `Match ${String(number).padStart(2, '0')}`;
}

export function tournamentProgress(tournament) {
  const final = tournament.matches.find(match => match.label === 'Final');
  const total = tournament.matches.filter(match => match.status !== 'bye').length;
  const completed = tournament.matches.filter(match => ['completed', 'forfeited'].includes(match.status)).length;
  return { completed, total, remaining: total - completed,
    champion: TERMINAL.includes(final.status) ? final.winner : null };
}

export function createGame({ players, rightPlayers, servingTeam, ends, number = 1, format }) {
  normalizeFormat(format);
  check(Array.isArray(players) && players.length === 2 && players.every(pair => Array.isArray(pair) && pair.length === 2),
    'Select both doubles teams.');
  unique(players.flat().map(value => uid(value, 'player')), 'Player IDs');
  check(Array.isArray(rightPlayers) && rightPlayers.length === 2 &&
    rightPlayers.every((player, team) => players[team].includes(player)), 'Select a starting player for each team.');
  check(sideIndex(servingTeam), 'Confirm which team serves first.');
  check(Array.isArray(ends) && ends.length === 2 && sideIndex(ends[0]) && ends[1] === 1 - ends[0],
    'Confirm each team’s starting end.');
  check(Number.isInteger(number) && number >= 1 && number <= format.bestOf, 'Invalid game number.');
  return {
    players: players.map(pair => [...pair]), rightPlayers: [...rightPlayers],
    initialServingTeam: servingTeam, initialEnds: [...ends], ends: [...ends],
    number, format: normalizeFormat(format), score: [0, 0], winner: null,
    servingTeam, server: rightPlayers[servingTeam], serverNumber: 2, opening: true,
    timeoutUsed: [0, 0], break: null, deadline: null, changedEnds: false,
    events: [], redo: [], lastAction: null,
  };
}

// Service sides are from the players' perspective. Opposite ends make equal
// side names physically diagonal. A team's parity identifies its designated pair.
export function getService(game) {
  const positions = game.players.map((pair, team) => {
    const starter = game.rightPlayers[team];
    const partner = pair.find(id => id !== starter);
    return game.score[team] % 2 ? [partner, starter] : [starter, partner];
  });
  const servingTeam = game.servingTeam;
  const sideIndex = positions[servingTeam].indexOf(game.server);
  const callParts = [game.score[servingTeam], game.score[1 - servingTeam], game.serverNumber];
  return {
    server: game.server, receiver: positions[1 - servingTeam][sideIndex], servingTeam,
    serverNumber: game.serverNumber, side: sideIndex === 0 ? 'right' : 'left', positions,
    call: callParts.join('-'), callParts,
  };
}

export function timeoutAllowance(target) {
  return target === 21 ? 3 : 2;
}

export function isWinningScore(score, target) {
  if (!Array.isArray(score) || score.length !== 2 || !score.every(point => Number.isSafeInteger(point) && point >= 0)) {
    return false;
  }
  const high = Math.max(...score);
  return high >= target && (high === target ? Math.abs(score[0] - score[1]) >= 2 : Math.abs(score[0] - score[1]) === 2);
}

function advanceRally(game, event) {
  check(game.break === null, 'Complete the break before scoring another rally.');
  check(sideIndex(event.winner), 'Select the team that won the rally.');
  const team = game.servingTeam;
  if (event.winner === team) {
    game.score[team]++;
    game.lastAction = { type: 'point', team };
    if (isWinningScore(game.score, game.format.target)) {
      game.winner = team;
      game.lastAction = { type: 'game-won', team };
    } else if (game.number === game.format.bestOf && !game.changedEnds &&
      game.score[team] === END_CHANGE_SCORE[game.format.target]) {
      game.break = 'change-ends';
      game.deadline = event.at + 60_000;
      game.lastAction = { type: 'end-change-required', team };
    }
  } else if (game.serverNumber === 1) {
    game.server = game.players[team].find(id => id !== game.server);
    game.serverNumber = 2;
    game.lastAction = { type: 'server-transfer', team };
  } else {
    const incoming = 1 - team;
    game.server = getService(game).positions[incoming][0];
    game.servingTeam = incoming;
    game.serverNumber = 1;
    game.opening = false;
    game.lastAction = { type: 'side-out', team: incoming };
  }
}

function applyGameEvent(game, event) {
  check(event && timestamp(event.at), 'Invalid game event.');
  check(game.winner === null, 'The game is complete. Confirm or undo the last rally.');
  switch (event.type) {
    case 'rally':
      advanceRally(game, event);
      break;
    case 'change-ends':
      check(game.break === 'change-ends', 'There is no court-end change to confirm.');
      game.changedEnds = true;
      game.ends.reverse();
      game.break = null;
      game.deadline = null;
      game.lastAction = { type: 'change-ends' };
      break;
    case 'timeout':
      check(sideIndex(event.team), 'Choose the team requesting the timeout.');
      check(game.break === null, 'A break is already in progress.');
      check(game.timeoutUsed[event.team] < timeoutAllowance(game.format.target), 'This team has used its timeouts.');
      game.timeoutUsed[event.team]++;
      game.break = 'timeout';
      game.deadline = event.at + 60_000;
      game.lastAction = { type: 'timeout', team: event.team };
      break;
    case 'end-timeout':
      check(game.break === 'timeout', 'There is no timeout to end.');
      game.break = null;
      game.deadline = null;
      game.lastAction = { type: 'end-timeout' };
      break;
    default:
      throw new Error('Unknown scoring action.');
  }
  game.events.push(event);
}

function replayGame(game, events) {
  const rebuilt = createGame({
    players: game.players, rightPlayers: game.rightPlayers, servingTeam: game.initialServingTeam,
    ends: game.initialEnds, number: game.number, format: game.format,
  });
  for (const event of events) applyGameEvent(rebuilt, event);
  return rebuilt;
}

function playerPairs(tournament, match) {
  return match.teams.map(id => tournament.teams.find(team => team.id === id).players.map(player => player.id));
}

function assertAvailable(tournament, match, court) {
  check(court === null || tournament.courts.includes(court), 'Select an available court.');
  for (const other of tournament.matches) {
    if (other.id === match.id || !IN_PLAY.includes(other.status)) continue;
    check(!other.teams.some(team => match.teams.includes(team)), 'A team is already playing or has a result pending.');
    check(court === null || other.court !== court || other.outcome === 'manual', 'That court is occupied.');
  }
}

export function setupMatch(tournament, id, { court = null, servingTeam, rightPlayers, ends = [0, 1] }) {
  const match = getMatch(tournament, id);
  check(match.status === 'ready', 'Both teams must be ready before starting.');
  assertAvailable(tournament, match, court);
  const game = createGame({ players: playerPairs(tournament, match), rightPlayers, servingTeam, ends, format: match.format });
  match.game = game;
  match.court = court;
  match.status = 'in-progress';
  match.startedAt = Date.now();
  tournament.locked = true;
  return match;
}

function eventFor(action, at) {
  const event = { type: action.type, at };
  if (action.type === 'rally') event.winner = action.winner;
  if (action.type === 'timeout') event.team = action.team;
  return event;
}

function editRallies(game, action, at) {
  const indexes = game.events.flatMap((event, index) => event.type === 'rally' ? [index] : []);
  check(Number.isInteger(action.index) && action.index >= 0 && action.index < indexes.length,
    'Select a rally to correct.');
  check(Array.isArray(action.winners) && action.winners.every(sideIndex), 'Enter valid rally winners.');
  const index = indexes[action.index];
  const events = game.events.slice(0, index);
  let next = 0;
  let originalRallies = 0;
  for (const event of game.events.slice(index)) {
    if (event.type === 'rally') {
      originalRallies++;
      if (next < action.winners.length) events.push({ ...event, winner: action.winners[next++] });
    } else {
      check(originalRallies <= action.winners.length, 'This correction would remove rallies before a recorded break.');
      events.push(event);
    }
  }
  while (next < action.winners.length) events.push({ type: 'rally', winner: action.winners[next++], at });
  return replayGame(game, events);
}

function gameTally(games) {
  return games.reduce((tally, game) => {
    tally[game.winner]++;
    return tally;
  }, [0, 0]);
}

function gamesNeeded(format) {
  return (format.bestOf + 1) / 2;
}

function recordGame(match, at) {
  check(match.status === 'game-complete', 'Complete the game before confirming it.');
  match.games.push({
    score: [...match.game.score], winner: match.game.winner, game: match.game, completedAt: at,
  });
  match.tally = gameTally(match.games);
  match.game = null;
  const winner = match.tally.findIndex(wins => wins === gamesNeeded(match.format));
  if (winner === -1) {
    match.status = 'between-games';
    match.deadline = at + 120_000;
  } else {
    match.status = 'result-pending';
    match.winner = match.teams[winner];
    match.outcome = 'scored';
  }
}

function nextGame(tournament, match, action) {
  check(match.status === 'between-games', 'There is no next game to start.');
  const previous = match.games.at(-1).game;
  match.game = createGame({
    players: playerPairs(tournament, match), rightPlayers: action.rightPlayers,
    servingTeam: 1 - previous.initialServingTeam, ends: [...previous.ends].reverse(),
    number: previous.number + 1, format: match.format,
  });
  match.deadline = null;
  match.status = 'in-progress';
}

export function dispatchMatch(tournament, id, action) {
  check(action && typeof action.type === 'string', 'Select a valid match action.');
  const match = getMatch(tournament, id);
  const at = action.now ?? Date.now();
  check(timestamp(at), 'Invalid action time.');
  switch (action.type) {
    case 'rally':
    case 'change-ends':
    case 'timeout':
    case 'end-timeout':
      check(match.status === 'in-progress', 'Start or resume the game first.');
      applyGameEvent(match.game, eventFor(action, at));
      match.game.redo = [];
      if (match.game.winner !== null) match.status = 'game-complete';
      break;
    case 'undo': {
      check(['in-progress', 'game-complete'].includes(match.status), 'Only an unconfirmed game can be undone.');
      check(match.game.events.length, 'There is no scoring action to undo.');
      const { events, redo } = match.game;
      match.game = replayGame(match.game, events.slice(0, -1));
      match.game.redo = [...redo, events.at(-1)];
      match.status = 'in-progress';
      break;
    }
    case 'redo': {
      check(match.status === 'in-progress' && match.game.redo.length, 'There is no scoring action to redo.');
      const next = match.game.redo.at(-1);
      applyGameEvent(match.game, next);
      match.game.redo.pop();
      if (match.game.winner !== null) match.status = 'game-complete';
      break;
    }
    case 'correct-rallies':
      check(['in-progress', 'game-complete'].includes(match.status), 'Only an unconfirmed game can be corrected here.');
      {
        const game = editRallies(match.game, action, at);
        match.audit.push({
          type: 'rally-correction', at, game: game.number, from: action.index,
          before: match.game.events.filter(event => event.type === 'rally').slice(action.index).map(event => event.winner),
          after: [...action.winners],
        });
        match.game = game;
        match.status = game.winner === null ? 'in-progress' : 'game-complete';
      }
      break;
    case 'confirm-game':
      recordGame(match, at);
      break;
    case 'next-game':
      nextGame(tournament, match, action);
      break;
    case 'confirm-match':
      check(match.status === 'result-pending', 'Confirm a finished match result.');
      match.status = match.outcome === 'forfeit' ? 'forfeited' : 'completed';
      match.completedAt = at;
      updateBracket(tournament);
      break;
    case 'pause':
    case 'resume':
      check(match.status === (action.type === 'pause' ? 'in-progress' : 'paused'), 'The match cannot change pause state.');
      match.status = action.type === 'pause' ? 'paused' : 'in-progress';
      match.audit.push({ type: action.type, at });
      break;
    case 'forfeit':
      forfeit(tournament, match, action, at);
      break;
    default:
      throw new Error('Unknown match action.');
  }
  return match;
}

export function manualResult(tournament, id, scores, court = null) {
  const match = getMatch(tournament, id);
  check(match.status === 'ready', 'Enter a manual result for a ready match.');
  check(court === null || tournament.courts.includes(court), 'Select a configured court.');
  assertAvailable(tournament, match, null);
  const completedAt = Date.now();
  const games = gameResults(scores, match.format, completedAt);
  match.games = games;
  match.tally = gameTally(games);
  match.winner = match.teams[match.tally.findIndex(wins => wins === gamesNeeded(match.format))];
  match.court = court;
  match.outcome = 'manual';
  match.status = 'result-pending';
  tournament.locked = true;
  return match;
}

function gameResults(scores, format, completedAt) {
  check(Array.isArray(scores) && scores.length >= gamesNeeded(format) && scores.length <= format.bestOf,
    'Enter the required number of game scores.');
  const tally = [0, 0];
  return scores.map((score, index) => {
    check(isWinningScore(score, format.target), `Game ${index + 1} needs a legal final score.`);
    const winner = score[0] > score[1] ? 0 : 1;
    const clinched = ++tally[winner] === gamesNeeded(format);
    check(clinched === (index === scores.length - 1), 'Enter games only through the match-winning game.');
    return { score: [...score], winner, game: null, completedAt };
  });
}

function forfeit(tournament, match, action, at) {
  check(['ready', 'in-progress', 'paused', 'game-complete', 'between-games'].includes(match.status),
    'A forfeit can only be recorded for an eligible match.');
  check(sideIndex(action.winner), 'Select the team awarded the match.');
  if (match.status === 'ready') assertAvailable(tournament, match, null);
  const reason = action.reason ? cleanName(action.reason, 'forfeit reason', 300) : 'Organizer ruling';
  const score = [0, 0];
  score[action.winner] = match.format.target;
  match.audit.push({ type: 'forfeit', at, reason, previousGames: match.games, previousGame: match.game });
  match.games = gameResults(Array.from({ length: gamesNeeded(match.format) }, () => score), match.format, at);
  match.tally = gameTally(match.games);
  match.game = null;
  match.deadline = null;
  match.winner = match.teams[action.winner];
  match.outcome = 'forfeit';
  match.status = 'result-pending';
  tournament.locked = true;
}

export function correctionImpact(tournament, id) {
  const affected = [];
  const sources = new Set([id]);
  for (const match of tournament.matches) {
    if (match.sources.some(source => sources.has(source.match))) {
      sources.add(match.id);
      if (match.status !== 'bye') affected.push(match);
    }
  }
  return affected;
}

export function correctResult(tournament, id) {
  const match = getMatch(tournament, id);
  check(['completed', 'forfeited', 'result-pending'].includes(match.status), 'There is no result to reopen.');
  const blocked = correctionImpact(tournament, id).find(item => !['ready', 'pending'].includes(item.status) || item.audit.length);
  check(!blocked, blocked && `${matchTitle(tournament, blocked)} already has play or result history. Resolve it with the organizer before changing this result.`);
  const audit = [...match.audit, {
    type: 'result-reopened', at: Date.now(), winner: match.winner, court: match.court,
    games: match.games, outcome: match.outcome, completedAt: match.completedAt,
  }];
  Object.assign(match, matchRecord(match.number, match.round, match.label, match.format, match.sources), { id, audit });
  updateBracket(tournament);
  return match;
}

const SCENARIOS = ['free', 'rotation', 'side-out', 'parity', 'deuce', 'best-of-three', 'mock'];

function markPractice(tournament, scenario) {
  tournament.practice = true;
  tournament.scenario = scenario;
  for (const match of tournament.matches) {
    match.id = 'p' + match.id;
    match.sources = match.sources.map(source => 'match' in source ? { ...source, match: 'p' + source.match } : source);
  }
  return tournament;
}

export function createPractice(scenario = 'free') {
  check(SCENARIOS.includes(scenario), 'Unknown practice scenario.');
  const config = sampleConfig();
  if (scenario !== 'mock') {
    config.name = 'Practice court';
    config.teams = config.teams.slice(0, 2);
    config.formats = [scenario === 'best-of-three' ? SERIES : SINGLE];
  } else {
    config.name = 'Mock tournament';
  }
  const tournament = markPractice(createTournament(config), scenario);
  if (scenario === 'mock') return tournament;
  const id = tournament.matches[0].id;
  const rightPlayers = tournament.teams.map(team => team.players[0].id);
  setupMatch(tournament, id, { servingTeam: 0, rightPlayers });
  const action = (type, winner) => dispatchMatch(tournament, id, { type, winner });
  if (scenario === 'side-out') {
    action('rally', 1);
    action('rally', 0);
  }
  if (scenario === 'parity') action('rally', 0);
  if (scenario === 'deuce') {
    for (let team = 0; team < 2; team++) {
      for (let points = 1; points <= 10; points++) {
        action('rally', team);
        if (team === 0 && points === 6) action('change-ends');
      }
      if (team === 0) action('rally', 1);
    }
  }
  return tournament;
}

function validateStoredGame(game, players, format) {
  check(game && same(game.players, players) && same(game.format, format), 'Game participants or format do not match.');
  check(Array.isArray(game.events) && Array.isArray(game.redo), 'Invalid game history.');
  for (const event of [...game.events, ...game.redo]) {
    check(event && timestamp(event.at) && same(event, eventFor(event, event.at)), 'Invalid scoring event.');
  }
  const rebuilt = replayGame(game, game.events);
  rebuilt.redo = game.redo;
  check(same(game, rebuilt), 'The saved score and service state do not match the rally history.');
  for (const event of [...game.redo].reverse()) applyGameEvent(rebuilt, event);
}

function validateGameResults(games, players, format) {
  check(Array.isArray(games) && games.length <= format.bestOf, 'Invalid game results.');
  let previous = null;
  const tally = [0, 0];
  for (const [index, result] of games.entries()) {
    check(result && timestamp(result.completedAt) && isWinningScore(result.score, format.target) &&
      result.winner === (result.score[0] > result.score[1] ? 0 : 1), 'Invalid final game score.');
    if (result.game !== null) {
      validateStoredGame(result.game, players, format);
      check(result.game.number === index + 1 && result.game.winner === result.winner &&
        same(result.game.score, result.score), 'Game result does not match its history.');
      if (previous) validateGameTransition(previous, result.game);
    }
    previous = result.game;
    check(tally.every(wins => wins < gamesNeeded(format)), 'A game was recorded after the match ended.');
    tally[result.winner]++;
  }
  return tally;
}

function validateGameTransition(previous, current) {
  check(current.initialServingTeam === 1 - previous.initialServingTeam &&
    same(current.initialEnds, [...previous.ends].reverse()), 'Invalid starting service or ends for the next game.');
}

function validateAudit(match, players) {
  check(Array.isArray(match.audit), 'Invalid match audit.');
  for (const record of match.audit) {
    check(record && timestamp(record.at), 'Invalid audit timestamp.');
    switch (record.type) {
      case 'rally-correction':
        check(Number.isInteger(record.game) && record.game >= 1 && record.game <= match.format.bestOf &&
          Number.isInteger(record.from) && record.from >= 0 &&
          [record.before, record.after].every(list => Array.isArray(list) && list.every(sideIndex)),
        'Invalid rally correction record.');
        break;
      case 'forfeit':
        cleanName(record.reason, 'forfeit reason', 300);
        validateGameResults(record.previousGames, players, match.format);
        if (record.previousGame !== null) validateStoredGame(record.previousGame, players, match.format);
        break;
      case 'result-reopened':
        check(match.teams.includes(record.winner) && record.winner !== null &&
          ['scored', 'manual', 'forfeit'].includes(record.outcome) &&
          (record.completedAt === null || timestamp(record.completedAt)), 'Invalid reopened result history.');
        if (record.court !== null) cleanName(record.court, 'court name', 40);
        validateGameResults(record.games, players, match.format);
        break;
      case 'pause':
      case 'resume':
        break;
      default:
        throw new Error('Invalid match audit action.');
    }
  }
}

function validateStoredMatch(tournament, match, expected) {
  check(match && ['id', 'number', 'round', 'label', 'format', 'sources'].every(key => same(match[key], expected[key])),
    'The bracket structure does not match the tournament.');
  const teams = match.sources.map(source => sourceTeam(source, tournament.matches));
  check(same(teams, match.teams), 'A match contains incorrect advancing teams.');
  const unplayed = ['ready', 'pending', 'bye'].includes(match.status);
  if (expected.status === 'bye') {
    check(match.status === 'bye' && match.winner === (teams.find(Boolean) ?? null), 'Invalid automatic bye.');
  } else {
    const expectedStatus = teams.every(Boolean) ? 'ready' : 'pending';
    check(match.status === expectedStatus || (expectedStatus === 'ready' &&
      [...IN_PLAY, 'completed', 'forfeited'].includes(match.status)), 'Invalid match status or participants.');
  }
  if (match.court !== null) cleanName(match.court, 'court name', 40);
  check(match.startedAt === null || timestamp(match.startedAt), 'Invalid start timestamp.');
  check(match.completedAt === null || timestamp(match.completedAt), 'Invalid completion timestamp.');
  const result = ['result-pending', 'completed', 'forfeited'].includes(match.status);
  const hasGame = ['in-progress', 'paused', 'game-complete'].includes(match.status);
  const players = teams.every(Boolean) ? playerPairs(tournament, match) : null;
  const tally = validateGameResults(match.games, players, match.format);
  check(same(match.tally, tally), 'Invalid match game tally.');
  const clinched = tally.findIndex(wins => wins === gamesNeeded(match.format));
  if (result) {
    check(clinched !== -1 && match.winner === match.teams[clinched] &&
      ['scored', 'manual', 'forfeit'].includes(match.outcome), 'Invalid match winner.');
    check(match.status === 'result-pending' ? match.completedAt === null :
      timestamp(match.completedAt) && (match.status === 'forfeited') === (match.outcome === 'forfeit'),
    'Result confirmation is inconsistent.');
    check(match.games.every(game => (game.game !== null) === (match.outcome === 'scored')),
      'Result source does not match the recorded games.');
    if (match.outcome === 'forfeit') {
      const score = [0, 0];
      score[clinched] = match.format.target;
      check(match.games.every(game => same(game.score, score)), 'Invalid forfeit score.');
    }
  } else {
    check(clinched === -1 && match.outcome === null && match.completedAt === null &&
      (match.status === 'bye' || match.winner === null), 'Unexpected match result.');
    check(match.games.every(game => game.game !== null), 'A live match needs game history.');
  }
  if (unplayed) {
    check(match.startedAt === null && match.court === null && match.games.length === 0, 'Unplayed match contains activity.');
  }
  if (hasGame) {
    validateStoredGame(match.game, players, match.format);
    check(match.game.number === match.games.length + 1 &&
      (match.game.winner !== null) === (match.status === 'game-complete'), 'Current game status is inconsistent.');
    if (match.games.length) validateGameTransition(match.games.at(-1).game, match.game);
  } else {
    check(match.game === null, 'Unexpected active game.');
  }
  if (match.status === 'between-games') {
    check(match.games.length > 0 && match.deadline === match.games.at(-1).completedAt + 120_000, 'Invalid game interval.');
  } else {
    check(match.deadline === null, 'Unexpected game interval.');
  }
  if (hasGame || match.status === 'between-games' || match.outcome === 'scored') {
    check(timestamp(match.startedAt), 'Live play is missing its start time.');
  }
  if (IN_PLAY.includes(match.status) && match.outcome !== 'manual') {
    assertAvailable(tournament, match, match.court);
  }
  validateAudit(match, players);
  return !unplayed || match.audit.length > 0;
}

// Validate the entire imported graph and replay its scoring events before the
// repository can replace local data. Null still means no active tournament.
export function validateTournament(tournament) {
  check(tournament && typeof tournament.locked === 'boolean' && typeof tournament.thirdPlace === 'boolean' &&
    typeof tournament.practice === 'boolean', 'Invalid tournament data.');
  check(tournament.practice ? SCENARIOS.includes(tournament.scenario) : tournament.scenario === null,
    'Invalid practice record.');
  const rebuilt = createTournament({ ...tournament, randomize: false });
  // Older saves assigned byes in bracket order. Validate their original draw in full.
  if (rebuilt.byeRound === 'opening' && rebuilt.matches.some((match, index) => match.round === 0 &&
    !same(match.sources, tournament.matches?.[index]?.sources))) {
    rebuilt.matches = bracketMatches(rebuilt.teams, rebuilt.formats, rebuilt.thirdPlace, rebuilt.thirdPlaceFormat,
      { legacyByes: true });
  }
  if (tournament.practice) markPractice(rebuilt, tournament.scenario);
  check(['id', 'name', 'date', 'teams', 'courts', 'formats', 'thirdPlaceFormat'].every(key => same(tournament[key], rebuilt[key])),
    'Invalid tournament configuration.');
  check(Array.isArray(tournament.matches) && tournament.matches.length === rebuilt.matches.length &&
    tournament.matches.every((match, index) => match?.id === rebuilt.matches[index].id), 'Invalid bracket match list.');
  let played = false;
  for (const [index, match] of tournament.matches.entries()) {
    played = validateStoredMatch(tournament, match, rebuilt.matches[index]) || played;
  }
  check(!played || tournament.locked, 'A tournament with play history must be locked.');
  return true;
}
