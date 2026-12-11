import { useRef, useState } from 'react';
import { View } from 'react-native';
import { usePaseo, useWorkspace, type PluginSidebarViewProps, type WorkspaceRef } from '@getpaseo/plugin/client';
import { copyText, Icon, TextInput } from '@getpaseo/plugin/client/ui';
import { ActionDialog, DialogButtons } from './action-dialog';
import { ContextMenu, type MenuAction, type MenuPoint } from './context-menu';
import { useSidebarText } from './messages';
import { MoveDialog } from './move-dialog';
import { SelectionMark, type WorkspaceSelection } from './workspace-selection';
import { FeedbackPressable, InterfaceText as Text, interfaceFont, SidebarDetail, sidebarFontSizes, sidebarListStyles, sidebarRowMetrics, workspaceStatusColor } from './visuals';
import { activityTimestamp } from '../shared/activity';

type RowError = 'pinFailed' | 'copyDirectoryFailed' | 'copyBranchFailed' | 'renameFailed'
  | 'addLabelFailed' | 'archiveFailed' | 'removeLabelFailed';

function replyTime(timestamp: number | undefined, now: number, t: ReturnType<typeof useSidebarText>['t']): string {
  if (timestamp === undefined) return '—';
  if (!timestamp) return t('noReply');
  const seconds = Math.max(0, (now - timestamp) / 1000);
  if (seconds < 60) return t('justNow');
  if (seconds < 3600) return t('minutesAgo', { count: Math.floor(seconds / 60) });
  if (seconds < 86400) return t('hoursAgo', { count: Math.floor(seconds / 3600) });
  if (seconds < 604800) return t('daysAgo', { count: Math.floor(seconds / 86400) });
  if (seconds < 31536000) return t('weeksAgo', { count: Math.floor(seconds / 604800) });
  return t('yearsAgo', { count: Math.floor(seconds / 31536000) });
}

type Dialog = 'rename' | 'labels' | 'archive' | 'move';

export function WorkspaceRow({ reference, view, replyFor, now, showReplyTime, selection, startSelection }: {
  reference: WorkspaceRef; view: PluginSidebarViewProps; replyFor(reference: WorkspaceRef, latestPrompt: number): number | undefined; now: number; showReplyTime: boolean;
  selection?: WorkspaceSelection;
  startSelection(reference: WorkspaceRef): void;
}) {
  const { t, language } = useSidebarText();
  const workspace = useWorkspace(reference);
  const paseo = usePaseo();
  const row = useRef<View>(null);
  const [anchor, setAnchor] = useState<MenuPoint | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<RowError | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  if (!workspace) return null;
  const c = view.theme.colors;
  const fontSize = sidebarFontSizes(view.layout.compact);
  const { rowHeight, iconSize, actionWidth, titleSize, detailSize } = sidebarRowMetrics(view.layout);
  const title = workspace.title || workspace.name;
  const lastPrompt = activityTimestamp(workspace.lastPromptAt);
  const lastReply = replyFor(reference, lastPrompt);
  const sentMoreRecently = lastPrompt > (lastReply ?? 0);
  const relativeTime = sentMoreRecently ? t('sent', { time: replyTime(lastPrompt, now, t) })
    : lastReply ? t('replied', { time: replyTime(lastReply, now, t) }) : replyTime(lastReply, now, t);
  const absoluteTime = (value: number) => new Date(value).toLocaleString(language);
  const replyLabel = [
    lastPrompt ? t('lastPromptAt', { time: absoluteTime(lastPrompt) }) : null,
    lastReply ? t('lastReplyAt', { time: absoluteTime(lastReply) })
      : t(lastReply === 0 ? 'noReply' : 'replyTimeUnavailable'),
  ].filter(Boolean).join(' · ');
  const checked = selection?.selected.has(reference.key) ?? false;
  const chosen = selection ? checked : view.active.workspace?.key === reference.key;
  const handle = paseo.workspaces.ref(reference);
  const open = () => view.navigation.openWorkspace(reference);
  const openMenu = () => row.current?.measureInWindow((x, y, width, height) => setAnchor({ x: x + width - 208, y: y + height }));
  const edit = (kind: Dialog) => {
    setError(null);
    setDraft(kind === 'rename' ? workspace.title || '' : '');
    setDialog(kind);
  };
  const run = async (action: () => Promise<unknown>, failure: RowError) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try { await action(); setDialog(null); }
    catch { setError(failure); }
    finally { pending.current = false; setBusy(false); }
  };
  const actions: MenuAction[] = [
    { id: 'open', label: t('openWorkspace'), onSelect: open },
    { id: 'select', label: t('selectWorkspaces'), onSelect: () => startSelection(reference) },
    { id: 'move', label: t('moveToProjectMenu'), onSelect: () => edit('move') },
    { id: 'rename', label: t('renameWorkspaceMenu'), onSelect: () => edit('rename') },
    { id: 'pin', label: workspace.pinnedAt ? t('unpinWorkspace') : t('pinWorkspace'), onSelect: () => { void run(() => handle.setPinned(!workspace.pinnedAt), 'pinFailed'); } },
    { id: 'label', label: t('editLabels'), onSelect: () => edit('labels') },
    { id: 'path', label: t('copyDirectory'), onSelect: () => { void run(() => copyText(workspace.directory), 'copyDirectoryFailed'); } },
    ...(workspace.branch ? [{ id: 'branch', label: t('copyBranch'), onSelect: () => { void run(() => copyText(workspace.branch!), 'copyBranchFailed'); } }] : []),
    { id: 'archive', label: t('archiveWorkspaceMenu'), onSelect: () => edit('archive') },
  ];
  const submit = () => {
    const value = draft.trim();
    if (dialog === 'rename') void run(() => handle.setTitle(value || null), 'renameFailed');
    if (dialog === 'labels' && value) void run(() => handle.setLabel(value, { assigned: true }), 'addLabelFailed');
    if (dialog === 'archive') void run(async () => {
      const result = await handle.archive();
      if (result.error || !result.archivedAt) throw new Error();
    }, 'archiveFailed');
  };
  const menuEvents = !selection && view.layout.platform === 'web' ? {
    onContextMenu: (event: { clientX: number; clientY: number; preventDefault(): void; stopPropagation(): void }) => {
      event.preventDefault();
      event.stopPropagation();
      setAnchor({ x: event.clientX, y: event.clientY });
    },
    onKeyDown: (event: { key: string; shiftKey: boolean; preventDefault(): void; stopPropagation(): void }) => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      event.preventDefault();
      event.stopPropagation();
      openMenu();
    },
  } : {};
  const statusColor = workspaceStatusColor(c, workspace.indicator);
  return <View ref={row} {...menuEvents}>
    <View style={[sidebarListStyles.row, { marginBottom: 2, backgroundColor: chosen ? c.surface2 : 'transparent' }]}>
      <FeedbackPressable theme={view.theme} accessibilityRole={selection ? 'checkbox' : 'button'}
        accessibilityState={selection ? { checked } : { selected: chosen }} disabled={selection?.busy}
        accessibilityLabel={showReplyTime ? `${title}，${replyLabel}` : title}
        onPress={selection ? () => selection.toggle([reference]) : open} onLongPress={selection ? undefined : openMenu}
        hoverBackground={chosen ? c.surface2 : undefined} style={[sidebarListStyles.rowContent, { minHeight: rowHeight }]}>
        <View accessibilityLabel={workspace.indicatorLabel ?? undefined} style={[sidebarListStyles.leading, { width: iconSize }]}>
          {selection ? <SelectionMark checked={checked} size={Math.min(iconSize, 16)} color={checked ? c.accent : c.foregroundMuted} />
            : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: statusColor }} />}
        </View>
        <Text numberOfLines={1} style={[sidebarListStyles.title, { color: c.foreground, fontSize: titleSize, opacity: 0.76 }]}>{title}</Text>
        {showReplyTime && <View {...(view.layout.platform === 'web' ? { title: replyLabel } : {})} style={{ flexShrink: 0, maxWidth: '45%' }}>
          <SidebarDetail label={relativeTime} color={c.foregroundMuted} fontSize={detailSize} accessibilityLabel={replyLabel} />
        </View>}
      </FeedbackPressable>
      {!selection && <FeedbackPressable theme={view.theme} accessibilityRole="button" accessibilityLabel={t('actionsForWorkspace', { title })}
        onPress={openMenu} disabled={busy} style={[sidebarListStyles.action, { width: actionWidth }]}>
        <Icon name="EllipsisVertical" size={view.layout.compact ? 17 : 14} color={c.foregroundMuted} />
      </FeedbackPressable>}
    </View>
    {!selection && <ContextMenu view={view} anchor={anchor} actions={actions} close={() => setAnchor(null)} />}
    {error && !dialog && <Text accessibilityRole="alert" style={{ color: c.statusDanger, fontSize: fontSize.primary }}>{t(error)}</Text>}
    {dialog === 'move' && <MoveDialog view={view} reference={reference} title={title} close={() => setDialog(null)} />}
    {dialog && dialog !== 'move' && <ActionDialog view={view} busy={busy} close={() => setDialog(null)} open
      title={dialog === 'rename' ? t('renameWorkspace') : dialog === 'labels' ? t('workspaceLabels') : t('archiveWorkspace')}>
      {dialog === 'archive' ? <Text style={{ color: c.foreground, fontSize: fontSize.primary }}>{t('confirmArchive', { title })}</Text> : <>
        {dialog === 'labels' && workspace.labels.map(label => <FeedbackPressable key={label} theme={view.theme} disabled={busy}
          accessibilityLabel={t('removeLabel', { label })} onPress={() => { void run(() => handle.setLabel(label, { assigned: false }), 'removeLabelFailed'); }}
          style={{ padding: 7, borderRadius: 4, alignSelf: 'flex-start' }}><Text style={{ color: c.foreground, fontSize: fontSize.primary }}>{label} ×</Text></FeedbackPressable>)}
        <TextInput accessibilityLabel={dialog === 'rename' ? t('workspaceName') : t('newLabel')} value={draft}
          onChangeText={setDraft} placeholder={dialog === 'rename' ? workspace.name : t('newLabel')} style={[interfaceFont, { fontSize: fontSize.primary }]}
          autoFocus editable={!busy} maxLength={120} onSubmitEditing={submit} />
      </>}
      {error && <Text accessibilityRole="alert" style={{ color: c.statusDanger, fontSize: fontSize.primary }}>{t(error)}</Text>}
      <DialogButtons view={view} busy={busy} close={() => setDialog(null)} submit={submit}
        disabled={dialog === 'labels' && !draft.trim()} label={dialog === 'archive' ? t('archive') : dialog === 'labels' ? t('addLabel') : t('save')} />
    </ActionDialog>}
  </View>;
}
