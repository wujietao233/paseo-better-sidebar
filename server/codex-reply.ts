import { glob, open } from 'node:fs/promises';
import { join } from 'node:path';
import { activityTimestamp } from '../shared/activity';

const threadIdPattern = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;
const threadIdOnly = new RegExp(`^${threadIdPattern.source}$`, 'i');
const rolloutName = new RegExp(`-(${threadIdPattern.source})\\.jsonl$`, 'i');
const indexes = new Map<string, { at: number; files: Promise<Map<string, string>> }>();

async function indexRollouts(home: string) {
  const files = new Map<string, string>();
  for (const folder of ['archived_sessions', 'sessions']) {
    for await (const path of glob(`${folder}/**/rollout-*.jsonl`, { cwd: home })) {
      const id = rolloutName.exec(path)?.[1];
      if (id) files.set(id.toLowerCase(), join(home, path));
    }
  }
  return files;
}

async function findRollout(home: string, id: string) {
  const cached = indexes.get(home);
  if (cached) {
    const file = (await cached.files).get(id);
    if (file || Date.now() - cached.at < 15000) return file;
    if (indexes.get(home) !== cached) return (await indexes.get(home)?.files)?.get(id);
  }
  const files = indexRollouts(home);
  indexes.set(home, { at: Date.now(), files });
  return (await files).get(id);
}

export async function getCodexReplyTime(home: string, thread: string): Promise<number> {
  if (!threadIdOnly.test(thread)) throw new Error('Codex 会话标识无效');
  const path = await findRollout(home, thread.toLowerCase());
  if (!path) throw new Error('找不到 Codex 原始会话');
  const file = await open(path, 'r').catch(error => {
    if (error.code === 'ENOENT') indexes.delete(home);
    throw error;
  });
  try {
    let { size: offset } = await file.stat();
    let fragments: Buffer[] = [];
    let rolledBackTurns = 0;
    const chunk = Buffer.alloc(64 * 1024);
    // Read backwards so old, large sessions cost only as much as their latest reply.
    while (offset > 0) {
      const length = Math.min(chunk.length, offset);
      offset -= length;
      const { bytesRead } = await file.read(chunk, 0, length, offset);
      if (bytesRead !== length) throw new Error('Codex 会话正在更新');
      let end = length;
      for (let start = length - 1; start >= -1; start--) {
        if (start >= 0 && chunk[start] !== 10) continue;
        if (start === -1 && offset > 0) {
          if (end) fragments.push(Buffer.from(chunk.subarray(0, end)));
          break;
        }
        const head = chunk.subarray(start + 1, end);
        end = start;
        const line = fragments.length
          ? Buffer.concat([head, ...fragments.reverse()]).toString('utf8')
          : head.toString('utf8');
        fragments = [];
        if (!line.includes('"assistant"') && !line.includes('"agent_message"')
          && !line.includes('"thread_rolled_back"') && !(rolledBackTurns && line.includes('"task_started"'))) continue;
        let row;
        try { row = JSON.parse(line.replace(/^\uFEFF/, '')); }
        catch { continue; } // Codex may be appending the last line.
        const item = row.payload;
        if (row.type === 'event_msg' && item?.type === 'thread_rolled_back') {
          rolledBackTurns += Math.max(0, Number(item.num_turns) || 0);
        } else if (rolledBackTurns) {
          if (row.type === 'event_msg' && item?.type === 'task_started') rolledBackTurns--;
        } else if ((item?.phase == null || item.phase === 'final_answer')
          && ((row.type === 'response_item' && item?.type === 'message' && item.role === 'assistant'
          && Array.isArray(item.content) && item.content.some((part: { type?: string; text?: string }) =>
            part?.type === 'output_text' && typeof part.text === 'string' && part.text.trim()))
          || (row.type === 'event_msg' && item?.type === 'agent_message'
            && typeof item.message === 'string' && item.message.trim()))) {
          const timestamp = activityTimestamp(row.timestamp);
          if (timestamp) return timestamp;
        }
      }
    }
    return 0;
  } finally {
    await file.close();
  }
}
