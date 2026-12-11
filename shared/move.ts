import { defineRpc } from '@getpaseo/plugin';
import { z } from 'zod';

export const workspaceSource = z.object({
  hostId: z.string().min(1),
  workspaceId: z.string().regex(/^wks_[a-z0-9]+$/i),
});

const project = z.object({ id: z.string(), name: z.string(), directory: z.string() });

export const moveErrorCode = z.enum([
  'wrongHost', 'windowsRequired', 'defaultIdRequired', 'daemonUnverified', 'toolsMissing',
  'invalidIndex', 'workspaceMissing', 'directoryRequired', 'linkedWorkspace', 'currentProjectMissing',
  'planChanged', 'alreadyScheduled', 'agentsRunning', 'statusUnavailable', 'processFailed',
]);
export type MoveErrorCode = z.infer<typeof moveErrorCode>;
const moveFailure = z.object({ error: moveErrorCode });

export const moveOptions = defineRpc({
  name: 'workspace-sidebar.move-options',
  input: workspaceSource,
  output: z.union([z.object({
    current: project,
    directory: z.string(),
    projects: z.array(project),
  }), moveFailure]),
});

export const moveWorkspace = defineRpc({
  name: 'workspace-sidebar.move',
  input: workspaceSource.extend({
    sourceProjectId: z.string(),
    targetProjectId: z.string(),
    waitForIdle: z.boolean().optional(),
    language: z.enum(['en', 'zh']).optional(),
  }),
  output: z.union([
    z.object({ scheduled: z.literal(true), jobId: z.string().uuid() }),
    z.object({ scheduled: z.literal(false), queued: z.literal(true), expiresAt: z.string() }),
    moveFailure,
  ]),
});

export const moveStatus = defineRpc({
  name: 'workspace-sidebar.move-status',
  input: z.object({ jobId: z.string().uuid() }),
  output: z.discriminatedUnion('status', [
    z.object({ status: z.literal('running') }),
    z.object({ status: z.literal('completed') }),
    z.object({ status: z.literal('failed'), error: moveErrorCode }),
  ]),
});
