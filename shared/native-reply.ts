import { defineRpc } from '@getpaseo/plugin';
import { z } from 'zod';

export const workspaceReplyTimes = defineRpc({
  name: 'workspace-sidebar.workspace-reply-times',
  input: z.object({ hostId: z.string() }),
  output: z.object({ timestamps: z.record(z.string(), z.number().nonnegative().nullable()).nullable() }),
});
