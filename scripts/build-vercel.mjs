import { copyFile, mkdir, readdir } from 'node:fs/promises';

const source = new URL('../dist/', import.meta.url);
const output = new URL('../public/', import.meta.url);
await mkdir(output, { recursive: true });
for (const file of await readdir(source, { withFileTypes: true })) {
  if (file.isFile()) await copyFile(new URL(file.name, source), new URL(file.name, output));
}
