// The Paseo daemon caches both indexes. Apply only after its desktop and daemon have exited.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function registryFile(home, name) {
  return path.join(home, 'projects', name + '.json');
}

function moveError(code, message) {
  return Object.assign(new Error(message), { moveError: code });
}

function readIndex(home, name) {
  const file = registryFile(home, name);
  const raw = fs.readFileSync(file, 'utf8');
  const entries = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!Array.isArray(entries)) throw moveError('invalidIndex', 'Paseo 的项目索引格式不受支持。');
  return { file, raw, entries };
}

function projectInfo(project) {
  return {
    id: project.projectId,
    name: project.customName || project.displayName || project.rootPath,
    directory: project.rootPath,
  };
}

function inspect(home, workspaceId) {
  const index = readIndex(home, 'workspaces');
  const workspace = index.entries.find(entry => entry.workspaceId === workspaceId);
  if (!workspace || workspace.archivedAt) throw moveError('workspaceMissing', '工作区已归档或不存在。');
  if (workspace.kind !== 'directory') throw moveError('directoryRequired', '此版本支持迁移普通目录工作区。');
  if (workspace.parentWorkspaceId || index.entries.some(entry => entry.parentWorkspaceId === workspaceId)) {
    throw moveError('linkedWorkspace', '此工作区关联了父级或子级工作区，暂不支持单独移动。');
  }
  const projects = readIndex(home, 'projects').entries.filter(project => !project.archivedAt);
  const current = projects.find(project => project.projectId === workspace.projectId);
  if (!current) throw moveError('currentProjectMissing', '找不到工作区当前所属的项目。');
  return {
    index, workspace, current: projectInfo(current),
    projects: projects.filter(project => project.projectId !== current.projectId && project.kind === 'non_git')
      .map(projectInfo).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN') || a.directory.localeCompare(b.directory, 'zh-CN')),
  };
}

function apply(home, workspaceId, sourceProjectId, targetProjectId, stateDir) {
  const { index, workspace, current, projects } = inspect(home, workspaceId);
  if (current.id !== sourceProjectId) throw new Error('工作区归属已变化，请重新选择目标项目。');
  if (!projects.some(project => project.id === targetProjectId)) throw new Error('目标普通目录项目已归档或不存在。');
  const backup = path.join(stateDir, 'workspaces-' + randomUUID() + '.json');
  fs.writeFileSync(backup, index.raw, { flag: 'wx' });
  workspace.projectId = targetProjectId;
  workspace.updatedAt = new Date().toISOString();
  const temporary = index.file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temporary, JSON.stringify(index.entries, null, 2) + '\n', { flag: 'wx' });
    if (fs.readFileSync(index.file, 'utf8') !== index.raw) throw new Error('工作区索引仍在更新，本次移动已停止。');
    fs.renameSync(temporary, index.file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return { backup };
}

module.exports = { inspect, apply };

if (require.main === module) {
  try {
    if (process.argv[2] === '--launch') {
      const { spawn, spawnSync } = require('node:child_process');
      const powershell = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const result = spawnSync(powershell, [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
        path.join(__dirname, 'restart-and-move.ps1'),
      ], { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      if (result.error) throw result.error;
      process.exitCode = result.status ?? 1;
      if (result.stdout?.trim() === 'PASEO_REOPEN_DESKTOP') {
        // Relaunch outside the Windows job that owns the PowerShell process.
        const env = { ...process.env };
        for (const key of Object.keys(env)) {
          if (/^(ELECTRON_RUN_AS_NODE|PASEO_AGENT_ID|PASEO_WORKSPACE_ID|PASEO_HOST|PASEO_MOVE_.*)$/i.test(key)) delete env[key];
        }
        const exe = process.env.PASEO_MOVE_EXE;
        const desktop = spawn(exe, [], { cwd: path.dirname(exe), env, detached: true, stdio: 'ignore' });
        desktop.once('error', error => {
          process.exitCode = 1;
          fs.appendFileSync(path.join(process.env.PASEO_MOVE_STATE, 'last-move.log'), `错误：无法重新打开 Paseo。 ${error.message}\n`, 'utf8');
        });
        desktop.unref();
      }
      return;
    }
    const { PASEO_MOVE_HOME, PASEO_MOVE_WORKSPACE, PASEO_MOVE_SOURCE, PASEO_MOVE_TARGET, PASEO_MOVE_STATE } = process.env;
    if (![PASEO_MOVE_HOME, PASEO_MOVE_WORKSPACE, PASEO_MOVE_SOURCE, PASEO_MOVE_TARGET, PASEO_MOVE_STATE].every(Boolean)) {
      throw new Error('缺少移动参数。');
    }
    const result = apply(PASEO_MOVE_HOME, PASEO_MOVE_WORKSPACE, PASEO_MOVE_SOURCE, PASEO_MOVE_TARGET, PASEO_MOVE_STATE);
    process.stdout.write(result.backup);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
