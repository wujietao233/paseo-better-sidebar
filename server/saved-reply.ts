import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hasNativeReplyTime, isCodexProvider, isDshProvider } from '../shared/native-providers';
import { resolveHome } from './native-files';
import { getCodexReplyTime } from './codex-reply';
import { getDshReplyTime } from './dsh';
import { getOpenCodeReplyTime } from './opencode-reply';

type ProviderConfig = Record<string, { extends?: string; env?: Record<string, string> }>;
export type SavedAgent = {
  id: string;
  provider: string;
  workspaceId?: string;
  persistence?: { nativeHandle?: string; sessionId?: string };
  lastUserMessageAt?: string | null;
  archivedAt?: string | null;
  background?: boolean;
  internal?: boolean;
};

export async function readSavedReplies(home: string) {
  const providers = await readProviderConfig(home);
  const root = join(home, 'agents');
  const timestamps: Record<string, number | null> = {};
  const workspaces: Record<string, number | null> = {};
  for (const project of await readdir(root, { withFileTypes: true })) {
    if (!project.isDirectory()) continue;
    const directory = join(root, project.name);
    for (const name of await readdir(directory)) {
      if (!name.endsWith('.json')) continue;
      let agent: SavedAgent;
      try {
        agent = JSON.parse((await readFile(join(directory, name), 'utf8')).replace(/^\uFEFF/, ''));
      } catch {
        continue;
      }
      if (agent.id + '.json' !== name || agent.archivedAt || agent.background || agent.internal) continue;
      if (typeof agent.provider !== 'string' || !hasNativeReplyTime(agent.provider)) continue;
      const time = await readSavedReplyTime(agent, providers).catch(() => null);
      timestamps[agent.id] = time;
      if (!agent.workspaceId) continue;
      const previous = workspaces[agent.workspaceId];
      workspaces[agent.workspaceId] = time === null
        ? (previous ?? 0) > 0 ? previous : null
        : time === 0 && previous === null ? null : Math.max(previous ?? 0, time);
    }
  }
  return { timestamps, workspaces };
}

export async function readProviderConfig(home: string): Promise<ProviderConfig> {
  const config = JSON.parse((await readFile(join(home, 'config.json'), 'utf8')).replace(/^\uFEFF/, ''));
  return config.agents?.providers ?? {};
}

export async function readSavedReplyTime(agent: SavedAgent, providers: ProviderConfig): Promise<number | null> {
  const provider = agent.provider;
  if (typeof provider !== 'string' || !hasNativeReplyTime(provider)) return null;
  const sessionId = agent.persistence?.nativeHandle ?? agent.persistence?.sessionId;
  if (typeof sessionId !== 'string') {
    if (!agent.lastUserMessageAt) return 0;
    throw new Error('找不到对应的服务商会话');
  }
  function providerEnv(key: string) {
    const visited = new Set<string>();
    for (let current: string | undefined = provider; current && !visited.has(current); current = providers[current]?.extends) {
      visited.add(current);
      const value = providers[current]?.env?.[key];
      if (typeof value === 'string' && value.trim()) return value;
    }
    return process.env[key];
  }
  if (isCodexProvider(provider)) return getCodexReplyTime(resolveHome(providerEnv('CODEX_HOME'), '.codex'), sessionId);
  if (isDshProvider(provider)) return getDshReplyTime(sessionId, providerEnv('DSH_HOME'));
  return getOpenCodeReplyTime(sessionId, providerEnv('XDG_DATA_HOME'));
}
