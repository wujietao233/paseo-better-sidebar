const assert = require('node:assert/strict');
const { test } = require('node:test');
const { findLastReply, latestActivity, streamedReplyTime } = require('../shared/activity.ts');

const sentAt = '2026-12-10T05:00:00.000Z';
const replyAt = '2026-12-10T05:00:07.000Z';
const older = '2026-12-10T04:00:00.000Z';
const item = (type, text, timestamp) => ({ item: { type, text }, timestamp });
const stream = (entry) => ({ agentId: 'agent', timestamp: entry.timestamp, event: { type: 'timeline', ...entry } });

test('a prompt ranks a new workspace before its first reply', () => {
  assert.equal(latestActivity(undefined, Date.parse(sentAt)), Date.parse(sentAt));
  assert.equal(latestActivity(Date.parse(older), Date.parse(sentAt)), Date.parse(sentAt));
});

test('a streaming text reply updates activity before a turn completes', () => {
  const timestamp = streamedReplyTime(stream(item('assistant_message', '首段回复', replyAt)));
  assert.equal(timestamp, Date.parse(replyAt));
  assert.equal(latestActivity(timestamp, Date.parse(sentAt)), Date.parse(replyAt));
  assert.equal(streamedReplyTime(stream(item('assistant_message', ' ', replyAt))), 0);
  assert.equal(streamedReplyTime(stream(item('reasoning', '推理', replyAt))), 0);
  assert.equal(streamedReplyTime(stream(item('user_message', '问题', sentAt))), 0);
});

test('mounting during a turn finds text in its timeline even behind tool events', async () => {
  const cursor = { seq: 5, epoch: 'timeline' };
  const timeline = { refetch: async ({ cursor: before }) => before
    ? { entries: [item('user_message', '问题', sentAt), item('assistant_message', '首段回复', replyAt)], hasOlder: false }
    : { entries: [item('tool_call', '', replyAt)], hasOlder: true, startCursor: cursor } };
  assert.equal(await findLastReply(timeline, true), Date.parse(replyAt));
});

test('native history scan does not use an earlier turn as the current reply', async () => {
  const timeline = { refetch: async () => ({
    entries: [item('assistant_message', '之前的回复', older), item('user_message', '新问题', sentAt)],
  }) };
  assert.equal(await findLastReply(timeline, true), 0);
  assert.equal(await findLastReply(timeline), Date.parse(older));
});
