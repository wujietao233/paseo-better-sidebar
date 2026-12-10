import type { PluginServerContext } from '@getpaseo/plugin/server';
import { moveOptions, moveStatus, moveWorkspace } from './shared/move';
import { getMoveOptions, getMoveStatus, scheduleMove, cancelQueuedMove } from './server/move';
import { workspaceReplyTimes } from './shared/native-reply';
import { getWorkspaceReplyTimes } from './server/native-reply';

export default function contribute(server: PluginServerContext) {
  server.handle(moveOptions, getMoveOptions);
  server.handle(moveWorkspace, scheduleMove);
  server.handle(moveStatus, getMoveStatus);
  server.handle(workspaceReplyTimes, getWorkspaceReplyTimes);
  return cancelQueuedMove;
}
