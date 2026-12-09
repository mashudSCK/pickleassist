import { matchDisplayNumber } from './core.js';

export const defaults = Object.freeze({ theme: 'dark', voice: false, vibration: false, awake: false });
const defaultsState = { tournament: null, practice: null, preferences: defaults, revision: 0 };
const key = 'current';

export function openDatabase(factory = globalThis.indexedDB, name = 'pickleassist') {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, 2);
    request.onupgradeneeded = event => {
      const db = request.result;
      const records = db.objectStoreNames.contains('records')
        ? request.transaction.objectStore('records') : db.createObjectStore('records');
      if (event.oldVersion === 1) {
        const previous = records.get(key);
        previous.onsuccess = () => {
          if (previous.result) records.put({ ...defaultsState, ...previous.result,
            preferences: { ...defaults, ...previous.result.preferences } }, key);
        };
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other PickleAssist tabs and try opening the app again.'));
  });
}

export function readState(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction('records').objectStore('records').get(key);
    request.onsuccess = () => resolve(request.result ?? structuredClone(defaultsState));
    request.onerror = () => reject(request.error);
  });
}

export class WriteConflict extends Error {}

export function saveState(db, state, expectedRevision) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite');
    const records = tx.objectStore('records');
    const read = records.get(key);
    const next = { ...state, revision: expectedRevision + 1 };
    let conflict = false;
    read.onsuccess = () => {
      if ((read.result?.revision ?? 0) !== expectedRevision) {
        conflict = true;
        tx.abort();
        return;
      }
      records.put(next, key);
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = () => reject(conflict ? new WriteConflict('Another tab saved changes first.') : tx.error ?? new Error('Local save was interrupted.'));
  });
}

export function backup(state) {
  return { schemaVersion: 1, createdAt: new Date().toISOString(), tournament: state.tournament,
    preferences: state.preferences };
}

export function validateBackup(data, validateTournament) {
  if (!data || data.schemaVersion !== 1 || typeof data.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(data.createdAt)) || !data.tournament || data.tournament.practice ||
      validateTournament(data.tournament) === false) throw new Error('Invalid or incompatible tournament backup.');
  const supplied = data.preferences;
  if (!supplied || !['dark', 'light', 'outdoor', 'system'].includes(supplied.theme) ||
      ['voice', 'vibration', 'awake'].some(key => typeof supplied[key] !== 'boolean')) {
    throw new Error('The backup contains invalid preferences.');
  }
  const preferences = Object.fromEntries(Object.keys(defaults).map(key => [key, supplied[key]]));
  return { tournament: data.tournament, preferences };
}

function csvCell(input) {
  let value = String(input ?? '');
  if (/^\s*[=+\-@]|^[\t\r\n]/u.test(value)) value = `'${value}`;
  return `"${value.replaceAll('"', '""')}"`;
}

export function resultsCsv(tournament) {
  const team = id => tournament.teams.find(team => team.id === id)?.name ?? '';
  const rows = [['Match', 'Round', 'Team A', 'Team B', 'Game scores', 'Winner', 'Court', 'Status']];
  for (const match of tournament.matches) {
    rows.push([matchDisplayNumber(tournament, match), match.label, ...match.teams.map(team),
      match.games.map(game => game.score.join('–')).join(' / '), team(match.winner), match.court, match.status]);
  }
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
