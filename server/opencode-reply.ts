import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { resolveHome } from './native-files';

type TextPart = {
  type: string;
  text?: string;
  ignored?: boolean;
  time?: { created?: number; completed?: number; start?: number; end?: number };
};

export async function getOpenCodeReplyTime(sessionId: string, dataHome: string | undefined): Promise<number> {
  const path = join(resolveHome(dataHome, '.local/share'), 'opencode', 'opencode.db');
  const wal = await stat(`${path}-wal`).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (wal) await stat(`${path}-shm`); // SQLite can read existing WAL sidecars without creating files.
  const url = pathToFileURL(path);
  url.searchParams.set('mode', 'ro');
  if (!wal) url.searchParams.set('immutable', '1');
  const db = new DatabaseSync(url, { readOnly: true });
  try {
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => row.name));
    if (tables.has('session_v2') && db.prepare('SELECT 1 FROM session_v2 WHERE id = ?').get(sessionId)) {
      const rows = db.prepare(`SELECT data, time_created FROM session_message
        WHERE session_id = ? AND type = 'assistant' ORDER BY seq DESC`).iterate(sessionId);
      for (const row of rows) {
        const message = JSON.parse(String(row.data));
        if (!Array.isArray(message.content)) continue;
        let timestamp = 0;
        for (const part of message.content as TextPart[]) {
          if (part?.type === 'text' && !part.ignored && part.text?.trim()) {
            timestamp = Math.max(timestamp, Number(part.time?.completed ?? part.time?.created ?? row.time_created));
          }
        }
        if (timestamp) return timestamp;
      }
      return 0;
    }
    if (tables.has('session') && db.prepare('SELECT 1 FROM session WHERE id = ?').get(sessionId)) {
      const rows = db.prepare(`SELECT part.data, message.time_created FROM message JOIN part ON part.message_id = message.id
        WHERE message.session_id = ? AND json_extract(message.data, '$.role') = 'assistant'
        AND json_extract(part.data, '$.type') = 'text' ORDER BY message.time_created DESC, part.time_created DESC`).iterate(sessionId);
      for (const row of rows) {
        const part = JSON.parse(String(row.data));
        if (!part.ignored && typeof part.text === 'string' && part.text.trim()) {
          return Number(part.time?.end ?? part.time?.start ?? row.time_created);
        }
      }
      return 0;
    }
    throw new Error('找不到 OpenCode 原始会话');
  } finally {
    db.close();
  }
}
