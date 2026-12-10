import type { PaseoAgentTimelineEvent, PaseoAgentTimelineHandle, PaseoAgentTimelineRefetchOptions } from '@getpaseo/client';

export function activityTimestamp(value: string | null | undefined): number {
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function streamedReplyTime(update: PaseoAgentTimelineEvent): number {
  if (update.event.type !== 'timeline') return 0;
  const item = update.event.item;
  return item.type === 'assistant_message' && item.text.trim() && 'timestamp' in update
    ? activityTimestamp(update.timestamp) : 0;
}

export function latestActivity(reply: number | undefined, prompt: number): number {
  return Math.max(reply ?? 0, prompt);
}

export async function findLastReply(timeline: Pick<PaseoAgentTimelineHandle, 'refetch'>, currentTurnOnly = false): Promise<number> {
  let cursor: PaseoAgentTimelineRefetchOptions['cursor'];
  for (;;) {
    const page = await timeline.refetch({ direction: cursor ? 'before' : 'tail', cursor, limit: 40, projection: 'projected' });
    if (page.error || page.staleCursor) throw new Error(page.error || '对话时间线已更新');
    for (let index = page.entries.length - 1; index >= 0; index--) {
      const { item, timestamp } = page.entries[index];
      if (currentTurnOnly && item.type === 'user_message') return 0;
      if (item.type !== 'assistant_message' || !item.text.trim()) continue;
      const reply = activityTimestamp(timestamp);
      if (reply) return reply;
    }
    if (!page.hasOlder) return 0;
    if (!page.startCursor || (cursor && page.startCursor.seq >= cursor.seq)) {
      throw new Error('无法读取更早的对话记录');
    }
    cursor = page.startCursor;
  }
}

export function replyTime(timestamp: number | undefined, now: number): string {
  if (timestamp === undefined) return '—';
  if (!timestamp) return '暂无回复';
  const seconds = Math.max(0, (now - timestamp) / 1000);
  if (seconds < 60) return '刚刚';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟前`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} 小时前`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)} 天前`;
  if (seconds < 31536000) return `${Math.floor(seconds / 604800)} 周前`;
  return `${Math.floor(seconds / 31536000)} 年前`;
}
