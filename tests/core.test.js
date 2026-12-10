import assert from 'node:assert/strict';
import test from 'node:test';
import {
  correctResult, correctionImpact, createGame, createPractice, createTournament, dispatchMatch,
  getMatch, getService, isWinningScore, manualResult, matchDisplayNumber, placeholderTeams, sampleConfig,
  setupMatch, tournamentProgress, validateCourts, validateTournament,
} from '../js/core.js';

function fixture({ count = 2, bestOf = 1, target = 11, thirdPlace = false, courts = [] } = {}) {
  const depth = Math.ceil(Math.log2(count));
  return createTournament({
    ...sampleConfig(), courts, teams: placeholderTeams(count), thirdPlace,
    formats: Array.from({ length: depth }, () => ({ bestOf, target })),
  });
}

function players(tournament, match) {
  return match.teams.map(id => tournament.teams.find(team => team.id === id).players.map(player => player.id));
}

function start(tournament, id = 'm1', options = {}) {
  const match = getMatch(tournament, id);
  const pairs = players(tournament, match);
  return setupMatch(tournament, id, {
    rightPlayers: pairs.map(pair => pair[0]), servingTeam: 0, ...options,
  });
}

function act(tournament, type, extra = {}, id = 'm1') {
  return dispatchMatch(tournament, tournament.practice && id.startsWith('m') ? 'p' + id : id, { type, ...extra });
}

function rally(tournament, winner, id = 'm1') {
  return act(tournament, 'rally', { winner }, id);
}

function scorePoints(tournament, winner, number, id = 'm1') {
  const match = getMatch(tournament, id);
  for (let points = 0; points < number; points++) {
    rally(tournament, winner, id);
    if (match.game?.break === 'change-ends') act(tournament, 'change-ends', {}, id);
  }
}

function completeLiveGame(tournament, winner, id = 'm1') {
  const match = getMatch(tournament, id);
  while (match.game.servingTeam !== winner) rally(tournament, winner, id);
  scorePoints(tournament, winner, match.format.target, id);
  assert.equal(match.status, 'game-complete');
  act(tournament, 'confirm-game', {}, id);
}

function next(tournament, id = 'm1') {
  const match = getMatch(tournament, id);
  return act(tournament, 'next-game', { rightPlayers: players(tournament, match).map(pair => pair[1]) }, id);
}

function confirmManual(tournament, id, result) {
  const match = getMatch(tournament, id);
  const scores = result ?? Array.from({ length: (match.format.bestOf + 1) / 2 }, () => [match.format.target, 0]);
  manualResult(tournament, id, scores);
  assert.equal(match.status, 'result-pending');
  return act(tournament, 'confirm-match', {}, id);
}

test('opening 0-0-2, actual server and diagonal receiver from either starting end', () => {
  const tournament = fixture();
  const all = players(tournament, tournament.matches[0]);
  const match = start(tournament, 'm1', {
    servingTeam: 1, ends: [1, 0], rightPlayers: [all[0][1], all[1][0]],
  });
  const { game } = match;
  assert.deepEqual(game.ends, [1, 0]);
  assert.equal(game.opening, true);
  assert.deepEqual(getService(game), {
    call: '0-0-2', callParts: [0, 0, 2], server: all[1][0], receiver: all[0][1], side: 'right',
    servingTeam: 1, serverNumber: 2, positions: [[all[0][1], all[0][0]], all[1]],
  });
  rally(tournament, 0);
  assert.equal(game.opening, false);
  assert.equal(getService(game).call, '0-0-1');
  assert.equal(game.server, all[0][1]);
});

test('points keep server and switch designated sides only for serving partners', () => {
  const tournament = fixture();
  const { game } = start(tournament);
  const [[a1, a2], [b1, b2]] = game.players;
  rally(tournament, 0);
  assert.deepEqual(game.score, [1, 0]);
  assert.deepEqual(getService(game).positions, [[a2, a1], [b1, b2]]);
  assert.equal(getService(game).side, 'left');
  assert.equal(getService(game).receiver, b2);
  rally(tournament, 0);
  assert.deepEqual(getService(game).positions, [[a1, a2], [b1, b2]]);
  assert.equal(game.server, a1);
  assert.equal(getService(game).receiver, b1);
});

test('first server transfers to the partner, second server side-outs to right player at odd score', () => {
  const tournament = fixture();
  const { game } = start(tournament);
  const [[a1, a2], [b1, b2]] = game.players;
  [0, 1, 1, 0].forEach(winner => rally(tournament, winner));
  assert.equal(game.serverNumber, 2);
  assert.equal(game.server, b2);
  assert.equal(getService(game).side, 'right');
  assert.equal(getService(game).receiver, a2);
  rally(tournament, 0);
  assert.equal(game.serverNumber, 1);
  assert.equal(game.server, a2);
  assert.equal(getService(game).side, 'right');
  assert.equal(getService(game).receiver, b2);
  assert.equal(getService(game).positions[0][1], a1);
});

test('announcement reads serving team score first, scoreboard stays fixed', () => {
  const tournament = fixture();
  const { game } = start(tournament);
  scorePoints(tournament, 0, 5);
  rally(tournament, 1);
  scorePoints(tournament, 1, 3);
  assert.deepEqual(game.score, [5, 3]);
  assert.equal(getService(game).call, '3-5-1');
});

test('10–10 and 11–10 remain active, 12–10 is the winning rally', () => {
  const tournament = createPractice('deuce');
  const match = tournament.matches[0];
  assert.deepEqual(match.game.score, [10, 10]);
  rally(tournament, 1);
  assert.deepEqual(match.game.score, [10, 11]);
  assert.equal(match.status, 'in-progress');
  rally(tournament, 1);
  assert.deepEqual(match.game.score, [10, 12]);
  assert.equal(match.status, 'game-complete');
  assert.throws(() => rally(tournament, 0), /Start or resume/);
  act(tournament, 'undo');
  assert.equal(match.status, 'in-progress');
  assert.deepEqual(match.game.score, [10, 11]);
  act(tournament, 'redo');
  assert.equal(match.status, 'game-complete');
  assert.deepEqual(match.game.score, [10, 12]);
});

test('extended deuce can legally finish 21–19 in a game to 11', () => {
  const tournament = createPractice('deuce');
  const { game } = tournament.matches[0];
  for (let points = 10; points < 19; points++) {
    const server = game.servingTeam;
    [server, 1 - server, 1 - server, 1 - server].forEach(winner => rally(tournament, winner));
  }
  assert.deepEqual(game.score, [19, 19]);
  rally(tournament, game.servingTeam);
  rally(tournament, game.servingTeam);
  assert.deepEqual(game.score.toSorted((a, b) => b - a), [21, 19]);
  assert.notEqual(game.winner, null);
});

test('undo and redo restore complete point, server transfer, and side-out state', () => {
  const tournament = fixture();
  const match = start(tournament);
  for (const winner of [0, 1, 0, 0]) {
    const before = structuredClone(match.game);
    rally(tournament, winner);
    const after = structuredClone(match.game);
    act(tournament, 'undo');
    assert.deepEqual({ ...match.game, redo: [] }, before);
    act(tournament, 'redo');
    assert.deepEqual(match.game, after);
  }
  act(tournament, 'undo');
  rally(tournament, 1);
  assert.deepEqual(match.game.redo, []);
  assert.throws(() => act(tournament, 'redo'), /no scoring action/);
});

test('end change holds play and moves physical ends with same server and receiver', () => {
  const tournament = fixture();
  const match = start(tournament);
  scorePoints(tournament, 0, 5);
  act(tournament, 'rally', { winner: 0, now: 20_000 });
  const pending = structuredClone(match.game);
  assert.equal(pending.break, 'change-ends');
  assert.equal(pending.deadline, 80_000);
  assert.throws(() => rally(tournament, 0), /Complete the break/);
  act(tournament, 'change-ends');
  assert.deepEqual(match.game.ends, [1, 0]);
  assert.deepEqual(getService(match.game), getService(pending));
  act(tournament, 'undo');
  assert.deepEqual({ ...match.game, redo: [] }, pending);
  act(tournament, 'redo');
  assert.deepEqual(match.game.ends, [1, 0]);
  assert.equal(match.game.break, null);
});

test('single game changes ends at eight for 15 and eleven for 21', () => {
  for (const [target, halfway] of [[15, 8], [21, 11]]) {
    const tournament = fixture({ target });
    const match = start(tournament);
    scorePoints(tournament, 0, halfway - 1);
    assert.equal(match.game.break, null);
    rally(tournament, 0);
    assert.equal(match.game.break, 'change-ends');
  }
});

test('timeouts count per team, persist, and block scoring until acknowledged', () => {
  const tournament = fixture();
  const match = start(tournament);
  for (const now of [100_000, 170_000]) {
    const service = getService(match.game);
    act(tournament, 'timeout', { team: 1, now });
    assert.equal(match.game.deadline, now + 60_000);
    assert.throws(() => rally(tournament, 0), /Complete the break/);
    assert.equal(validateTournament(JSON.parse(JSON.stringify(tournament))), true);
    act(tournament, 'end-timeout', { now: now + 60_000 });
    assert.deepEqual(getService(match.game), service);
  }
  assert.deepEqual(match.game.timeoutUsed, [0, 2]);
  assert.throws(() => act(tournament, 'timeout', { team: 1 }), /used its timeouts/);
  assert.equal(act(tournament, 'timeout', { team: 0 }).game.break, 'timeout');
});

test('invalid input is rejected without changing game state', () => {
  const tournament = fixture();
  assert.throws(() => setupMatch(tournament, 'm1', { servingTeam: 0, rightPlayers: ['p1', 'p2'] }), /starting player/);
  const match = start(tournament);
  const before = structuredClone(match);
  assert.throws(() => rally(tournament, 2), /Select the team/);
  assert.throws(() => act(tournament, 'confirm-game'), /Complete the game/);
  assert.throws(() => act(tournament, 'confirm-match'), /finished match/);
  assert.throws(() => act(tournament, 'change-ends'), /no court-end change/);
  assert.deepEqual(match, before);
  assert.throws(() => createGame({
    players: [['p1', 'p2'], ['p3', 'p4']], rightPlayers: ['p1', 'p3'],
    servingTeam: 1, ends: [1, 1], format: { bestOf: 1, target: 11 },
  }), /starting end/);
});

test('randomized legal rallies maintain service and scoring invariants', () => {
  let state = 12345678;
  const random = () => { state = (state * 1664525 + 1013904223) >>> 0; return state >>> 31; };
  for (let trial = 0; trial < 50; trial++) {
    const tournament = fixture();
    const match = start(tournament, 'm1', { servingTeam: random() });
    let rallies = 0;
    while (match.status === 'in-progress' && rallies++ < 2000) {
      const { game } = match;
      const old = structuredClone(game.score);
      const oldService = getService(game);
      const winner = random();
      rally(tournament, winner);
      const service = getService(game);
      assert.ok(game.players[service.servingTeam].includes(service.server));
      assert.ok(game.players[1 - service.servingTeam].includes(service.receiver));
      assert.equal(service.callParts[0], game.score[service.servingTeam]);
      assert.equal(service.callParts[1], game.score[1 - service.servingTeam]);
      assert.deepEqual(game.score, old.map((points, team) => points + Number(team === winner && team === oldService.servingTeam)));
      if (winner === oldService.servingTeam) assert.equal(service.server, oldService.server);
      if (game.break === 'change-ends') act(tournament, 'change-ends');
    }
    assert.equal(match.status, 'game-complete');
    assert.equal(validateTournament(tournament), true);
  }
});

test('single match advances only once after separate game and match confirmations', () => {
  const tournament = fixture({ count: 4 });
  const match = start(tournament);
  scorePoints(tournament, 0, 11);
  assert.equal(match.status, 'game-complete');
  assert.equal(getMatch(tournament, 'm3').teams[0], null);
  act(tournament, 'confirm-game');
  assert.deepEqual(match.tally, [1, 0]);
  assert.equal(match.status, 'result-pending');
  assert.equal(getMatch(tournament, 'm3').teams[0], null);
  act(tournament, 'confirm-match');
  assert.equal(getMatch(tournament, 'm3').teams[0], match.winner);
  assert.equal(tournamentProgress(tournament).completed, 1);
  assert.throws(() => act(tournament, 'confirm-match'), /finished match/);
  assert.equal(validateTournament(tournament), true);
});

test('best-of-three sweep alternates initial service and ends, resets scores and timeouts', () => {
  const tournament = fixture({ bestOf: 3 });
  const match = start(tournament);
  const original = structuredClone(match.game);
  act(tournament, 'timeout', { team: 0 });
  act(tournament, 'end-timeout');
  scorePoints(tournament, 0, 6);
  assert.equal(match.game.break, null);
  scorePoints(tournament, 0, 5);
  act(tournament, 'confirm-game', { now: 500_000 });
  assert.equal(match.status, 'between-games');
  assert.equal(match.deadline, 620_000);
  assert.equal(validateTournament(tournament), true);
  next(tournament);
  assert.deepEqual(match.game.score, [0, 0]);
  assert.deepEqual(match.game.timeoutUsed, [0, 0]);
  assert.deepEqual(match.game.ends, [...original.ends].reverse());
  assert.equal(match.game.initialServingTeam, 1);
  assert.equal(match.game.server, original.players[1][1]);
  assert.equal(getService(match.game).call, '0-0-2');
  completeLiveGame(tournament, 0);
  assert.equal(match.status, 'result-pending');
  assert.deepEqual(match.tally, [2, 0]);
  assert.equal(validateTournament(tournament), true);
});

test('best-of-three 2–1 records three games and changes ends in the decider', () => {
  const tournament = fixture({ bestOf: 3 });
  const match = start(tournament);
  completeLiveGame(tournament, 0);
  next(tournament);
  completeLiveGame(tournament, 1);
  next(tournament);
  scorePoints(tournament, 0, 5);
  rally(tournament, 0);
  assert.equal(match.game.number, 3);
  assert.equal(match.game.break, 'change-ends');
  act(tournament, 'change-ends');
  scorePoints(tournament, 0, 5);
  act(tournament, 'confirm-game');
  act(tournament, 'confirm-match');
  assert.deepEqual(match.tally, [2, 1]);
  assert.equal(tournamentProgress(tournament).champion, match.teams[0]);
  assert.equal(validateTournament(tournament), true);
});

test('parallel courts preserve independent matches and paused state', () => {
  const tournament = fixture({ count: 4, courts: ['Center', 'West'] });
  const first = start(tournament, 'm1', { court: 'Center' });
  assert.throws(() => start(tournament, 'm2', { court: 'Center' }), /occupied/);
  const second = start(tournament, 'm2', { court: 'West' });
  rally(tournament, 0, 'm2');
  assert.deepEqual(first.game.score, [0, 0]);
  assert.deepEqual(second.game.score, [1, 0]);
  const service = getService(second.game);
  act(tournament, 'pause', {}, 'm2');
  assert.throws(() => rally(tournament, 0, 'm2'), /resume/);
  const reloaded = JSON.parse(JSON.stringify(tournament));
  assert.equal(validateTournament(reloaded), true);
  const resumed = act(reloaded, 'resume', {}, 'm2');
  assert.deepEqual(getService(resumed.game), service);
  assert.equal(resumed.court, 'West');
});

test('forfeit records target-to-zero and retains the pre-ruling game in history', () => {
  const tournament = fixture({ bestOf: 3 });
  const match = start(tournament);
  rally(tournament, 0);
  act(tournament, 'forfeit', { winner: 1, reason: 'Organizer decision' });
  assert.equal(match.status, 'result-pending');
  assert.deepEqual(match.games.map(game => game.score), [[0, 11], [0, 11]]);
  assert.deepEqual(match.audit.at(-1).previousGame.score, [1, 0]);
  act(tournament, 'confirm-match');
  assert.equal(match.status, 'forfeited');
  assert.equal(match.winner, match.teams[1]);
  assert.equal(validateTournament(tournament), true);
});

test('rally correction replays service state, records old and new outcomes, and clears redo', () => {
  const tournament = fixture();
  const match = start(tournament);
  [0, 1, 0].forEach(winner => rally(tournament, winner));
  act(tournament, 'undo');
  act(tournament, 'correct-rallies', { index: 0, winners: [1, 1] });
  assert.deepEqual(match.game.score, [0, 1]);
  assert.equal(match.game.servingTeam, 1);
  assert.deepEqual(match.game.redo, []);
  assert.deepEqual(match.audit.at(-1).before, [0, 1]);
  assert.deepEqual(match.audit.at(-1).after, [1, 1]);
  assert.equal(validateTournament(tournament), true);
});

test('rally correction preserves recorded breaks when the corrected sequence allows them', () => {
  const tournament = fixture();
  const match = start(tournament);
  rally(tournament, 0);
  act(tournament, 'timeout', { team: 1 });
  act(tournament, 'end-timeout');
  const before = structuredClone(match.game);
  act(tournament, 'correct-rallies', { index: 0, winners: [0] });
  assert.deepEqual(match.game, before);
  assert.throws(() => act(tournament, 'correct-rallies', { index: 0, winners: [] }), /recorded break/);
  assert.deepEqual(match.game, before);
});

test('14-team bracket gives the opening byes to seeds 1 and 2', () => {
  const tournament = createTournament(sampleConfig());
  assert.equal(tournament.matches.length, 15);
  const order = tournament.matches.slice(0, 8).map(match =>
    match.teams.map(id => tournament.teams.find(team => team.id === id)?.name ?? null));
  assert.deepEqual(order, [
    ['Team A', null], ['Team C', 'Team D'], ['Team E', 'Team F'], ['Team G', 'Team H'],
    ['Team I', 'Team J'], ['Team K', 'Team L'], ['Team M', 'Team N'], [null, 'Team B'],
  ]);
  assert.deepEqual(tournament.matches.map(match => match.format.bestOf), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 3, 3, 3]);
  assert.equal(getMatch(tournament, 'm9').teams[0], tournament.teams[0].id);
  assert.equal(getMatch(tournament, 'm12').teams[1], tournament.teams[1].id);
  assert.deepEqual(tournamentProgress(tournament), { completed: 0, total: 13, remaining: 13, champion: null });
  assert.throws(() => setupMatch(tournament, 'm9', {}), /Both teams/);
});

test('every 2–64 team bracket has the correct slot/bye count and progresses to a champion', () => {
  for (let count = 2; count <= 64; count++) {
    const tournament = fixture({ count });
    const bracketSize = 2 ** Math.ceil(Math.log2(count));
    assert.equal(tournament.matches.length, bracketSize - 1);
    const byeSeeds = tournament.matches.filter(match => match.status === 'bye').map(match => match.winner);
    assert.deepEqual(byeSeeds, tournament.teams.slice(0, bracketSize - count).map(team => team.id));
    for (const match of tournament.matches) if (match.status === 'ready') confirmManual(tournament, match.id);
    assert.equal(tournamentProgress(tournament).completed, count - 1);
    assert.equal(tournamentProgress(tournament).champion, tournament.teams[0].id);
    assert.equal(validateTournament(tournament), true);
  }
});

test('quarterfinal byes work for every eligible field and preserve consecutive match numbers', () => {
  for (let count = 9; count <= 14; count++) {
    const tournament = createTournament({ ...sampleConfig(), teams: placeholderTeams(count), byeRound: 'quarterfinal' });
    const opening = tournament.matches.filter(match => match.round === 0);
    const quarters = tournament.matches.filter(match => match.label === 'Quarterfinal');
    const byes = quarters.filter(match => match.status === 'bye');
    const seeds = opening.flatMap(match => match.teams.filter(Boolean)).sort();
    assert.deepEqual(seeds, tournament.teams.map(team => team.id).sort());
    assert.equal(opening.filter(match => match.status === 'ready').length, Math.floor(count / 2));
    assert.equal(byes.length, 8 - Math.ceil(count / 2));
    assert.ok(byes.every(match => match.winner === null));
    assert.deepEqual(opening.filter(match => match.status === 'bye').map(match => match.winner),
      count % 2 ? [tournament.teams[0].id] : []);
    const feeders = byes.map(match => getMatch(tournament, match.sources.find(source => source.match).match));
    const firstByeSeed = count % 2;
    for (const [index, feeder] of feeders.entries()) {
      assert.equal(feeder.status, 'ready');
      assert.deepEqual(feeder.teams, [tournament.teams[firstByeSeed + index].id, tournament.teams.at(-1 - index).id]);
    }
    assert.equal(validateTournament(JSON.parse(JSON.stringify(tournament))), true);
    for (const match of tournament.matches) if (match.status === 'ready') confirmManual(tournament, match.id);
    assert.equal(tournamentProgress(tournament).completed, count - 1);
    assert.ok(tournamentProgress(tournament).champion);
    assert.deepEqual(tournament.matches.filter(match => match.status !== 'bye').map(match => matchDisplayNumber(tournament, match)),
      Array.from({ length: count - 1 }, (_, index) => index + 1));
    assert.equal(validateTournament(JSON.parse(JSON.stringify(tournament))), true);
  }
  for (const count of [8, 15, 16, 17]) {
    assert.throws(() => createTournament({ ...sampleConfig(), teams: placeholderTeams(count), byeRound: 'quarterfinal' }),
      /available for 9–14 teams/);
  }
});

test('reopening a Round 1 result updates a quarterfinal bye and its semifinal', () => {
  const tournament = createTournament({ ...sampleConfig(), teams: placeholderTeams(12), byeRound: 'quarterfinal' });
  const bye = tournament.matches.find(match => match.label === 'Quarterfinal' && match.status === 'bye');
  const opening = getMatch(tournament, bye.sources.find(source => source.match).match);
  const [semifinal] = correctionImpact(tournament, opening.id);
  assert.equal(semifinal.label, 'Semifinal');
  confirmManual(tournament, opening.id);
  assert.equal(bye.winner, opening.teams[0]);
  assert.ok(semifinal.teams.includes(opening.teams[0]));
  correctResult(tournament, opening.id);
  assert.equal(bye.winner, null);
  assert.ok(!semifinal.teams.includes(opening.teams[0]));
  confirmManual(tournament, opening.id, [[0, 11]]);
  assert.equal(bye.winner, opening.teams[1]);
  assert.ok(semifinal.teams.includes(opening.teams[1]));
  const restored = JSON.parse(JSON.stringify(tournament));
  assert.equal(validateTournament(restored), true);
  getMatch(restored, bye.id).winner = opening.teams[0];
  assert.throws(() => validateTournament(restored), /Invalid automatic bye/);
});

test('restores a played draw with the original bye placements', () => {
  const tournament = createTournament(sampleConfig());
  const opening = [
    ['t1', null], ['t2', 't3'], ['t4', 't5'], ['t6', 't7'],
    ['t8', 't9'], ['t10', 't11'], ['t12', 't13'], [null, 't14'],
  ];
  for (const [index, teams] of opening.entries()) {
    const match = tournament.matches[index];
    match.sources = teams.map(team => ({ team }));
    match.teams = teams;
    if (match.status === 'bye') match.winner = teams.find(Boolean);
  }
  getMatch(tournament, 'm12').teams[1] = 't14';
  confirmManual(tournament, 'm2');
  const restored = JSON.parse(JSON.stringify(tournament));
  delete restored.byeRound;
  assert.equal(validateTournament(restored), true);
  assert.deepEqual(getMatch(restored, 'm9').teams, ['t1', 't2']);
  assert.deepEqual(getMatch(restored, 'm12').teams, [null, 't14']);
  getMatch(restored, 'm8').winner = 't13';
  assert.throws(() => validateTournament(restored), /Invalid automatic bye/);
});

test('fourteen-team third-place option advances both semifinal losers', () => {
  const tournament = createTournament({ ...sampleConfig(), thirdPlace: true });
  assert.equal(tournamentProgress(tournament).total, 14);
  for (const match of tournament.matches) {
    if (match.status === 'ready' && match.label !== 'Third place') confirmManual(tournament, match.id);
  }
  const medals = getMatch(tournament, 'm16');
  const semifinalLosers = ['m13', 'm14'].map(id => getMatch(tournament, id).teams[1]);
  assert.equal(medals.status, 'ready');
  assert.deepEqual(medals.teams, semifinalLosers);
  confirmManual(tournament, 'm16');
  assert.equal(tournamentProgress(tournament).remaining, 0);
  assert.equal(validateTournament(tournament), true);
});

test('safe result correction withdraws a winner and refuses when a dependent began', () => {
  const tournament = fixture({ count: 4 });
  confirmManual(tournament, 'm1');
  const originalWinner = getMatch(tournament, 'm1').winner;
  assert.deepEqual(correctionImpact(tournament, 'm1').map(match => match.id), ['m3']);
  const reopened = correctResult(tournament, 'm1');
  assert.equal(reopened.status, 'ready');
  assert.equal(reopened.audit.at(-1).winner, originalWinner);
  assert.equal(getMatch(tournament, 'm3').teams[0], null);
  confirmManual(tournament, 'm1', [[0, 11]]);
  assert.equal(getMatch(tournament, 'm3').teams[0], reopened.teams[1]);
  confirmManual(tournament, 'm2');
  start(tournament, 'm3');
  const before = structuredClone(tournament);
  assert.throws(() => correctResult(tournament, 'm1'), /already has play/);
  assert.deepEqual(tournament, before);
  assert.equal(validateTournament(tournament), true);
});

test('manual entry rejects illegal score or extra games after clinching', () => {
  const tournament = fixture({ bestOf: 3 });
  for (const score of [[11, 10], [12, 9], [10, 8], [-1, 11], [11, 2.5]]) {
    assert.equal(isWinningScore(score, 11), false);
    assert.throws(() => manualResult(tournament, 'm1', [score, [11, 0]]), /legal final score/);
  }
  assert.throws(() => manualResult(tournament, 'm1', [[11, 0], [11, 0], [0, 11]]), /match-winning game/);
  assert.throws(() => manualResult(tournament, 'm1', [[11, 0], [0, 11]]), /match-winning game/);
  assert.equal(manualResult(tournament, 'm1', [[11, 5], [19, 21], [12, 10]]).status, 'result-pending');
  assert.equal(validateTournament(tournament), true);
});

test('backup validation rejects changed identity, score, duplicate court, event, and bracket records', () => {
  const tournament = fixture({ count: 4, courts: ['A', 'B'] });
  start(tournament, 'm1', { court: 'A' });
  start(tournament, 'm2', { court: 'B' });
  rally(tournament, 0);
  const changes = [
    copy => { copy.matches[0].game.score[0] = 7; },
    copy => { copy.matches[0].game.server = 'invented'; },
    copy => { copy.matches[0].game.events[0].winner = 3; },
    copy => { copy.matches[1].court = 'A'; },
    copy => { copy.matches[2].sources[0].match = 'm3'; },
    copy => { copy.matches[2].teams[0] = 't1'; },
    copy => { copy.teams[0].players[0].id = copy.teams[0].players[1].id; },
    copy => { copy.locked = false; },
  ];
  for (const mutate of changes) {
    const copy = structuredClone(tournament);
    mutate(copy);
    assert.throws(() => validateTournament(copy));
  }
  assert.equal(validateTournament(tournament), true);
  assert.throws(() => validateCourts(['Same', 'same']), /distinct/);
});

test('practice scenarios validate and a complete mock draw leaves the official record unchanged', () => {
  const tournament = createTournament(sampleConfig());
  const before = structuredClone(tournament);
  for (const id of ['free', 'rotation', 'side-out', 'parity', 'deuce', 'best-of-three', 'mock']) {
    const practice = createPractice(id);
    assert.equal(practice.practice, true);
    assert.equal(practice.scenario, id);
    assert.equal(validateTournament(practice), true);
  }
  const practice = createPractice('mock');
  assert.ok(practice.matches.every(match => match.id.startsWith('pm')));
  for (let count = 0; count < 13; count += 1) {
    const match = practice.matches.find(item => item.status === 'ready');
    assert.ok(match, 'The mock draw advances to another ready match.');
    start(practice, match.id);
    completeLiveGame(practice, 0, match.id);
    if (match.status === 'between-games') {
      next(practice, match.id);
      completeLiveGame(practice, 0, match.id);
    }
    act(practice, 'confirm-match', {}, match.id);
  }
  assert.equal(tournamentProgress(practice).completed, 13);
  assert.ok(tournamentProgress(practice).champion);
  assert.equal(validateTournament(practice), true);
  assert.deepEqual(tournament, before);
});
