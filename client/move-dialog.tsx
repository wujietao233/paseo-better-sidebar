import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useRpc, type PluginSidebarViewProps, type WorkspaceRef } from '@getpaseo/plugin/client';
import { moveOptions, moveStatus, moveWorkspace } from '../shared/move';
import { ActionDialog, DialogButtons } from './action-dialog';
import { FeedbackPressable, InterfaceText as Text, sidebarFontSizes } from './visuals';

export function MoveDialog({ reference, view, title, close }: {
  reference: WorkspaceRef; view: PluginSidebarViewProps; title: string; close(): void;
}) {
  const load = useRpc(moveOptions);
  const move = useRpc(moveWorkspace);
  const getStatus = useRpc(moveStatus);
  const [plan, setPlan] = useState<Awaited<ReturnType<typeof load>> | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const pending = useRef(false);
  const { hostId, id: workspaceId } = reference;
  const c = view.theme.colors;
  const fontSize = sidebarFontSizes(view.layout.compact);
  useEffect(() => {
    let active = true;
    void load({ hostId, workspaceId }).then(result => { if (active) setPlan(result); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : '无法读取目标项目。'); });
    return () => { active = false; };
  }, [load, hostId, workspaceId]);
  useEffect(() => {
    if (!jobId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll(id: string) {
      try {
        const result = await getStatus({ jobId: id });
        if (!active) return;
        if (result.status !== 'running') {
          if (result.status === 'failed') setError(result.message);
          else setCompleted(true);
          setJobId(null);
          return;
        }
      } catch {
        // The daemon connection may drop while Paseo is shutting down.
      }
      if (active) timer = setTimeout(() => { void poll(id); }, 1000);
    }
    void poll(jobId);
    return () => { active = false; clearTimeout(timer); };
  }, [getStatus, jobId]);
  async function submit() {
    if (!plan || !target || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await move({ hostId, workspaceId, sourceProjectId: plan.current.id, targetProjectId: target });
      if (result.scheduled) setJobId(result.jobId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法启动移动任务。');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <ActionDialog view={view} open busy={busy} close={close} title="移动到项目">
    {jobId || completed ? <>
      <Text accessibilityRole="alert" style={{ color: c.foreground, fontSize: fontSize.primary }}>
        {completed ? '工作区已移动。' : '正在准备移动。Paseo 将退出并重新打开。'}
      </Text>
      <FeedbackPressable theme={view.theme} accessibilityRole="button" onPress={close} style={{ padding: 8, alignSelf: 'flex-end' }}>
        <Text style={{ color: c.foreground, fontSize: fontSize.primary }}>关闭</Text>
      </FeedbackPressable>
    </> : <>
      {!plan && !error && <ActivityIndicator accessibilityLabel="正在读取项目" color={c.accent} />}
      {plan && <>
        <Text style={{ color: c.foreground, fontSize: fontSize.primary }}>移动“{title}”及其全部标签页。当前项目为 {plan.current.name}。</Text>
        <Text selectable style={{ color: c.foregroundMuted, fontSize: fontSize.secondary }}>继续使用原工作目录 {plan.directory}</Text>
        <View style={{ gap: 4 }}>
          {plan.projects.map(project => <FeedbackPressable key={project.id} theme={view.theme} disabled={busy}
            accessibilityRole="radio" accessibilityState={{ checked: project.id === target }} onPress={() => setTarget(project.id)}
            style={{ padding: 8, borderRadius: 5, borderWidth: 1, borderColor: project.id === target ? c.accent : c.border }}>
            <Text style={{ color: c.foreground, fontSize: fontSize.primary }}>{project.name}</Text>
            <Text numberOfLines={2} style={{ color: c.foregroundMuted, fontSize: fontSize.secondary }}>{project.directory}</Text>
          </FeedbackPressable>)}
        </View>
        <Text style={{ color: c.foregroundMuted, fontSize: fontSize.secondary }}>
          {plan.projects.length ? '确认后将重启本机 Paseo，并备份工作区索引。请先结束本机正在运行的对话。' : '本机没有其他可用的普通目录项目。'}
        </Text>
      </>}
      {error && <Text accessibilityRole="alert" style={{ color: c.statusDanger, fontSize: fontSize.primary }}>{error}</Text>}
      <DialogButtons view={view} busy={busy} disabled={!target} close={close} submit={() => { void submit(); }} label="移动并重启" />
    </>}
  </ActionDialog>;
}
