import { open, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export async function openRecord(root: string, parts: string[]) {
  for (const directory of await readdir(root, { withFileTypes: true })) {
    if (!directory.isDirectory()) continue;
    try {
      return await open(join(root, directory.name, ...parts), 'r');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  throw new Error('找不到会话记录');
}

export function resolveHome(value: string | undefined, fallback: string): string {
  const home = value?.trim();
  if (!home) return join(homedir(), fallback);
  if (home === '~') return homedir();
  if (home.startsWith('~/') || home.startsWith('~\\')) return join(homedir(), home.slice(2));
  return resolve(home);
}
