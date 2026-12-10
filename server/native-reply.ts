import type { PluginHandlerContext } from '@getpaseo/plugin/server';
import { readSavedReplies } from './saved-reply';

let workspaceSnapshot: { timestamps: Record<string, number | null>; loadedAt: number } | undefined;
let workspaceRefresh: Promise<NonNullable<typeof workspaceSnapshot>> | undefined;

export async function getWorkspaceReplyTimes({ hostId }: { hostId: string }, { paseo }: PluginHandlerContext) {
  if ((await paseo.hosts.list()).self.serverId !== hostId) {
    return { timestamps: null };
  }
  const home = process.env.PASEO_HOME;
  if (!home) throw new Error('找不到 Paseo 数据目录');
  if (workspaceSnapshot && Date.now() - workspaceSnapshot.loadedAt < 3000) return workspaceSnapshot;
  return workspaceRefresh ??= readSavedReplies(home).then(({ workspaces }) => {
    return workspaceSnapshot = { timestamps: workspaces, loadedAt: Date.now() };
  }).finally(() => { workspaceRefresh = undefined; });
}
