import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useRpc, type PluginSidebarViewProps, type WorkspaceRef } from '@getpaseo/plugin/client';
import { moveOptions, moveStatus, moveWorkspace, type MoveErrorCode } from '../shared/move';
import { ActionDialog, DialogButtons } from './action-dialog';
import { useSidebarText } from './messages';
import { FeedbackPressable, InterfaceText as Text, sidebarFontSizes } from './visuals';

type MoveDialogError = { key: `moveErrors.${MoveErrorCode}` | 'loadProjectsFailed' | 'startMoveFailed'; detail?: string };

export function MoveDialog({ reference, view, title, close }: {
  reference: WorkspaceRef; view: PluginSidebarViewProps; title: string; close(): void;
}) {
  const { t, language } = useSidebarText();
  const load = useRpc(moveOptions);
  const move = useRpc(moveWorkspace);
  const getStatus = useRpc(moveStatus);
  const [plan, setPlan] = useState<Exclude<Awaited<ReturnType<typeof load>>, { error: MoveErrorCode }> | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [error, setError] = useState<MoveDialogError | null>(null);
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const pending = useRef(false);
  const { hostId, id: workspaceId } = reference;
  const c = view.theme.colors;
  const fontSize = sidebarFontSizes(view.layout.compact);
  useEffect(() => {
    let active = true;
    void load({ hostId, workspaceId }).then(result => {
      if (!active) return;
      if ('error' in result) setError({ key: `moveErrors.${result.error}` });
      else setPlan(result);
    }).catch(reason => {
      if (active) setError({ key: 'loadProjectsFailed', detail: reason instanceof Error ? reason.message : undefined });
    });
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
          if (result.status === 'failed') setError({ key: `moveErrors.${result.error}` });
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
      const result = await move({ hostId, workspaceId, sourceProjectId: plan.current.id, targetProjectId: target, language });
      if ('error' in result) setError({ key: `moveErrors.${result.error}` });
      else if (result.scheduled) setJobId(result.jobId);
    } catch (reason) {
      setError({ key: 'startMoveFailed', detail: reason instanceof Error ? reason.message : undefined });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <ActionDialog view={view} open busy={busy} close={close} title={t('moveToProject')}>
    {jobId || completed ? <>
      <Text accessibilityRole="alert" style={{ color: c.foreground, fontSize: fontSize.primary }}>
        {t(completed ? 'moved' : 'moving')}
      </Text>
      <FeedbackPressable theme={view.theme} accessibilityRole="button" onPress={close} style={{ padding: 8, alignSelf: 'flex-end' }}>
        <Text style={{ color: c.foreground, fontSize: fontSize.primary }}>{t('close')}</Text>
      </FeedbackPressable>
    </> : <>
      {!plan && !error && <ActivityIndicator accessibilityLabel={t('loadingProjects')} color={c.accent} />}
      {plan && <>
        <Text style={{ color: c.foreground, fontSize: fontSize.primary }}>{t('moveSummary', { title, project: plan.current.name })}</Text>
        <Text selectable style={{ color: c.foregroundMuted, fontSize: fontSize.secondary }}>{t('keepDirectory', { directory: plan.directory })}</Text>
        <View style={{ gap: 4 }}>
          {plan.projects.map(project => <FeedbackPressable key={project.id} theme={view.theme} disabled={busy}
            accessibilityRole="radio" accessibilityState={{ checked: project.id === target }} onPress={() => setTarget(project.id)}
            style={{ padding: 8, borderRadius: 5, borderWidth: 1, borderColor: project.id === target ? c.accent : c.border }}>
            <Text style={{ color: c.foreground, fontSize: fontSize.primary }}>{project.name}</Text>
            <Text numberOfLines={2} style={{ color: c.foregroundMuted, fontSize: fontSize.secondary }}>{project.directory}</Text>
          </FeedbackPressable>)}
        </View>
        <Text style={{ color: c.foregroundMuted, fontSize: fontSize.secondary }}>
          {t(plan.projects.length ? 'moveWarning' : 'noTargetProjects')}
        </Text>
      </>}
      {error && <Text accessibilityRole="alert" style={{ color: c.statusDanger, fontSize: fontSize.primary }}>
        {t(error.key)}{error.detail ? ` ${error.detail}` : ''}
      </Text>}
      <DialogButtons view={view} busy={busy} disabled={!target} close={close} submit={() => { void submit(); }} label={t('moveAndRestart')} />
    </>}
  </ActionDialog>;
}
