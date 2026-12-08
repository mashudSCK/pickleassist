import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openChromium, startServer, until } from './chromium.js';

test('a cached update waits during play and reloads after practice closes', { timeout: 45_000 }, async () => {
  const temp = await realpath(tmpdir());
  const root = await mkdtemp(path.join(temp, 'pickleassist-pwa-'));
  const source = process.env.PICKLEASSIST_TEST_ROOT ?? '.';
  let server;
  let browser;
  try {
    for (const file of ['index.html', 'sw.js', 'manifest.webmanifest', 'assets', 'data', 'css', 'js']) {
      await cp(path.join(source, file), path.join(root, file), { recursive: true });
    }
    server = await startServer(root);
    browser = await openChromium();
    const page = await browser.page();
    await page.visit(new URL('#settings', server.url));
    await page.contains('Offline ready');
    await page.visit(new URL('#practice', server.url));
    await page.click('button[data-action="practice-start"][data-value="free"]');
    await page.contains('0-0-2');

    const htmlPath = path.join(root, 'index.html');
    const swPath = path.join(root, 'sw.js');
    await writeFile(htmlPath, (await readFile(htmlPath, 'utf8')).replace('<body>', '<body data-release="updated">'));
    await writeFile(swPath, (await readFile(swPath, 'utf8'))
      .replace(/^const cacheName = .*;$/m, 'const cacheName = prefix + "update-test";'));
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration.update();
    });

    await page.visit(new URL('#settings', server.url));
    await page.contains('An app update is available');
    assert.equal(await page.evaluate(() => document.querySelector('[data-action="apply-update"]').disabled), true);
    assert.equal(await page.evaluate(() => document.body.dataset.release ?? ''), '');
    assert.equal(await page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration()).waiting)), true);

    await page.visit(new URL('#practice', server.url));
    await page.click('button[data-action="practice-reset"]');
    await page.click('button[data-action="modal-confirm"]');
    await until(async () => !await page.exists('button[data-action="practice-reset"]'), 'the cleared practice record');
    await page.visit(new URL('#settings', server.url));
    await page.click('button[data-action="apply-update"]');
    await until(() => page.evaluate(() => document.body?.dataset.release === 'updated').catch(() => false), 'updated app document');
    await page.contains('Offline ready');
    assert.equal(await page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration()).waiting)), false);
  } finally {
    try { await browser?.close(); }
    finally {
      server?.close();
      if (path.dirname(root) === temp && path.basename(root).startsWith('pickleassist-pwa-')) {
        await rm(root, { recursive: true, force: true });
      }
    }
  }
});

test('live preview replaces the offline cache and reloads after edits', { timeout: 45_000 }, async () => {
  const temp = await realpath(tmpdir());
  const root = await mkdtemp(path.join(temp, 'pickleassist-live-'));
  const source = process.env.PICKLEASSIST_TEST_ROOT ?? '.';
  let server;
  let browser;
  try {
    for (const file of ['index.html', 'sw.js', 'manifest.webmanifest', 'assets', 'data', 'css', 'js']) {
      await cp(path.join(source, file), path.join(root, file), { recursive: true });
    }
    server = await startServer(root);
    browser = await openChromium();
    const page = await browser.page();
    const home = new URL('#home', server.url);
    await page.visit(new URL('#settings', home));
    await page.contains('Offline ready');
    await page.visit(home);
    await page.clickText('Use sample tournament');
    await page.contains('December 21 Pickleball Doubles');

    server.close();
    server = await startServer(root, { port: Number(home.port), live: true });
    await page.visit(new URL('#bracket', home));
    await page.send('Page.reload', { ignoreCache: true });
    await until(() => page.evaluate(() => Boolean(document.querySelector('[data-live-preview]'))).catch(() => false),
      'the live page after replacing the offline worker');
    await until(() => page.evaluate(async () => !(await navigator.serviceWorker.getRegistration())).catch(() => false),
      'the preview to unregister the offline worker');

    const html = path.join(root, 'index.html');
    await writeFile(html, (await readFile(html, 'utf8')).replace('<body>', '<body data-preview="updated">'));
    await until(() => page.evaluate(() => document.body?.dataset.preview === 'updated').catch(() => false), 'automatic reload after editing');
    assert.equal(await page.evaluate(() => location.hash), '#bracket');
    await page.contains('December 21 Pickleball Doubles');
  } finally {
    try { await browser?.close(); }
    finally {
      server?.close();
      if (path.dirname(root) === temp && path.basename(root).startsWith('pickleassist-live-')) {
        await rm(root, { recursive: true, force: true });
      }
    }
  }
});
