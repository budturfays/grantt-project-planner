import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';

const source = new URL('../dist/', import.meta.url);
const output = new URL('../public/', import.meta.url);
const domainRouting = process.argv.includes('--domain-routing');
await mkdir(output, { recursive: true });
await rm(new URL(domainRouting ? 'index.html' : 'grantt.html', output), { force: true });
for (const file of await readdir(source, { withFileTypes: true })) {
  if (!file.isFile()) continue;
  const input = new URL(file.name, source);
  if (domainRouting && file.name === 'index.html') {
    const html = await readFile(input, 'utf8');
    await writeFile(new URL('grantt.html', output),
      html.replace('</head>', '<meta name="robots" content="noindex">\n</head>'));
  } else {
    await copyFile(input, new URL(file.name, output));
  }
}
const {buildOffline}=await import('./build-offline.mjs');
await buildOffline(output,domainRouting?'grantt.html':'index.html');
