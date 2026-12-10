import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { after, before, describe, test } from 'node:test';
import { openChromium, startServer, until } from './chromium.js';

const form = (name) => 'form[data-form="' + name + '"]';
const submit = (name) => form(name) + ' button[type="submit"]';
const action = (name) => 'button[data-action="' + name + '"]';
const rally = action('rally');

function textContrast(selector) {
  const element = document.querySelector(selector);
  if (!element) return 0;
  const rgb = (color) => color.match(/[\d.]+/g).map(Number);
  const luminance = (values) => values.slice(0, 3).map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }).reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0);
  const foreground = luminance(rgb(getComputedStyle(element).color));
  const layers = [];
  for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
    const background = rgb(getComputedStyle(ancestor).backgroundColor);
    if (background[3] ?? 1) layers.push(background);
    if ((background[3] ?? 1) === 1) break;
  }
  const background = luminance(layers.reverse().reduce((below, layer) => {
    const opacity = layer[3] ?? 1;
    return below.map((channel, index) => channel * (1 - opacity) + layer[index] * opacity);
  }, [255, 255, 255]));
  return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
}

describe('PickleAssist in Chromium', { concurrency: false, timeout: 160000 }, () => {
  let server;
  let browser;
  let page;

  before(async () => {
    server = await startServer();
    browser = await openChromium();
    page = await browser.page();
    await page.size(390, 844);
  });

  after(async () => {
    try {
      await browser?.close();
    } finally {
      server?.close();
    }
  });

  async function go(route) {
    await page.visit(new URL('#' + route, server.url));
  }

  async function ready() {
    await go('settings');
    await page.contains('Offline ready');
    await go('home');
    assert.equal(await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return Boolean(navigator.serviceWorker.controller && registration.active);
    }), true, 'shell cache is controlled by an active service worker');
  }

  async function savedRecord(tab = page) {
    return tab.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('pickleassist');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const request = db.transaction('records').objectStore('records').get('current');
        request.onsuccess = () => { db.close(); resolve(request.result); };
        request.onerror = () => { db.close(); reject(request.error); };
      };
    }));
  }

  async function savedScore(id, expected) {
    await until(async () => {
      const stored = (await savedRecord()).tournament.matches.find((match) => match.id === id);
      return JSON.stringify(stored?.game?.score) === JSON.stringify(expected);
    }, 'saved score ' + expected.join('–') + ' for ' + id);
  }

  async function selectRequired(name) {
    const fields = await page.evaluate((query) => [...document.querySelectorAll(query + ' select[required]')]
      .filter((field) => !field.value)
      .map((field) => [field.name, [...field.options].find((option) => option.value && !option.disabled)?.value]), form(name));
    for (const [field, value] of fields) {
      assert.ok(value, 'A legal choice is available for ' + field);
      await page.setValue(form(name) + ' [name="' + field + '"]', value);
    }
  }

  async function startMatch(id, court) {
    await go('match/' + id);
    await until(() => page.exists(form('prepare')), 'match preparation for ' + id);
    await selectRequired('prepare');
    if (court) await page.setValue(form('prepare') + ' select[name=court]', court);
    await page.click(submit('prepare'));
    await until(() => page.exists(rally), 'rally controls for ' + id);
  }

  async function rallyWinner(index = 0, tapTwice = false) {
    const revision = (await savedRecord()).revision;
    await page.click(rally + '[data-value="' + index + '"]');
    if (tapTwice) await page.click(rally + '[data-value="' + index + '"]');
    await Promise.all([
      sleep(265),
      until(async () => (await savedRecord()).revision > revision, 'the rally recorded for team ' + index),
    ]);
  }

  async function scoringGame(pointCount = 11, team = 0) {
    for (let score = 0; score < pointCount; score += 1) {
      await rallyWinner(team);
      if (await page.exists(action('change-ends'))) await page.click(action('change-ends'));
    }
    await page.click(action('confirm-game'));
  }

  async function nextGame() {
    await selectRequired('next-game');
    await page.click(submit('next-game'));
    await until(() => page.exists(rally), 'rally controls for the next game');
  }

  async function startPractice() {
    await go('practice');
    const replacing = Boolean((await savedRecord())?.practice);
    await page.click(action('practice-start') + '[data-value="free"]');
    if (replacing) await page.click(action('modal-confirm'));
    await until(() => page.exists(rally), 'practice scoring controls');
  }

  async function manualWins(id, bestOfThree = false) {
    await go('manual/' + id);
    await until(() => page.exists(form('manual')), 'manual scores for ' + id);
    const fields = await page.evaluate((query) => [...document.querySelectorAll(query + ' input[type=number]')]
      .map((input) => input.name), form('manual'));
    const count = bestOfThree ? 4 : 2;
    assert.ok(fields.length >= count, 'The match format controls available score rows');
    for (const [index, name] of fields.slice(0, count).entries()) {
      await page.setValue(form('manual') + ' [name="' + name + '"]', index % 2 ? '0' : '11');
    }
    await page.click(submit('manual'));
    await page.click(action('confirm-match'));
    await page.contains('Completed');
  }

  test('fits Home, Setup and Rules at 384px with an icon-only Settings link', async () => {
    await page.size(384, 824);
    try {
      await go('home');
      await page.contains('Tournament desk');
      const header = await page.evaluate(() => {
        const heading = document.querySelector('h1');
        const headingText = document.createRange();
        headingText.selectNodeContents(heading);
        const settings = document.querySelector('#app-header a[href="#settings"]');
        const { width, height, x, y } = settings.getBoundingClientRect();
        return {
          viewport: innerWidth, overflow: document.documentElement.scrollWidth - innerWidth,
          titleLines: headingText.getClientRects().length, label: settings.getAttribute('aria-label'),
          iconOnly: settings.firstElementChild?.matches('svg[aria-hidden="true"]') && !settings.textContent.trim(),
          duplicate: Boolean(document.querySelector('main a[href="#settings"]')),
          width, height, x: x + width / 2, y: y + height / 2,
        };
      });
      assert.equal(header.viewport, 384);
      assert.equal(header.overflow, 0);
      assert.equal(header.titleLines, 1);
      assert.equal(header.label, 'Settings');
      assert.equal(header.iconOnly, true);
      assert.equal(header.duplicate, false);
      assert.ok(header.width >= 44 && header.height >= 44);
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: header.x, y: header.y }] });
      await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.contains('App and records');
      await page.contains('Offline ready');

      await go('home');
      await page.contains('Tournament desk');
      await page.evaluate(() => document.querySelector('#app-header .brand').focus());
      await page.pressTab();
      assert.equal(await page.evaluate(() => document.activeElement.matches('.header-settings:focus-visible')), true);
      const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...enter });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter });
      await page.contains('App and records');

      await go('setup');
      await page.contains('Tournament name');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);

      await go('rules');
      await page.setValue('input[data-input="query"]', 'A line is in during a rally');
      await page.contains('Section 19 — Tournament line calls');
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.rule-sources a')].map((link) => link.hash)),
        ['#page=24', '#page=49']);
      await page.setValue('input[data-input="query"]', '');
      const sources = await page.evaluate(() => [...document.querySelectorAll('.rule-item')].map((item) =>
        [...item.querySelectorAll('.rule-sources a')].map((link) => [link.origin, link.hash, link.textContent.trim()])));
      assert.equal(sources.length, 16);
      for (const links of sources) {
        assert.ok(links.length > 0);
        for (const [origin, page, label] of links) {
          assert.equal(origin, 'https://usapickleball.org');
          assert.match(page, /^#page=[1-9][0-9]?$/);
          assert.match(label, / — /);
        }
      }
      await page.setValue('input[data-input="query"]', 'player conduct and penalties');
      await page.contains('Escalate conduct issues');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    } finally {
      await page.size(390, 844);
    }
  });

  test('registers fourteen doubles teams and generates the expected opening bracket', async () => {
    await go('home');
    await ready();
    const { installabilityErrors } = await page.send('Page.getInstallabilityErrors');
    assert.deepEqual(installabilityErrors, []);
    const manifest = await page.evaluate(async () => {
      const manifestUrl = document.querySelector('link[rel=manifest]').href;
      return (await fetch(manifestUrl)).json();
    });
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192'));
    assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose?.includes('maskable')));
    await page.screenshot('01-home-empty-390');
    await page.clickText('Set up tournament');
    await until(() => page.exists(form('setup') + '[data-step="1"]'), 'tournament setup');
    const name = form('setup') + ' input[name=name]';
    assert.equal(await page.evaluate((selector) => document.querySelector(selector).value, name),
      'Kanduli Camp Pickleball Doubles');
    await page.setValue(name, 'December 21 Pickleball Doubles');
    await page.setValue(form('setup') + ' input[name=courtCount]', '2');
    await page.click(submit('setup'));
    await until(() => page.exists(form('setup') + '[data-step="2"]'), 'team registration');
    const teamCount = await page.evaluate((query) => document.querySelectorAll(query + ' .registration-grid fieldset').length, form('setup'));
    assert.equal(teamCount, 14);
    await page.click(action('setup-prev'));
    await until(() => page.exists(form('setup') + '[data-step="1"]'), 'return to tournament details');
    assert.equal(await page.evaluate((selector) => document.querySelector(selector).value, name),
      'December 21 Pickleball Doubles');
    await page.click(submit('setup'));
    await until(() => page.exists(form('setup') + '[data-step="2"]'), 'return to team registration');
    await page.screenshot('01b-tournament-registration-390');
    for (const step of [3, 4, 5]) {
      await page.click(submit('setup'));
      await until(() => page.exists(form('setup') + '[data-step="' + step + '"]'), 'tournament setup step ' + step);
    }
    await page.click(submit('setup'));
    if (await page.exists('dialog[open]')) await page.click(action('modal-confirm'));
    await until(async () => Boolean((await savedRecord())?.tournament), 'saved tournament');
    await go('home');
    await page.contains('December 21');
    const totals = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.hero-stats dt')]
      .map((field) => [field.textContent.trim(), Number(field.nextElementSibling.textContent)])));
    assert.deepEqual(totals, { Teams: 14, Players: 28, Matches: 13 });
    await page.screenshot('02-dashboard-390');
    await go('teams');
    await page.contains('Team N');
    await page.screenshot('03-teams-390');
    await go('bracket');
    await page.contains('Team A');
    await page.contains('Team N');
    await page.contains('Advanced by bye');
    await page.size(384, 824);
    try {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      const roundDisplay = await page.evaluate(() => {
        const rounds = [...document.querySelectorAll('.round-section')];
        const [opening, quarterfinals] = rounds;
        return {
          matches: rounds.map(round => [...round.querySelectorAll('.match-meta strong')].map(title => title.textContent)),
          byes: [...quarterfinals.querySelectorAll('.match-bye-note')]
            .map(note => note.previousSibling.textContent.trim()),
          openingText: opening.textContent,
        };
      });
      const expectedMatches = [
        ['Match 01', 'Match 02', 'Match 03', 'Match 04', 'Match 05', 'Match 06'],
        ['Match 07', 'Match 08', 'Match 09', 'Match 10'],
        ['Match 11', 'Match 12'],
        ['Match 13'],
      ];
      assert.deepEqual(roundDisplay.matches, expectedMatches);
      assert.deepEqual(roundDisplay.byes, ['Team A', 'Team B']);
      assert.doesNotMatch(roundDisplay.openingText, /bye/i);
      await page.screenshot('bracket-rounds-384');
      await page.click(action('bracket-mode') + '[data-value="tree"]');
      await until(() => page.exists('.bracket-scroll'), 'horizontal bracket');
      const tree = await page.evaluate(() => {
        const region = document.querySelector('.bracket-scroll');
        const rounds = [...region.querySelectorAll('.tree-round')];
        const center = (node) => {
          const { top, height } = node.getBoundingClientRect();
          return top + height / 2;
        };
        const opening = rounds[0].querySelectorAll('.tree-node');
        const nextRound = rounds[1].querySelectorAll('.tree-node');
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          scrollable: region.scrollWidth > region.clientWidth && region.tabIndex === 0,
          headings: rounds.map((round) => round.querySelector('h2').textContent),
          matches: rounds.map(round => [...round.querySelectorAll('.match-meta strong')].map(title => title.textContent)),
          quarterfinalByes: [...rounds[1].querySelectorAll('.match-bye-note')]
            .map(note => note.previousSibling.textContent.trim()),
          centered: [...nextRound].every((node, i) =>
            Math.abs(center(node) - (center(opening[i * 2]) + center(opening[i * 2 + 1])) / 2) < 1),
        };
      });
      assert.equal(tree.overflow, 0);
      assert.equal(tree.scrollable, true);
      assert.deepEqual(tree.headings, ['Round 1', 'Quarterfinal', 'Semifinal', 'Final']);
      assert.equal(tree.centered, true, 'The next round aligns with each pair of feeder matches');
      assert.deepEqual(tree.matches, expectedMatches);
      assert.deepEqual(tree.quarterfinalByes, ['Team A', 'Team B']);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.tree-round:first-child .bye-card')]
        .map(card => card.querySelector('span').textContent)), ['Team A', 'Team B']);
      const scrollLeft = () => page.evaluate(() => document.querySelector('.bracket-scroll').scrollLeft);
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.bracket-scroll')).scrollbarWidth), 'none');
      const firstCardWidth = () => page.evaluate(() => document.querySelector('.tree-node .match-card').getBoundingClientRect().width);
      const originalWidth = await firstCardWidth();
      const pinch = async (start, end) => {
        const fingers = distance => [
          { id: 1, x: 192 - distance / 2, y: 465 },
          { id: 2, x: 192 + distance / 2, y: 465 },
        ];
        await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(start) });
        await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers((start + end) / 2) });
        await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(end) });
        await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      await pinch(100, 130);
      await page.contains('130%');
      assert.ok(await firstCardWidth() > originalWidth);
      assert.ok(await scrollLeft() > 0, 'The pinch keeps its midpoint over the same part of the bracket');
      assert.equal(await page.evaluate(() => visualViewport.scale), 1, 'The browser viewport stays at its original scale');
      await pinch(130, 100);
      await page.contains('100%');
      assert.equal(await firstCardWidth(), originalWidth);
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        document.querySelector('.bracket-scroll').scrollLeft = 0;
      });
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 290, y: 465 }] });
      for (const x of [270, 235, 200, 165, 130, 95]) {
        await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: 465 }] });
      }
      await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await until(async () => await scrollLeft() > 0, 'horizontal touch swipe');
      await page.evaluate(() => document.querySelector('.bracket-scroll').scrollTo({ left: 0, behavior: 'instant' }));
      await page.clickText('Scroll bracket right');
      await until(async () => await scrollLeft() > 150, 'scroll right button');
      const rightOffset = await scrollLeft();
      await page.clickText('Scroll bracket left');
      await until(async () => await scrollLeft() < rightOffset - 20, 'scroll left button');
      await page.evaluate(() => {
        const region = document.querySelector('.bracket-scroll');
        region.scrollTo({ left: 0, behavior: 'instant' });
        region.focus({ preventScroll: true });
      });
      const right = { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 };
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...right });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...right });
      await until(async () => await scrollLeft() > 0, 'keyboard arrow scrolling');
      await page.evaluate(() => { document.querySelector('.bracket-scroll').scrollLeft = 0; });
      await page.clickText('Zoom in');
      await page.contains('110%');
      assert.ok(await firstCardWidth() > originalWidth);
      for (const percent of [100, 90, 80]) {
        await page.clickText('Zoom out');
        await page.contains(percent + '%');
      }
      assert.ok(await firstCardWidth() < originalWidth);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await page.screenshot('bracket-tree-384');
      await page.size(800, 900, false);
      for (const percent of [90, 100, 110]) {
        await page.clickText('Zoom in');
        await page.contains(percent + '%');
      }
      await page.clickText('Scroll bracket right');
      await until(async () => await scrollLeft() > 0, 'desktop click to scroll without a scrollbar');
      await page.click(action('bracket-mode') + '[data-value="rounds"]');
    } finally {
      await page.size(390, 844);
    }
    await go('match/m2');
    await page.contains('Match 01');
    await page.contains('Team C');
    await page.contains('Team D');
    await page.screenshot('05-match-preparation-390');
  });

  test('scores from user controls, undoes a rally, resumes a closed tab, and advances the winner', async () => {
    await startMatch('m2', 'Court 1');
    await savedScore('m2', [0, 0]);
    const openingCourt = await page.evaluate(() => {
      const marker = (role) => {
        const node = document.querySelector('.marker-' + role + ' circle');
        return [Number(node.getAttribute('cx')), Number(node.getAttribute('cy'))];
      };
      return {
        server: marker('server'),
        receiver: marker('receiver'),
        count: document.querySelectorAll('.court-marker').length,
        arrow: Boolean(document.querySelector('.serve-arrow')),
      };
    });
    assert.equal(openingCourt.count, 4);
    assert.equal(openingCourt.arrow, true);
    assert.notEqual(openingCourt.server[0], openingCourt.receiver[0]);
    assert.notEqual(openingCourt.server[1], openingCourt.receiver[1]);
    assert.match(await page.evaluate(() => document.querySelector('.score-call').textContent), /0\D+0\D+2/);
    await page.screenshot('06-live-scoring-390');
    await go('match/m3');
    await until(() => page.exists(form('prepare')), 'second match preparation');
    assert.equal(await page.evaluate(() => document.querySelector('select[name=court] option[value="Court 1"]').disabled), true);
    await startMatch('m3', 'Court 2');
    await rallyWinner();
    await savedScore('m3', [1, 0]);
    await go('live/m2');
    await savedScore('m2', [0, 0]);
    await rallyWinner(0, true);
    await savedScore('m2', [1, 0]);
    await page.click(action('undo'));
    await savedScore('m2', [0, 0]);
    await page.click(action('redo'));
    await savedScore('m2', [1, 0]);
    await page.click(action('undo'));
    await savedScore('m2', [0, 0]);
    await rallyWinner();
    await savedScore('m2', [1, 0]);
    await page.clickWhere('summary', 'Timeout');
    await page.click(action('timeout') + '[data-value="0"]');
    await until(() => page.exists(action('end-timeout')), 'the standard timeout panel');
    assert.equal(await page.exists(rally), false);
    await page.click(action('end-timeout'));
    await until(() => page.exists(rally), 'the scoring controls after timeout');
    await page.clickWhere('summary', 'More');
    await page.click(action('pause'));
    try {
      await page.contains('Match paused');
    } catch (error) {
      const details = await page.evaluate(() => ({
        text: document.querySelector('main').innerText.slice(-300),
        alert: document.querySelector('#local-alert').innerText,
      }));
      throw new Error(error.message + ' (' + JSON.stringify(details) + ')', { cause: error });
    }
    await page.close();
    page = await browser.page();
    await page.size(390, 844);
    await go('live/m2');
    await savedScore('m2', [1, 0]);
    await page.click(action('resume'));
    await scoringGame(10);
    await page.screenshot('07-match-confirmation-390');
    await page.click(action('confirm-match'));
    await page.contains('Completed');
    await go('match/m9');
    await page.contains('Team A');
    await page.contains('Team C');
  });

  test('keeps match scores and statuses scannable in flat rows at 384px', async () => {
    await page.size(384, 824);
    try {
      await go('matches');
      await until(() => page.exists('.match-row[href="#match/m2"]'), 'completed match row');
      const matches = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('.match-row')];
        const scored = rows.slice(0, 2).map((row) => ({
          status: row.querySelector('.status').textContent,
          scores: [...row.querySelectorAll('.match-score')].map((score) => score.textContent),
          ends: [...row.querySelectorAll('.status, .match-score')].map((item) => item.getBoundingClientRect().right),
        }));
        return {
          viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth, scored,
          cards: document.querySelectorAll('.matches-page .match-card').length,
          hasPending: rows.some((row) => row.matches('article') && row.querySelector('.status-pending')),
          hasReady: rows.some((row) => row.matches('a') && row.querySelector('.status-ready')),
        };
      });
      assert.equal(matches.viewport, 384);
      assert.equal(matches.scrollWidth, 384);
      assert.equal(matches.cards, 0);
      assert.equal(matches.hasPending, true);
      assert.equal(matches.hasReady, true);
      assert.deepEqual(matches.scored.map(({ status, scores }) => [status, scores]), [
        ['Completed', ['11', '0']], ['In progress', ['1', '0']],
      ]);
      assert.equal(new Set(matches.scored.flatMap(({ ends }) => ends)).size, 1, 'Scores and statuses share a right edge');
      for (const selector of ['.match-row .status-completed', '.match-row .status-in-progress', '.match-row .match-score']) {
        assert.ok(await page.evaluate(textContrast, selector) >= 4.5, selector + ' has readable contrast');
      }
      await page.screenshot('matches-384');
      await page.setValue('select[data-input="filter"]', 'completed');
      assert.equal(await page.evaluate(() => document.querySelectorAll('.match-row').length), 1);
      await page.click('.match-row[href="#match/m2"]');
      await page.contains('Completed');
    } finally {
      await page.size(390, 844);
    }
  });

  test('runs the remaining rounds and confirms a best-of-three final', async () => {
    await go('live/m3');
    await savedScore('m3', [1, 0]);
    await scoringGame(10);
    await page.click(action('confirm-match'));
    for (const id of ['m4', 'm5', 'm6', 'm7', 'm9', 'm10', 'm11', 'm12']) {
      await manualWins(id);
    }
    await startMatch('m13');
    await scoringGame();
    await nextGame();
    await rallyWinner(0); // Team A wins the rally to end the opening service.
    await scoringGame();
    await page.click(action('confirm-match'));
    await manualWins('m14', true);
    await startMatch('m15');
    await scoringGame();
    await nextGame();
    await scoringGame(11, 1);
    await nextGame();
    await scoringGame();
    await page.click(action('confirm-match'));
    await page.contains('Completed');
    await go('bracket');
    await page.contains('Champion');
    await page.screenshot('08-champion-390');
    await go('history');
    await page.contains('Completed');
    await page.screenshot('09-history-390');
    await go('match/m2');
    await page.click(action('correct-result'));
    await page.contains('This can change the teams in Match 07');
    await page.click(action('modal-confirm'));
    await page.contains('Match 07 already has play or result history');
    assert.equal((await savedRecord()).tournament.matches.find(match => match.id === 'm2').status, 'completed');
  });

  test('runs offline after reload and separates practice from official data', async () => {
    await ready();
    const tournament = (await savedRecord()).tournament;
    await page.offline(true);
    const mark = page.events.length;
    try {
      await page.send('Page.reload');
      await until(() => page.events.slice(mark).some(({ method }) => method === 'Page.loadEventFired'), 'offline document reload');
      await ready();
      assert.equal(await page.evaluate(() => navigator.onLine), false);
      await go('rules');
      await page.contains('Two-bounce');
      await page.screenshot('10-rules-offline-390');
      await page.setValue('input[data-input="query"]', 'diagonal receiver');
      await page.contains('Find the diagonal receiver');
      assert.ok(await page.evaluate(() => document.querySelectorAll('.rule-item').length < 5));
      await startPractice();
      await rallyWinner();
      await until(async () => (await savedRecord()).practice.matches[0].game.score[0] === 1, 'offline practice point saved');
      await page.screenshot('11-practice-offline-390');
      await go('practice');
      await page.click(action('mock-start'));
      await page.click(action('modal-confirm'));
      await until(async () => (await savedRecord()).practice.scenario === 'mock', 'saved mock tournament');
      await go('bracket/practice');
      await page.contains('Mock tournament');
      const practice = (await savedRecord()).practice;
      assert.equal(practice.teams.length, 14);
      assert.ok(practice.matches.every((match) => match.id.startsWith('pm')));
      await go('bracket');
      await page.contains(tournament.name);
      assert.deepEqual((await savedRecord()).tournament, tournament);
      const responses = page.events.slice(mark).filter(
        (event) => event.method === 'Network.responseReceived' && event.params.response.url.startsWith('http'),
      );
      assert.ok(responses.some((event) => event.params.type === 'Document'
        && event.params.response.fromServiceWorker), 'Offline navigation used the service worker cache');
      assert.ok(responses.every((event) => new URL(event.params.response.url).origin === server.url.origin));
    } finally {
      await page.offline(false);
    }
  });

  test('exports results, rejects malformed JSON, and restores a valid backup', async () => {
    await go('backup');
    await page.screenshot('12-backup-390');
    const jsonPath = await page.download(() => page.click(action('backup-json')), '.json');
    const contents = await readFile(jsonPath, 'utf8');
    const exported = JSON.parse(contents);
    assert.match(contents, /Team N/);
    const csvPath = await page.download(() => page.click(action('export-csv')), '.csv');
    assert.match(await readFile(csvPath, 'utf8'), /Winner/i);
    await page.selectFile(form('restore') + ' input[type=file]', '{"schemaVersion":-1}');
    await page.click(submit('restore'));
    await page.contains('malformed or uses an unsupported');
    assert.equal(await page.exists('dialog[open]'), false);
    assert.deepEqual((await savedRecord()).tournament, exported.tournament);

    await go('settings');
    await page.click(action('settings-reset'));
    await page.click(action('modal-confirm'));
    await until(async () => (await savedRecord())?.tournament === null, 'erased test tournament');
    await go('backup');
    await page.selectFile(form('restore') + ' input[type=file]', contents);
    await page.click(submit('restore'));
    await page.clickWhere('dialog[open] button', 'Restore backup');
    await until(async () => Boolean((await savedRecord())?.tournament), 'restored tournament');
    assert.deepEqual((await savedRecord()).tournament, exported.tournament);
    await go('bracket');
    await page.contains(exported.tournament.name);
  });

  test('keeps navigation and primary scoring controls usable across requested screen sizes', async () => {
    const sizes = [[320, 640], [360, 780], [390, 844], [430, 932], [768, 1024], [844, 390], [1440, 900]];
    await go('settings');
    for (const [width, height] of sizes) {
      await page.size(width, height, width < 1000);
      await go('home');
      await page.contains('December 21');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, 'Dashboard fits ' + width + ' × ' + height);
      await startPractice();
      const controls = await page.evaluate((selector) => [...document.querySelectorAll(selector)].map((button) => {
        const bounds = button.getBoundingClientRect();
        return [bounds.width, bounds.height, bounds.bottom];
      }), rally);
      assert.equal(controls.length, 2, 'Exactly two primary rally controls');
      assert.ok(controls.every(([w, h]) => w >= 48 && h >= 48), 'Live controls meet the 48 CSS pixel target');
      if (width === 320 || height === 390) {
        assert.ok(controls.every(([, , bottom]) => bottom <= height), 'Rally controls are visible on the first screen at ' + width + ' × ' + height);
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1), 'Live view fits the viewport');
      if (width !== 390) await page.screenshot('13-live-' + width + 'x' + height);
    }
    await go('home');
    await page.pressTab();
    const focus = await page.evaluate(() => ({
      tag: document.activeElement.tagName,
      visible: document.activeElement.matches(':focus-visible') && (
        parseFloat(getComputedStyle(document.activeElement).outlineWidth) > 0
        || getComputedStyle(document.activeElement).boxShadow !== 'none'
      ),
    }));
    assert.notEqual(focus.tag, 'BODY');
    assert.equal(focus.visible, true, 'Tab moves focus to a visible keyboard target');
    const exceptions = page.events.filter(({ method }) => method === 'Runtime.exceptionThrown');
    assert.deepEqual(exceptions.map(({ params }) => params.exceptionDetails.exception?.description ?? params.exceptionDetails.text), []);
  });

  test('reads ordinary text and rally controls at WCAG AA contrast in all three themes', async () => {
    await page.size(390, 844);
    for (const theme of ['dark', 'light', 'outdoor']) {
      await go('settings');
      await page.click('label.theme-choice:has(input[value="' + theme + '"])');
      await until(async () => (await savedRecord()).preferences.theme === theme, 'persisted ' + theme + ' theme');
      await go('home');
      const heading = await page.evaluate(textContrast, '.page-title h1');
      const body = await page.evaluate(textContrast, '.page-title p');
      assert.ok(heading >= 4.5 && body >= 4.5, theme + ' dashboard text meets 4.5:1 (' + heading + ', ' + body + ')');
      await startPractice();
      const first = await page.evaluate(textContrast, rally + '[data-value="0"]');
      const second = await page.evaluate(textContrast, rally + '[data-value="1"]');
      assert.ok(first >= 4.5 && second >= 4.5, theme + ' rally actions meet 4.5:1 (' + first + ', ' + second + ')');
      await page.screenshot('14-live-' + theme + '-390');
    }
  });

  test('sets quarterfinal byes for twelve teams and advances a Round 1 winner in both views', async () => {
    const isolatedServer = await startServer();
    const officialPage = page;
    try {
      page = await browser.page();
      await page.size(390, 844);
      await page.visit(new URL('#setup', isolatedServer.url));
      await until(() => page.exists(form('setup') + '[data-step="1"]'), 'new tournament setup');
      await page.setValue('input[name="teamCount"]', '12');
      for (const step of [2, 3]) {
        await page.click(submit('setup'));
        await until(() => page.exists(form('setup') + '[data-step="' + step + '"]'), 'setup step ' + step);
      }
      assert.equal(await page.evaluate(() => document.querySelector('[name="byeRound"]:checked').value), 'opening');
      const helpVisible = () => page.evaluate(() => Boolean(document.querySelector('#quarterfinal-bye-help').getClientRects().length));
      assert.equal(await helpVisible(), false);
      await page.click('label:has([name="byeRound"][value="quarterfinal"])');
      assert.equal(await helpVisible(), true);
      await page.click('label:has([name="byeRound"][value="opening"])');
      assert.equal(await helpVisible(), false);
      await page.click('label:has([name="byeRound"][value="quarterfinal"])');
      await page.click(submit('setup'));
      await until(() => page.exists(form('setup') + '[data-step="4"]'), 'scoring setup');
      await page.click(submit('setup'));
      await page.contains('Quarterfinal byes · 2');
      for (const width of [320, 384, 1120]) {
        await page.size(width, 844, width < 500);
        const tops = await page.evaluate(() => [...document.querySelectorAll('.metrics dd')]
          .map(value => value.getBoundingClientRect().top));
        assert.equal(new Set(tops).size, 1);
      }
      const totalByes = await page.evaluate(() => [...document.querySelectorAll('.metrics dt')]
        .find(metric => metric.textContent === 'Automatic byes').nextElementSibling.textContent);
      assert.equal(totalByes, '2');
      await page.click(submit('setup'));

      const readBracket = section => page.evaluate((selector) => {
        const rounds = [...document.querySelectorAll(selector)];
        return rounds.map(round => ({
          matches: round.querySelectorAll('.match-card').length,
          labels: [...round.querySelectorAll('.match-bye-note')].map(note => note.textContent),
        }));
      }, section);
      await until(() => page.exists('.round-section'), 'new bracket');
      const before = await readBracket('.round-section');
      assert.deepEqual(before.map(round => round.matches), [6, 2, 2, 1]);
      assert.deepEqual(before[2].labels, ['Quarterfinal bye', 'Quarterfinal bye']);

      const firstMatch = await page.evaluate(() => document.querySelector('.round-section a.match-card').hash);
      await page.visit(new URL(firstMatch.replace('#match/', '#manual/'), isolatedServer.url));
      await until(() => page.exists(form('manual')), 'enter first Round 1 result');
      await page.setValue(form('manual') + ' [name="a0"]', '11');
      await page.setValue(form('manual') + ' [name="b0"]', '0');
      await page.click(submit('manual'));
      await page.click(action('confirm-match'));
      await page.contains('Completed');
      await page.visit(new URL('#bracket', isolatedServer.url));
      await page.contains('Advanced by bye');
      assert.deepEqual((await readBracket('.round-section'))[2].labels, ['Advanced by bye', 'Quarterfinal bye']);
      await page.click(action('bracket-mode') + '[data-value="tree"]');
      await until(() => page.exists('.tree-round'), 'tree view with quarterfinal byes');
      const cards = await page.evaluate(() => [...document.querySelectorAll('.tree-round:nth-child(2) .bye-card')]
        .map(card => ({ title: card.querySelector('strong').textContent, entrant: card.querySelector('span').textContent })));
      assert.deepEqual(cards, [{ title: 'Bye', entrant: 'Team A' }, { title: 'Bye', entrant: 'Winner of Match 06' }]);
      const tree = await readBracket('.tree-round');
      assert.deepEqual(tree.map(round => round.matches), [6, 2, 2, 1]);
      assert.deepEqual(tree[2].labels, ['Advanced by bye', 'Quarterfinal bye']);
      assert.equal((await savedRecord()).tournament.byeRound, 'quarterfinal');
    } finally {
      if (page !== officialPage) await page.close();
      page = officialPage;
      isolatedServer.close();
    }
  });

  test('migrates IndexedDB and keeps the latest committed record after stale and interrupted writes', async () => {
    const isolatedServer = await startServer();
    let first;
    let stale;
    try {
      first = await browser.page();
      await first.visit(new URL('data/sample-tournament.json', isolatedServer.url));
      await first.evaluate(async () => {
        const core = await import('/js/core.js');
        const tournament = core.createTournament(core.sampleConfig());
        await new Promise((resolve, reject) => {
          const open = indexedDB.open('pickleassist', 1);
          open.onupgradeneeded = () => open.result.createObjectStore('records')
            .put({ tournament, preferences: { theme: 'outdoor' } }, 'current');
          open.onsuccess = () => { open.result.close(); resolve(); };
          open.onerror = () => reject(open.error);
        });
      });
      const settings = new URL('#settings', isolatedServer.url);
      await first.visit(settings);
      await first.contains('Offline ready');
      const migrated = await savedRecord(first);
      assert.equal(migrated.tournament.teams.length, 14);
      assert.deepEqual(migrated.preferences, { theme: 'outdoor', voice: false, awake: false, vibration: false });
      assert.equal(migrated.revision, 0);
      assert.equal(await first.evaluate(async () => (await indexedDB.databases()).find((db) => db.name === 'pickleassist').version), 2);

      stale = await browser.page();
      await stale.send('Page.addScriptToEvaluateOnNewDocument', { source: 'delete globalThis.BroadcastChannel' });
      await stale.visit(settings);
      await stale.contains('Offline ready');
      await until(() => stale.evaluate(() => document.documentElement.dataset.theme === 'outdoor'), 'second tab loaded the old revision');
      await first.click('label.theme-choice:has(input[value=light])');
      await until(async () => (await savedRecord(first)).preferences.theme === 'light', 'first tab saved the light theme');
      await stale.click('label.theme-choice:has(input[value=dark])');
      await stale.contains('Another tab saved first');
      assert.equal((await savedRecord(first)).preferences.theme, 'light');

      const aborted = await first.evaluate(async () => {
        const storage = await import('/js/storage.js');
        const db = await storage.openDatabase();
        const state = await storage.readState(db);
        const tx = db.transaction('records', 'readwrite');
        const done = new Promise((resolve) => {
          tx.onabort = () => resolve(true);
          tx.oncomplete = () => resolve(false);
        });
        tx.objectStore('records').put({ ...state, tournament: null }, 'current');
        tx.abort();
        const stopped = await done;
        const current = await storage.readState(db);
        db.close();
        return stopped && current.tournament.id === state.tournament.id && current.revision === state.revision;
      });
      assert.equal(aborted, true, 'Interrupted transaction left the complete tournament record intact');
    } finally {
      await stale?.close();
      await first?.close();
      isolatedServer.close();
    }
  });
});
