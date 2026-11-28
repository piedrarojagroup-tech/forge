import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { webPage } from './page.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const output = await webPage();
for (const match of output.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(match[1]);
const filename = path.resolve(root, '../../FORGE.html');
await fs.writeFile(filename, output);
console.log(`Standalone browser prototype built: ${filename}`);
