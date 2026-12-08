import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function until(probe, description, timeout = 8000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await probe();
    if (result) return result;
    await sleep(30);
  }
  assert.fail('Timed out waiting for ' + description);
}

export async function startServer(root = process.env.PICKLEASSIST_TEST_ROOT, { port = 0, live = false } = {}) {
  const args = ['scripts/serve.js', '--port', String(port)];
  if (root) args.push('--root', root);
  if (live) args.push('--live');
  const server = spawn(process.execPath, args, {
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true,
  });
  let output = '';
  server.stdout.on('data', (chunk) => { output += chunk; });
  try {
    const url = await until(() => {
      assert.equal(server.exitCode, null, 'Development server exited: ' + output);
      return output.match(/http:\/\/127\.0\.0\.1:\d+\/?/)?.[0];
    }, 'the development server URL');
    return { url: new URL(url), close() { server.kill(); } };
  } catch (error) {
    server.kill();
    throw error;
  }
}

async function chromiumPath() {
  const candidates = [
    process.env.PICKLEASSIST_BROWSER,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ];
  for (const candidate of candidates.filter(Boolean)) {
    if (await access(candidate).then(() => true, () => false)) return candidate;
  }
  throw new Error('Install Chrome or Edge, or set PICKLEASSIST_BROWSER to a Chromium executable.');
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const pending = new Map();
  const events = [];
  let nextId = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method) events.push(message);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(request.method + ': ' + message.error.message));
    else request.resolve(message.result);
  });
  socket.addEventListener('close', () => {
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(new Error('Browser disconnected during ' + request.method));
    }
    pending.clear();
  });
  return {
    events,
    close: () => socket.close(),
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++nextId;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error('Browser command timed out: ' + method));
        }, 10000);
        pending.set(id, { method, resolve, reject, timer });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
  };
}

export async function openChromium() {
  const executable = await chromiumPath();
  const parent = await realpath(tmpdir());
  const profile = await mkdtemp(path.join(parent, 'pickleassist-browser-'));
  let browser;
  let browserConnection;
  let output = '';
  async function stop() {
    try {
      if (browserConnection) await browserConnection.send('Browser.close').catch(() => {});
      if (browser && browser.exitCode === null && browser.signalCode === null) browser.kill();
      if (browser) {
        await until(() => browser.exitCode !== null || browser.signalCode !== null, 'browser exit');
      }
    } finally {
      browserConnection?.close();
      const resolvedProfile = await realpath(profile).catch(() => null);
      if (resolvedProfile && path.dirname(resolvedProfile) === parent && path.basename(resolvedProfile).startsWith('pickleassist-browser-')) {
        await rm(resolvedProfile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
      }
    }
  }
  try {
    browser = spawn(executable, [
      '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--disable-extensions', '--disable-sync',
      '--user-data-dir=' + profile, 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    browser.stderr.on('data', (chunk) => { output += chunk; });
    let spawnError;
    browser.on('error', (error) => { spawnError = error; });
    const portFile = await until(async () => {
      if (spawnError) throw spawnError;
      assert.equal(browser.exitCode, null, 'Chromium exited: ' + output);
      const content = await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
      return /^\d+\s+\/devtools\/browser\//.test(content) && content.trim().split(/\r?\n/);
    }, 'Chromium DevTools');
    const [port, browserPath] = portFile;
    const endpoint = '127.0.0.1:' + port;
    browserConnection = await connect('ws://' + endpoint + browserPath);
    return {
      close: stop,
      async page() {
        const response = await fetch('http://' + endpoint + '/json/new?about:blank', { method: 'PUT' });
        assert.ok(response.ok, 'Chromium can create a new tab');
        const target = await response.json();
        const connection = await connect(target.webSocketDebuggerUrl);
        const { send, events } = connection;
        await Promise.all([
          send('Runtime.enable'), send('Page.enable'), send('Network.enable'), send('Log.enable'),
        ]);
        async function evaluate(fn, ...args) {
          const expression = '(' + fn + ')(...' + JSON.stringify(args) + ')';
          const result = await send('Runtime.evaluate', {
            expression, returnByValue: true, awaitPromise: true,
          });
          if (result.exceptionDetails) {
            throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
          }
          return result.result.value;
        }
        return {
          send, events, evaluate,
          async visit(url) {
            const result = await send('Page.navigate', { url: String(url) });
            assert.equal(result.errorText, undefined, 'Navigate to ' + url);
            await until(async () => {
              try {
                return await evaluate((expected) => location.href === expected && document.readyState !== 'loading', String(url));
              } catch (error) {
                if (/execution context|inspected target navigated/i.test(error.message)) return false;
                throw error;
              }
            }, 'page navigation to ' + url);
          },
          async click(selector) {
            return this.clickWhere(selector, null);
          },
          async clickText(text) {
            return this.clickWhere('a, button, input[type="submit"]', text);
          },
          async clickWhere(selector, label) {
            const point = await until(() => evaluate((query, name) => {
              const candidates = [...document.querySelectorAll(query)];
              const element = candidates.find((node) => {
                const text = node.getAttribute('aria-label') ?? node.textContent.trim();
                return (!name || text.toLowerCase() === name.toLowerCase())
                  && !node.disabled && node.getClientRects().length;
              });
              if (!element) return null;
              element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
              const rect = element.getBoundingClientRect();
              const x = rect.left + rect.width / 2;
              const y = rect.top + rect.height / 2;
              const hit = document.elementFromPoint(x, y);
              return hit && element.contains(hit) ? { x, y } : null;
            }, selector, label), label ?? selector);
            await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
            await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
          },
          async setValue(selector, value) {
            const found = await evaluate((query, input) => {
              const field = document.querySelector(query);
              if (!field) return false;
              if (typeof input === 'boolean') field.checked = input;
              else field.value = input;
              field.dispatchEvent(new Event('input', { bubbles: true }));
              field.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            }, selector, value);
            assert.ok(found, 'Form field exists: ' + selector);
          },
          async contains(text) {
            await until(() => evaluate((part) => document.body.innerText.toLowerCase().includes(part.toLowerCase()), text), 'visible text ' + text);
          },
          async exists(selector) {
            return evaluate((query) => [...document.querySelectorAll(query)].some(
              (node) => !node.disabled && node.getClientRects().length,
            ), selector);
          },
          async pressTab() {
            const key = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 };
            await send('Input.dispatchKeyEvent', { type: 'keyDown', ...key });
            await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
          },
          async download(action, extension) {
            const downloadPath = await mkdtemp(path.join(profile, 'download-'));
            await browserConnection.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath });
            await action();
            const filename = await until(async () => (await readdir(downloadPath)).find(
              (file) => file.endsWith(extension),
            ), 'the downloaded ' + extension + ' file');
            return path.join(downloadPath, filename);
          },
          async selectFile(selector, content, filename = 'backup.json') {
            const filePath = path.join(await mkdtemp(path.join(profile, 'upload-')), filename);
            await writeFile(filePath, content);
            const { root } = await send('DOM.getDocument');
            const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
            assert.ok(nodeId, 'File input exists: ' + selector);
            await send('DOM.setFileInputFiles', { nodeId, files: [filePath] });
          },
          async size(width, height, mobile = true) {
            await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
            await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
          },
          async offline(offline) {
            await send('Network.emulateNetworkConditions', {
              offline, latency: 0, downloadThroughput: offline ? 0 : -1, uploadThroughput: offline ? 0 : -1,
            });
          },
          async screenshot(name) {
            const directory = path.resolve('test-results', 'screenshots');
            await mkdir(directory, { recursive: true });
            await evaluate(() => window.scrollTo(0, 0));
            const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
            await writeFile(path.join(directory, name + '.png'), Buffer.from(data, 'base64'));
          },
          async close() {
            connection.close();
            await browserConnection.send('Target.closeTarget', { targetId: target.id });
          },
        };
      },
    };
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  }
}
