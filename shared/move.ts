import { defineRpc } from '@getpaseo/plugin';
import { z } from 'zod';

export const workspaceSource = z.object({
  hostId: z.string().min(1),
  workspaceId: z.string().regex(/^wks_[a-z0-9]+$/i),
});

const project = z.object({ id: z.string(), name: z.string(), directory: z.string() });

export const moveOptions = defineRpc({
  name: 'workspace-sidebar.move-options',
  input: workspaceSource,
  output: z.object({
    current: project,
    directory: z.string(),
    projects: z.array(project),
  }),
});

export const moveWorkspace = defineRpc({
  name: 'workspace-sidebar.move',
  input: workspaceSource.extend({
    sourceProjectId: z.string(),
    targetProjectId: z.string(),
    waitForIdle: z.boolean().optional(),
  }),
  output: z.discriminatedUnion('scheduled', [
    z.object({ scheduled: z.literal(true), jobId: z.string().uuid() }),
    z.object({ scheduled: z.literal(false), queued: z.literal(true), expiresAt: z.string() }),
  ]),
});

export const moveStatus = defineRpc({
  name: 'workspace-sidebar.move-status',
  input: z.object({ jobId: z.string().uuid() }),
  output: z.discriminatedUnion('status', [
    z.object({ status: z.literal('running') }),
    z.object({ status: z.literal('completed') }),
    z.object({ status: z.literal('failed'), message: z.string() }),
  ]),
});
