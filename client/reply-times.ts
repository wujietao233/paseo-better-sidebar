import { useEffect, useMemo, useRef, useState } from 'react';
import { useAgents, usePaseo, useRpc, type WorkspaceRef } from '@getpaseo/plugin/client';
import type { PaseoAgentTimelineSubscription } from '@getpaseo/client';
import { findLastReply, streamedReplyTime } from '../shared/activity';
import { workspaceReplyTimes } from '../shared/native-reply';
import { hasNativeReplyTime } from '../shared/native-providers';

type HostReplies = Readonly<Record<string, number | null>>;
type ObservedReply = { timestamp: number; currentTurn: boolean };

export function useWorkspaceReplyTimes(hostIds: readonly string[], now: number) {
  const readWorkspaceReplies = useRpc(workspaceReplyTimes);
  const [snapshots, setSnapshots] = useState<ReadonlyMap<string, HostReplies | null>>(() => new Map());
  const hostKey = JSON.stringify([...hostIds].sort());

  useEffect(() => {
    const ids: string[] = JSON.parse(hostKey);
    let active = true;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    async function refresh(hostId: string) {
      try {
        const { timestamps } = await readWorkspaceReplies({ hostId });
        if (active) setSnapshots(previous => new Map(previous).set(hostId, timestamps));
      } catch {
        // Keep the last successful snapshot while the host reconnects.
      } finally {
        if (active) timers.set(hostId, setTimeout(() => void refresh(hostId), 10000));
      }
    }
    for (const hostId of ids) void refresh(hostId);
    return () => {
      active = false;
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, [hostKey, readWorkspaceReplies]);

  const timelineReplies = useTimelineReplyTimes(hostIds, snapshots, now);
  return (workspace: WorkspaceRef, latestPrompt: number): number | undefined => {
    const snapshot = snapshots.get(workspace.hostId);
    const saved = snapshot && Object.hasOwn(snapshot, workspace.id) ? snapshot[workspace.id] : 0;
    const reply = timelineReplies.get(workspace.key);
    const observed = Math.max(reply?.history ?? 0, (reply?.live ?? 0) >= latestPrompt ? reply?.live ?? 0 : 0);
    const latest = Math.max(saved ?? 0, observed);
    if (latest > 0) return latest;
    if (snapshot === undefined || saved === null || reply?.pending) return undefined;
    return 0;
  };
}

function useTimelineReplyTimes(hosts: readonly string[], snapshots: ReadonlyMap<string, HostReplies | null>, now: number) {
  const paseo = usePaseo();
  const agents = useAgents({
    hosts,
    where: agent => !agent.background,
    groupBy: agent => ({
      key: agent.ref.key,
      title: agent.workspace.key,
      color: JSON.stringify([agent.status, agent.updatedAt, agent.lastActivityAt, hasNativeReplyTime(agent.provider)]),
    }),
    orderBy: ['lastActivityAt', 'desc'],
  });
  const groups = useMemo(() => agents.map(group => {
    const [status, , , native]: [string, string, string, boolean] = JSON.parse(group.color!);
    const agent = group.items[0];
    return {
      ...group, agent,
      active: status === 'running' || status === 'initializing',
      native: native && snapshots.get(agent.hostId) !== null,
    };
  }), [agents, snapshots]);
  const [history, setHistory] = useState<ReadonlyMap<string, ObservedReply>>(() => new Map());
  const [live, setLive] = useState<ReadonlyMap<string, number>>(() => new Map());
  const checked = useRef(new Map<string, { version: string; at: number; ok: boolean }>());
  const pending = useRef(new Map<string, Promise<void>>());
  const subscriptions = useRef(new Map<string, PaseoAgentTimelineSubscription>());

  useEffect(() => {
    const current = subscriptions.current;
    return () => {
      for (const unsubscribe of current.values()) unsubscribe();
      current.clear();
    };
  }, [paseo]);

  useEffect(() => {
    const active = new Map(groups.filter(group => group.active).map(group => [group.key, group.agent]));
    const current = subscriptions.current;
    for (const [key, unsubscribe] of current) {
      if (active.has(key)) continue;
      unsubscribe();
      current.delete(key);
    }
    for (const [key, agent] of active) {
      if (current.has(key)) continue;
      try {
        const unsubscribe = paseo.agents.ref(agent).timeline.subscribe(update => {
          if (update.event.type === 'error') {
            current.get(key)?.();
            current.delete(key);
            checked.current.delete(key);
            return;
          }
          if (update.event.type === 'replacement') {
            setHistory(previous => {
              const next = new Map(previous);
              next.delete(key);
              return next;
            });
            setLive(previous => {
              const next = new Map(previous);
              next.delete(key);
              return next;
            });
            checked.current.delete(key);
            return;
          }
          if (update.event.type === 'subscription_restored') checked.current.delete(key);
          const timestamp = streamedReplyTime(update);
          if (timestamp) setLive(previous => timestamp <= (previous.get(key) ?? 0)
            ? previous : new Map(previous).set(key, timestamp));
        });
        current.set(key, unsubscribe);
        void unsubscribe.ready.catch(() => {
          if (current.get(key) === unsubscribe) {
            unsubscribe();
            current.delete(key);
          }
        });
      } catch {
        // The next refresh retries when the host is available.
      }
    }
  }, [groups, now, paseo]);

  useEffect(() => {
    let cancelled = false;
    let next = 0;
    const jobs = groups.filter(group => {
      if (group.native && !group.active) return false;
      const check = checked.current.get(group.key);
      return !check || check.version !== version(group)
        || ((!check.ok || group.active) && now - check.at >= 5000);
    });
    function version(group: typeof groups[number]) { return `${group.color}/${group.native}`; }
    async function worker() {
      while (!cancelled && next < jobs.length) {
        const group = jobs[next++];
        const existing = pending.current.get(group.key);
        if (existing) await existing;
        if (cancelled) return;
        const check = checked.current.get(group.key);
        if (existing && check?.version === version(group)) continue;
        const task = (async () => {
          let ok = false;
          try {
            const timestamp = await findLastReply(paseo.agents.ref(group.agent).timeline, group.native);
            setHistory(previous => {
              const saved = previous.get(group.key);
              if (saved?.timestamp === timestamp && saved.currentTurn === group.native) return previous;
              return new Map(previous).set(group.key, { timestamp, currentTurn: group.native });
            });
            ok = true;
          } catch {
            // Keep the previous successful read, then retry.
          } finally {
            checked.current.set(group.key, { version: version(group), at: Date.now(), ok });
          }
        })().finally(() => pending.current.delete(group.key));
        pending.current.set(group.key, task);
        await task;
      }
    }
    for (let slot = 0; slot < Math.min(6, jobs.length); slot++) void worker();
    return () => { cancelled = true; };
  }, [groups, now, paseo]);

  const result = new Map<string, { history: number; live: number; pending: boolean }>();
  for (const group of groups) {
    if (!group.title) continue;
    const item = result.get(group.title) ?? { history: 0, live: 0, pending: false };
    const saved = history.get(group.key);
    if (!group.native && saved && !saved.currentTurn) item.history = Math.max(item.history, saved.timestamp);
    item.live = Math.max(item.live, live.get(group.key) ?? 0, group.native && saved?.currentTurn ? saved.timestamp : 0);
    item.pending ||= !group.native && (!saved || saved.currentTurn);
    result.set(group.title, item);
  }
  return result;
}
