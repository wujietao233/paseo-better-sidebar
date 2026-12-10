import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, isAbsolute, join } from 'node:path';
import type { PluginHandlerContext } from '@getpaseo/plugin/server';

type Source = { hostId: string; workspaceId: string };
type Move = Source & { sourceProjectId: string; targetProjectId: string; waitForIdle?: boolean };
type Project = { id: string; name: string; directory: string };
type Plan = { workspace: { cwd: string }; current: Project; projects: Project[] };
let scheduled = false;
let queuedMove: ReturnType<typeof setTimeout> | undefined;
const waitMs = 15 * 60 * 1000;
type MoveStatus = { status: 'running' } | { status: 'completed' } | { status: 'failed'; message: string };
let lastJob: { id: string; result: MoveStatus } | undefined;

export async function getMoveStatus({ jobId }: { jobId: string }): Promise<MoveStatus> {
  if (lastJob?.id === jobId) return lastJob.result;
  return { status: 'failed', message: '无法查询这次移动。请在侧栏确认工作区归属。' };
}

async function runtime(source: Source, { paseo }: PluginHandlerContext) {
  if ((await paseo.hosts.list()).self.serverId !== source.hostId) {
    throw new Error('请在工作区所属的 Windows 主机上移动。');
  }
  const home = process.env.PASEO_HOME;
  const exe = process.execPath;
  if (process.platform !== 'win32' || !home || !isAbsolute(home) || basename(exe).toLowerCase() !== 'paseo.exe') {
    throw new Error('此功能需要本机的 Paseo Windows 桌面版。');
  }
  const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8').replace(/^\uFEFF/, ''));
  const root: unknown = config.plugins?.['paseo-better-sidebar']?.path;
  if (typeof root !== 'string' || !isAbsolute(root)) throw new Error('工作区移动需要以默认 ID 安装侧边栏增强。');
  const moveTool = join(root, 'tools', 'workspace-move.cjs');
  const launcher = join(root, 'tools', 'restart-and-move.ps1');
  const state = join(root, '.migration');
  const lock = JSON.parse(readFileSync(join(home, 'paseo.pid'), 'utf8'));
  if (!lock.desktopManaged || lock.serverId !== source.hostId || !Number.isSafeInteger(lock.pid) || lock.pid < 1) {
    throw new Error('无法确认当前桌面守护进程。');
  }
  if (!existsSync(moveTool) || !existsSync(launcher)) throw new Error('找不到项目目录中的迁移工具。');
  const tool = createRequire(moveTool)(moveTool) as { inspect(home: string, workspaceId: string): Plan };
  return { home, exe, moveTool, launcher, state, supervisor: lock.pid as number, plan: tool.inspect(home, source.workspaceId) };
}

export async function getMoveOptions(source: Source, context: PluginHandlerContext) {
  const { plan } = await runtime(source, context);
  return { current: plan.current, directory: plan.workspace.cwd, projects: plan.projects };
}

async function moveRuntime(source: Move, context: PluginHandlerContext) {
  const result = await runtime(source, context);
  if (result.plan.current.id !== source.sourceProjectId
    || !result.plan.projects.some(project => project.id === source.targetProjectId)) {
    throw new Error('项目归属或目标已变化，请重新预览。');
  }
  return result;
}

async function hasRunningAgents({ paseo }: PluginHandlerContext) {
  let cursor: string | undefined;
  do {
    const { entries, pageInfo } = await paseo.agents.list({
      filter: { includeArchived: false, includeInternal: true },
      page: { limit: 100, cursor },
    });
    if (entries.some(({ agent }) => agent.status === 'running' || agent.status === 'initializing')) return true;
    cursor = pageInfo.hasMore ? pageInfo.nextCursor ?? undefined : undefined;
  } while (cursor);
  return false;
}

async function startMove(source: Move, { home, exe, supervisor, moveTool, launcher, state }: Awaited<ReturnType<typeof moveRuntime>>) {
  const job: NonNullable<typeof lastJob> = { id: randomUUID(), result: { status: 'running' } };
  // Windows PowerShell needs a console-compatible launch. Detach the Node helper
  // so its PowerShell child can keep running after the daemon exits.
  const child = spawn(exe, [moveTool, '--launch'], {
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PASEO_MOVE_HOME: home,
      PASEO_MOVE_EXE: exe,
      PASEO_MOVE_SUPERVISOR: String(supervisor),
      PASEO_MOVE_WORKER: String(process.ppid),
      PASEO_MOVE_HOST: source.hostId,
      PASEO_MOVE_STATE: state,
      PASEO_MOVE_JOB: job.id,
      PASEO_MOVE_WORKSPACE: source.workspaceId,
      PASEO_MOVE_SOURCE: source.sourceProjectId,
      PASEO_MOVE_TARGET: source.targetProjectId,
    },
    cwd: dirname(launcher),
  });
  lastJob = job;
  child.once('exit', code => {
    scheduled = false;
    let lines: string[] = [];
    try {
      lines = readFileSync(join(state, 'last-move.log'), 'utf8').replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
    } catch {}
    const lastLine = lines[0]?.startsWith(job.id + ' ') ? lines.at(-1) : undefined;
    job.result = code === 0 && lastLine === '工作区索引已更新。'
      ? { status: 'completed' }
      : { status: 'failed', message: lastLine?.startsWith('错误：')
        ? lastLine.slice('错误：'.length)
        : `移动程序提前退出（退出码 ${code ?? '未知'}）。请查看 .migration/last-move.log。` };
  });
  await new Promise<void>((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
  child.unref();
  return job.id;
}

function queueLog(state: string, source: Move, message: string) {
  mkdirSync(state, { recursive: true });
  appendFileSync(join(state, 'move-queue.log'), `[${new Date().toISOString()}] ${source.workspaceId} → ${source.targetProjectId} ${message}\n`);
}

function waitUntilIdle(source: Move, context: PluginHandlerContext, expires: number, state: string) {
  const timer = setTimeout(async () => {
    try {
      if (Date.now() >= expires) throw new Error('等待空闲已超时，未执行移动。');
      const running = await hasRunningAgents(context);
      if (queuedMove !== timer) return;
      if (running) {
        waitUntilIdle(source, context, expires, state);
        return;
      }
      const configuration = await moveRuntime(source, context);
      if (queuedMove !== timer) return;
      if (Date.now() >= expires) throw new Error('等待空闲已超时，未执行移动。');
      queueLog(state, source, '本机已空闲，启动移动。');
      queuedMove = undefined;
      await startMove(source, configuration);
    } catch (error) {
      scheduled = false;
      queuedMove = undefined;
      try { queueLog(state, source, error instanceof Error ? error.message : String(error)); } catch {}
    }
  }, 5000);
  queuedMove = timer;
}

export function cancelQueuedMove() {
  if (!queuedMove) return;
  clearTimeout(queuedMove);
  queuedMove = undefined;
}

export async function scheduleMove(source: Move, context: PluginHandlerContext) {
  if (scheduled) throw new Error('已有移动任务正在处理。');
  scheduled = true;
  try {
    const configuration = await moveRuntime(source, context);
    if (!(await hasRunningAgents(context))) {
      const jobId = await startMove(source, configuration);
      return { scheduled: true as const, jobId };
    }
    if (!source.waitForIdle) throw new Error('本机仍有对话正在运行，请等这些对话结束后再移动。');
    const expires = Date.now() + waitMs;
    const expiresAt = new Date(expires).toISOString();
    const { state } = configuration;
    queueLog(state, source, `等待本机对话结束，到期时间 ${expiresAt}。`);
    waitUntilIdle(source, context, expires, state);
    return { scheduled: false as const, queued: true as const, expiresAt };
  } catch (error) {
    scheduled = false;
    throw error;
  }
}
