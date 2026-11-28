import fs from 'node:fs/promises';
import path from 'node:path';

export async function resolveOutput(root, relative) {
  if (!relative || path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) throw new Error('Output path must be relative and stay in the workspace');
  const base = await fs.realpath(root);
  let current = base;
  const parts = relative.split(/[\\/]+/).filter(Boolean);
  for (const part of parts) {
    if (part === '.' || part === '..') throw new Error('Invalid path segment');
    current = path.join(current, part);
    try {
      const stat = await fs.lstat(current);
      if (stat.isSymbolicLink()) throw new Error('Symlink in output path');
      if (part !== parts.at(-1) && !stat.isDirectory()) throw new Error('Non-directory parent');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  if (current === base || !current.startsWith(base + path.sep)) throw new Error('Output outside workspace');
  return current;
}
