import { cp, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const files = ['index.html', 'manifest.webmanifest', 'sw.js'];
for (const folder of ['assets', 'css', 'js', 'data']) {
  for (const file of await readdir(folder, { recursive: true })) {
    const source = path.join(folder, file);
    if ((await stat(source)).isFile()) files.push(source);
  }
}
files.sort();
const hash = createHash('sha256');
let size = 0;
for (const file of files) {
  const bytes = await readFile(file);
  hash.update(file).update(bytes);
  size += bytes.length;
  const output = path.join('dist', file);
  await mkdir(path.dirname(output), { recursive: true });
  await cp(file, output);
}
const version = hash.digest('hex').slice(0, 12);
const worker = await readFile('sw.js', 'utf8');
const assets = ['./', ...files.filter(file => file !== 'sw.js').map(file => `./${file.replaceAll('\\', '/')}`)];
await writeFile('dist/sw.js', worker.replace(/'dev-v\d+'/, JSON.stringify(version))
  .replace(/const assets = \[[\s\S]*?\];/, `const assets = ${JSON.stringify(assets)};`));
console.log(`Built ${files.length} files (${size.toLocaleString('en-US')} bytes) in dist/ · ${version}`);
