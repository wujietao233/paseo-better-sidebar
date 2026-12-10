const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { apply, inspect } = require('./workspace-move.cjs');

function fixture(t) {
  const home = fs.mkdtempSync(path.join(__dirname, '.test-'));
  t.after(() => fs.rmSync(home, { recursive: true }));
  const projects = path.join(home, 'projects');
  fs.mkdirSync(projects);
  fs.writeFileSync(path.join(projects, 'projects.json'), JSON.stringify([
    { projectId: 'from', displayName: '原项目', rootPath: 'F:/Source', kind: 'non_git' },
    { projectId: 'to', customName: '目标项目', rootPath: 'F:/Target', kind: 'non_git' },
    { projectId: 'archived', rootPath: 'F:/Archived', kind: 'non_git', archivedAt: '2026-11-01' },
    { projectId: 'git', rootPath: 'F:/Git', kind: 'git' },
  ]));
  const index = path.join(projects, 'workspaces.json');
  const records = [
    { workspaceId: 'wks_move', projectId: 'from', cwd: 'F:/Source', kind: 'directory', title: '三条对话', metadata: { note: '保留' } },
    { workspaceId: 'wks_other', projectId: 'from', cwd: 'F:/Source', kind: 'directory' },
    { workspaceId: 'wks_git', projectId: 'git', cwd: 'F:/Git', kind: 'worktree' },
  ];
  const write = () => fs.writeFileSync(index, JSON.stringify(records));
  write();
  const sessions = path.join(home, 'agents');
  fs.mkdirSync(sessions);
  for (let i = 0; i < 3; i++) fs.writeFileSync(path.join(sessions, i + '.json'), JSON.stringify({ workspaceId: 'wks_move', id: i, history: ['消息'] }));
  return { home, index, records, sessions, write };
}

test('moves the original workspace and leaves its directory, sessions and other rows intact', t => {
  const { home, index, records, sessions } = fixture(t);
  const before = fs.readFileSync(index, 'utf8');
  const transcripts = fs.readdirSync(sessions).map(name => fs.readFileSync(path.join(sessions, name), 'utf8'));
  assert.deepEqual(inspect(home, 'wks_move').projects, [{ id: 'to', name: '目标项目', directory: 'F:/Target' }]);
  const { backup } = apply(home, 'wks_move', 'from', 'to', home);
  const [moved, ...others] = JSON.parse(fs.readFileSync(index, 'utf8'));
  assert.deepEqual(moved, { ...records[0], projectId: 'to', updatedAt: moved.updatedAt });
  assert.ok(Number.isFinite(Date.parse(moved.updatedAt)));
  assert.deepEqual(others, records.slice(1));
  assert.deepEqual(fs.readdirSync(sessions).map(name => fs.readFileSync(path.join(sessions, name), 'utf8')), transcripts);
  assert.equal(fs.readFileSync(backup, 'utf8'), before);
});

test('rejects stale sources, unavailable projects and linked workspaces before writing', t => {
  const { home, index, records, write } = fixture(t);
  const before = fs.readFileSync(index, 'utf8');
  assert.throws(() => apply(home, 'wks_move', 'wrong', 'to', home), /归属已变化/);
  assert.throws(() => apply(home, 'wks_move', 'from', 'archived', home), /目标普通目录项目/);
  assert.throws(() => inspect(home, 'wks_git'), /普通目录工作区/);
  assert.equal(fs.readFileSync(index, 'utf8'), before);
  records[1].parentWorkspaceId = 'wks_move';
  write();
  assert.throws(() => inspect(home, 'wks_move'), /父级或子级/);
  assert.throws(() => inspect(home, 'wks_other'), /父级或子级/);
});

test('the Windows launcher runs after its parent exits and logs startup failures', {
  skip: process.platform !== 'win32',
  timeout: 15000,
}, async t => {
  const { home } = fixture(t);
  const tool = path.join(__dirname, 'workspace-move.cjs');
  const parent = spawnSync(process.execPath, ['-e', `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, [process.argv[1], '--launch'], {
      detached: true, windowsHide: true, stdio: 'ignore',
    });
    child.unref();
  `, tool], {
    timeout: 5000,
    env: {
      ...process.env,
      PASEO_MOVE_HOME: home,
      PASEO_MOVE_STATE: home,
      PASEO_MOVE_EXE: process.execPath,
      PASEO_MOVE_SUPERVISOR: '1',
      PASEO_MOVE_WORKER: '2',
      PASEO_MOVE_JOB: 'test-launcher',
      PASEO_MOVE_WORKSPACE: 'wks_move',
      PASEO_MOVE_TARGET: 'to',
    },
  });
  assert.equal(parent.status, 0, parent.error?.message || parent.stderr?.toString());

  const log = path.join(home, 'last-move.log');
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const output = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
    if (output.includes('错误：')) {
      assert.match(output, /^\uFEFF?test-launcher /);
      assert.match(output, /paseo\.pid/);
      return;
    }
    await delay(100);
  }
  assert.fail('The launcher did not report the missing daemon lock');
});
