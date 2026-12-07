import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';

const source = new URL('../dist/', import.meta.url);
const output = new URL('../public/', import.meta.url);
const domainRouting = process.argv.includes('--domain-routing');
await mkdir(output, { recursive: true });
await rm(new URL(domainRouting ? 'index.html' : 'grantt.html', output), { force: true });
for (const file of await readdir(source, { withFileTypes: true })) {
  if (!file.isFile()) continue;
  const destination = domainRouting && file.name === 'index.html' ? 'grantt.html' : file.name;
  await copyFile(new URL(file.name, source), new URL(destination, output));
}
