import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const argument = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1];
};
const root = await realpath(resolve(argument('--root', '.')));
const host = argument('--host', '127.0.0.1');
const port = Number(argument('--port', '4173'));
const live = process.argv.includes('--live');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

function isPublishedFile(file) {
  const name = relative(root, file);
  return !isAbsolute(name) && !name.startsWith('..' + sep) && Object.hasOwn(types, extname(file)) &&
    (/^(index\.html|sw\.js|manifest\.webmanifest)$/.test(name) || /^(assets|css|js|data)[\\/]/.test(name));
}

async function previewVersion() {
  const files = ['index.html', 'manifest.webmanifest'];
  for (const folder of ['assets', 'css', 'js', 'data']) {
    for (const entry of await readdir(join(root, folder), { recursive: true, withFileTypes: true })) {
      if (entry.isFile()) files.push(join(entry.parentPath, entry.name));
    }
  }
  const fingerprint = await Promise.all(files.sort().map(async file => {
    const { mtimeMs, size } = await stat(resolve(root, file));
    return [file, mtimeMs, size];
  }));
  return createHash('sha256').update(JSON.stringify(fingerprint)).digest('hex').slice(0, 12);
}

const previewScript = `
const version = new URL(document.currentScript.src).searchParams.get('v');
navigator.serviceWorker?.getRegistration().then(registration => registration?.unregister()).catch(() => {});
async function checkPreview() {
  try {
    const response = await fetch('/_preview-version', { cache: 'no-store' });
    if (response.ok && await response.text() !== version) {
      location.reload();
      return;
    }
  } catch {
    // Keep the current page open while the preview server restarts.
  }
  setTimeout(checkPreview, 1000);
}
setTimeout(checkPreview, 1000);
`;

// Replace an older offline worker when this origin switches to the live preview.
const retirePreviewWorker = `
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
`;

const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (live && pathname === '/_preview-version') {
      const version = await previewVersion();
      response.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      response.end(version);
      return;
    }
    if (live && (pathname === '/_preview.js' || pathname === '/sw.js')) {
      response.writeHead(200, { 'Content-Type': types['.js'], 'Cache-Control': 'no-store' });
      response.end(pathname === '/sw.js' ? retirePreviewWorker : previewScript);
      return;
    }
    const file = resolve(root, `.${pathname.endsWith('/') ? `${pathname}index.html` : pathname}`);
    if (!isPublishedFile(file)) {
      response.writeHead(404).end();
      return;
    }
    const resolvedFile = await realpath(file);
    if (!isPublishedFile(resolvedFile) || !(await stat(resolvedFile)).isFile()) {
      response.writeHead(404).end();
      return;
    }
    let body = await readFile(resolvedFile);
    if (live && relative(root, file) === 'index.html') {
      const script = `<script src="./_preview.js?v=${await previewVersion()}" data-live-preview defer></script>`;
      body = body.toString('utf8').replace('</head>', `  ${script}\n</head>`);
    }
    response.writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': live ? 'no-store' : 'no-cache',
      'X-Content-Type-Options': 'nosniff', 'Content-Length': body.length });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404).end();
  }
});
server.listen(port, host, () => console.log(`PickleAssist http://${host}:${server.address().port}/`));
