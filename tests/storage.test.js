import assert from 'node:assert/strict';
import test from 'node:test';
import { backup, defaults, resultsCsv, validateBackup } from '../js/storage.js';
import { correctResult, createPractice, createTournament, dispatchMatch, sampleConfig, setupMatch, validateTournament } from '../js/core.js';

test('a tournament backup retains active service state and preferences', () => {
  const tournament = createTournament(sampleConfig());
  const match = tournament.matches.find(item => item.status === 'ready');
  const rightPlayers = match.teams.map(id => tournament.teams.find(team => team.id === id).players[0].id);
  setupMatch(tournament, match.id, { servingTeam: 0, rightPlayers });
  dispatchMatch(tournament, match.id, { type: 'rally', winner: 0 });
  const practice = createPractice('deuce');
  const preferences = { ...defaults, theme: 'outdoor' };
  const exported = JSON.parse(JSON.stringify(backup({ tournament, practice, preferences })));
  assert.deepEqual(validateBackup(exported, validateTournament), { tournament, preferences });
  assert.equal(Object.hasOwn(exported, 'practice'), false);
  assert.equal(exported.tournament.matches.find(item => item.id === match.id).game.score[0], 1);
});

test('malformed backups, edited scores, unsupported versions and practice imports are rejected', () => {
  const tournament = createTournament(sampleConfig());
  const envelope = backup({ tournament, preferences: defaults });
  const stale = { ...envelope, schemaVersion: 42 };
  const practice = { ...envelope, tournament: createPractice('free') };
  const malformed = { ...envelope, preferences: { ...defaults, voice: 'yes' } };
  const changed = structuredClone(envelope);
  changed.tournament.matches[0].status = 'completed';
  for (const invalid of [null, {}, stale, practice, malformed, changed]) {
    assert.throws(() => validateBackup(invalid, validateTournament));
  }
});

test('CSV exports the draw, preserves names and neutralizes spreadsheet formulas', () => {
  const config = sampleConfig();
  config.teams = config.teams.slice(0, 12);
  config.teams[1].name = '=1+1';
  config.teams[2].name = 'Team "With, Quotes"';
  const csv = resultsCsv(createTournament(config));
  const rows = csv.trimEnd().split('\r\n').slice(1);
  const playedNumbers = rows.filter(row => !row.endsWith(',"bye"')).map(row => Number(row.split('"')[1]));
  assert.deepEqual(playedNumbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const byeRows = rows.filter(row => row.endsWith(',"bye"'));
  assert.equal(byeRows.length, 4);
  assert.ok(byeRows.every(row => row.startsWith('"",')));
  assert.match(csv, /"Match","Round","Team A","Team B","Game scores","Winner","Court","Status"/);
  assert.ok(csv.includes('"\'=1+1"'));
  assert.ok(csv.includes('"Team ""With, Quotes"""'));
  assert.match(csv, /\r\n$/);
});

test('reopening a result in the mock tournament preserves isolated match IDs and dependents', () => {
  const practice = createPractice('mock');
  const match = practice.matches.find(item => item.status === 'ready');
  const id = match.id;
  dispatchMatch(practice, id, { type: 'forfeit', winner: 0 });
  dispatchMatch(practice, id, { type: 'confirm-match' });
  correctResult(practice, id);
  assert.equal(match.id, id);
  assert.match(match.id, /^pm/);
  assert.equal(match.status, 'ready');
  assert.equal(validateTournament(practice), true);
});
