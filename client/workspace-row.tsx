import { useRef, useState } from 'react';
import { View } from 'react-native';
import { usePaseo, useWorkspace, type PluginSidebarViewProps, type WorkspaceRef } from '@getpaseo/plugin/client';
import { copyText, Icon, TextInput } from '@getpaseo/plugin/client/ui';
import { ActionDialog, DialogButtons } from './action-dialog';
import { ContextMenu, type MenuAction, type MenuPoint } from './context-menu';
import { MoveDialog } from './move-dialog';
import { SelectionMark, type WorkspaceSelection } from './workspace-selection';
import { FeedbackPressable, InterfaceText as Text, interfaceFont, SidebarDetail, sidebarFontSizes, sidebarListStyles, sidebarRowMetrics, workspaceStatusColor } from './visuals';
import { activityTimestamp, replyTime } from '../shared/activity';

type Dialog = 'rename' | 'labels' | 'archive' | 'move';

export function WorkspaceRow({ reference, view, replyFor, now, showReplyTime, selection, startSelection }: {
  reference: WorkspaceRef; view: PluginSidebarViewProps; replyFor(reference: WorkspaceRef, latestPrompt: number): number | undefined; now: number; showReplyTime: boolean;
  selection?: WorkspaceSelection;
  startSelection(reference: WorkspaceRef): void;
}) {
  const workspace = useWorkspace(reference);
  const paseo = usePaseo();
  const row = useRef<View>(null);
  const [anchor, setAnchor] = useState<MenuPoint | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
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
  const relativeTime = sentMoreRecently ? `发送 · ${replyTime(lastPrompt, now)}`
    : lastReply ? `回复 · ${replyTime(lastReply, now)}` : replyTime(lastReply, now);
  const absoluteTime = (value: number) => new Date(value).toLocaleString('zh-CN');
  const replyLabel = [
    lastPrompt ? `用户最后发送 ${absoluteTime(lastPrompt)}` : null,
    lastReply ? `模型最后回复 ${absoluteTime(lastReply)}`
      : lastReply === 0 ? '暂无模型回复' : '暂未取得模型回复时间',
  ].filter(Boolean).join('，');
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
  const run = async (action: () => Promise<unknown>, failure: string) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try { await action(); setDialog(null); }
    catch { setError(failure); }
    finally { pending.current = false; setBusy(false); }
  };
  const actions: MenuAction[] = [
    { id: 'open', label: '打开工作区', onSelect: open },
    { id: 'select', label: '多选工作区', onSelect: () => startSelection(reference) },
    { id: 'move', label: '移动到项目…', onSelect: () => edit('move') },
    { id: 'rename', label: '重命名工作区…', onSelect: () => edit('rename') },
    { id: 'pin', label: workspace.pinnedAt ? '取消置顶' : '置顶工作区', onSelect: () => { void run(() => handle.setPinned(!workspace.pinnedAt), '暂时无法更新置顶状态。'); } },
    { id: 'label', label: '编辑标签…', onSelect: () => edit('labels') },
    { id: 'path', label: '复制工作目录', onSelect: () => { void run(() => copyText(workspace.directory), '暂时无法复制工作目录。'); } },
    ...(workspace.branch ? [{ id: 'branch', label: '复制分支名', onSelect: () => { void run(() => copyText(workspace.branch!), '暂时无法复制分支名。'); } }] : []),
    { id: 'archive', label: '归档工作区…', onSelect: () => edit('archive') },
  ];
  const submit = () => {
    const value = draft.trim();
    if (dialog === 'rename') void run(() => handle.setTitle(value || null), '暂时无法保存工作区名称。');
    if (dialog === 'labels' && value) void run(() => handle.setLabel(value, { assigned: true }), '暂时无法添加标签。');
    if (dialog === 'archive') void run(async () => {
      const result = await handle.archive();
      if (result.error || !result.archivedAt) throw new Error();
    }, '暂时无法归档工作区。');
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
      {!selection && <FeedbackPressable theme={view.theme} accessibilityRole="button" accessibilityLabel={`“${title}”的更多操作`}
        onPress={openMenu} disabled={busy} style={[sidebarListStyles.action, { width: actionWidth }]}>
        <Icon name="EllipsisVertical" size={view.layout.compact ? 17 : 14} color={c.foregroundMuted} />
      </FeedbackPressable>}
    </View>
    {!selection && <ContextMenu view={view} anchor={anchor} actions={actions} close={() => setAnchor(null)} />}
    {error && !dialog && <Text accessibilityRole="alert" style={{ color: c.statusDanger, fontSize: fontSize.primary }}>{error}</Text>}
    {dialog === 'move' && <MoveDialog view={view} reference={reference} title={title} close={() => setDialog(null)} />}
    {dialog && dialog !== 'move' && <ActionDialog view={view} busy={busy} close={() => setDialog(null)} open
      title={dialog === 'rename' ? '重命名工作区' : dialog === 'labels' ? '工作区标签' : '归档工作区'}>
      {dialog === 'archive' ? <Text style={{ color: c.foreground, fontSize: fontSize.primary }}>归档“{title}”及其中的对话？</Text> : <>
        {dialog === 'labels' && workspace.labels.map(label => <FeedbackPressable key={label} theme={view.theme} disabled={busy}
          accessibilityLabel={`移除标签 ${label}`} onPress={() => { void run(() => handle.setLabel(label, { assigned: false }), '暂时无法移除标签。'); }}
          style={{ padding: 7, borderRadius: 4, alignSelf: 'flex-start' }}><Text style={{ color: c.foreground, fontSize: fontSize.primary }}>{label} ×</Text></FeedbackPressable>)}
        <TextInput accessibilityLabel={dialog === 'rename' ? '工作区名称' : '新标签'} value={draft}
          onChangeText={setDraft} placeholder={dialog === 'rename' ? workspace.name : '新标签'} style={[interfaceFont, { fontSize: fontSize.primary }]}
          autoFocus editable={!busy} maxLength={120} onSubmitEditing={submit} />
      </>}
      {error && <Text accessibilityRole="alert" style={{ color: c.statusDanger, fontSize: fontSize.primary }}>{error}</Text>}
      <DialogButtons view={view} busy={busy} close={() => setDialog(null)} submit={submit}
        disabled={dialog === 'labels' && !draft.trim()} label={dialog === 'archive' ? '归档' : dialog === 'labels' ? '添加标签' : '保存'} />
    </ActionDialog>}
  </View>;
}
