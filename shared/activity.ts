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
