import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { openRecord, resolveHome } from './native-files';

const maxCompressedBytes = 16 * 1024 * 1024;
const maxTextBytes = 64 * 1024 * 1024;
const sessionFile = 'session.v4.jsonl.zstd';

export function readDshReplyTime(compressed: Buffer, sessionId: string): number {
  const frames: Buffer[] = [];
  let size = 0;
  for (let offset = 0; offset < compressed.length;) {
    // DSH appends independent Zstandard frames. Node decodes one frame per call.
    const { buffer, engine } = zstdDecompressSync(compressed.subarray(offset), {
      info: true,
      maxOutputLength: Math.max(1, maxTextBytes - size),
    }) as unknown as { buffer: Buffer; engine: { bytesWritten: number } };
    const consumed = engine.bytesWritten;
    size += buffer.length;
    if (consumed <= 0 || consumed > compressed.length - offset || size > maxTextBytes) {
      throw new Error('无法解压 DSH 会话记录');
    }
    frames.push(buffer);
    offset += consumed;
  }
  const lines = Buffer.concat(frames, size).toString('utf8').trimEnd().split('\n');
  const header = JSON.parse(lines[0]);
  if (header.type !== 'session' || header.version !== 4 || header.id !== sessionId) {
    throw new Error('DSH 会话记录与当前对话不匹配');
  }
  let latest = 0;
  for (const line of lines.slice(1)) {
    const event = JSON.parse(line);
    if (event.type !== 'assistant/message' || !Number.isFinite(event.time)
      || (event.surfaceOp !== undefined && event.surfaceOp !== 'append')) continue;
    const content = event.data?.message?.content;
    if (Array.isArray(content) && content.some(block =>
      block?.type === 'text' && typeof block.text === 'string' && block.text.trim())) {
      latest = Math.max(latest, event.time);
    }
  }
  return latest;
}

export async function getDshReplyTime(token: string, dshHome: string | undefined): Promise<number> {
  if (!token.startsWith('plugin:')) {
    throw new Error('找不到对应的 DSH 会话');
  }
  const handle = JSON.parse(token.slice('plugin:'.length));
  const sessionId = handle.data?.sessionId;
  if (handle.version !== 1 || typeof sessionId !== 'string' || !/^[\da-f-]{36}$/i.test(sessionId)) {
    throw new Error('无法识别 DSH 会话标识');
  }
  const root = resolveHome(dshHome, '.dsh');
  const file = await openRecord(join(root, 'sessions'), [sessionId, sessionFile]);
  try {
    const { size } = await file.stat();
    if (size > maxCompressedBytes) throw new Error('DSH 会话记录超出读取上限');
    const bytes = Buffer.alloc(size);
    for (let offset = 0; offset < size;) {
      const { bytesRead } = await file.read(bytes, offset, size - offset, offset);
      if (!bytesRead) throw new Error('DSH 会话记录正在更新');
      offset += bytesRead;
    }
    return readDshReplyTime(bytes, sessionId);
  } finally {
    await file.close();
  }
}
