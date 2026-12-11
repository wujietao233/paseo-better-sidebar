import { useEffect, useRef, useState } from 'react';
import { ScrollView as NativeScrollView, View } from 'react-native';
import { useHosts, useProject, useProjects, useWorkspaces, type PluginSidebarViewProps, type ProjectRef, type WorkspaceRef } from '@getpaseo/plugin/client';
import { copyText, Icon, ScrollView as PaseoScrollView, useToast } from '@getpaseo/plugin/client/ui';
import { activityTimestamp, latestActivity } from '../shared/activity';
import { ContextMenu, type MenuPoint } from './context-menu';
import { useSidebarText } from './messages';
import { useWorkspaceReplyTimes } from './reply-times';
import { FeedbackPressable, InterfaceText, projectColor, SidebarDetail, sidebarListStyles, sidebarRowMetrics, workspaceStatusColor } from './visuals';
import { WorkspaceRow } from './workspace-row';
import { SelectionMark, SelectionToolbar, useWorkspaceSelection, type WorkspaceSelection } from './workspace-selection';

const SidebarScrollView = PaseoScrollView ?? NativeScrollView;
const noWorkspaces: readonly WorkspaceRef[] = [];
const projectStatuses = ['needs_input', 'failed', 'running', 'attention'] as const;
type ProjectStatus = typeof projectStatuses[number];
const sortOptions = ['activity', 'prompt', 'created'] as const;
type SortMode = typeof sortOptions[number];
const projectStatusKey = (projectKey: string, status: ProjectStatus) => JSON.stringify([projectKey, status]);

function ProjectSection({ reference, items, status, open, setOpen, online, view, replyFor, now, showReplyTime, selection, startSelection }: {
  reference: ProjectRef;
  items: readonly WorkspaceRef[];
  status: ProjectStatus | undefined;
  open: boolean;
  setOpen(open: boolean): void;
  online: boolean;
  view: PluginSidebarViewProps;
  replyFor(reference: WorkspaceRef, latestPrompt: number): number | undefined;
  now: number;
  showReplyTime: boolean;
  selection?: WorkspaceSelection;
  startSelection(reference: WorkspaceRef): void;
}) {
  const { t } = useSidebarText();
  const project = useProject(reference);
  const toast = useToast();
  const row = useRef<View>(null);
  const [hovered, setHovered] = useState(false);
  const [menu, setMenu] = useState<MenuPoint | null>(null);
  const c = view.theme.colors;
  const title = project?.displayName || t('unnamedProject');
  const { rowHeight, iconSize, actionWidth, titleSize } = sidebarRowMetrics(view.layout);
  const selectedCount = selection ? items.filter(item => selection.selected.has(item.key)).length : 0;
  const checked = selectedCount === 0 ? false : selectedCount === items.length ? true : 'mixed';

  function openNewWorkspace() {
    if (!online || !project) return;
    setOpen(true);
    view.navigation.openProject(reference);
  }

  return <View style={open && { paddingBottom: 12 }}>
    <View ref={row} collapsable={false} style={[sidebarListStyles.row, { marginBottom: 4 }]}>
      <FeedbackPressable theme={view.theme} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
        style={[sidebarListStyles.rowContent, { minHeight: rowHeight }]}>
        <View style={[sidebarListStyles.leading, { width: iconSize }]} accessible={false}>
          {hovered ? <Icon name={open ? 'ChevronDown' : 'ChevronRight'} size={14} color={c.foregroundMuted} />
            : <View style={{ width: iconSize, height: iconSize, borderRadius: Math.round(iconSize / 4), backgroundColor: projectColor(reference.key), alignItems: 'center', justifyContent: 'center' }}>
              <InterfaceText accessible={false} style={{ color: '#fff', fontSize: 9, fontWeight: '400' }}>{Array.from(title)[0]?.toUpperCase()}</InterfaceText>
              {status && <View style={{ position: 'absolute', right: -3, bottom: -2, width: 9, height: 9, borderRadius: 5, borderWidth: 1.5, borderColor: c.surface0, backgroundColor: workspaceStatusColor(c, status) }} />}
            </View>}
        </View>
        <InterfaceText numberOfLines={1} style={[sidebarListStyles.title, { color: c.foregroundMuted, fontSize: titleSize }]}>{title}</InterfaceText>
      </FeedbackPressable>
      {selection ? <FeedbackPressable theme={view.theme} accessibilityRole="checkbox"
        accessibilityLabel={t('selectProjectWorkspaces', { title })} accessibilityState={{ checked }}
        disabled={selection.busy || !items.length} onPress={() => selection.toggle(items)}
        style={[sidebarListStyles.action, { width: actionWidth, opacity: items.length ? 1 : 0.4 }]}>
        <SelectionMark checked={checked} size={16} color={checked ? c.accent : c.foregroundMuted} />
      </FeedbackPressable> : <>
        <FeedbackPressable theme={view.theme} accessibilityRole="button"
          accessibilityLabel={t('newWorkspaceInProject', { title })}
          disabled={!online || !project} onPress={openNewWorkspace}
          style={[sidebarListStyles.action, { width: actionWidth, opacity: online && project ? 1 : 0.5 }]}>
          <Icon name="Plus" size={view.layout.compact ? 17 : 14} color={c.foregroundMuted} />
        </FeedbackPressable>
        <FeedbackPressable theme={view.theme} accessibilityRole="button" accessibilityLabel={t('actionsForProject', { title })}
          accessibilityState={{ expanded: menu !== null }} disabled={!project} style={[sidebarListStyles.action, { width: actionWidth }]}
          onPress={() => row.current?.measureInWindow((x, y, width, height) => setMenu({ x: x + width - 208, y: y + height }))}>
          <Icon name="EllipsisVertical" size={view.layout.compact ? 17 : 14} color={c.foregroundMuted} />
        </FeedbackPressable>
      </>}
    </View>
    {!selection && menu && project && <ContextMenu view={view} anchor={menu} close={() => setMenu(null)} label={t('projectActions')} actions={[
      { id: 'new', label: t('newWorkspace'), disabled: !online, onSelect: openNewWorkspace },
      { id: 'path', label: t('copyProjectDirectory'), onSelect: () => { void copyText(project.rootPath).catch(() => toast.error(t('copyProjectDirectoryFailed'))); } },
    ]} />}
    {open && items.map(item =>
      <WorkspaceRow key={item.key} reference={item} view={view} replyFor={replyFor} now={now} showReplyTime={showReplyTime}
        selection={selection} startSelection={startSelection} />,
    )}
  </View>;
}

export function WorkspaceSidebar(view: PluginSidebarViewProps) {
  const { t } = useSidebarText();
  const hosts = useHosts();
  const { selection, start, stop, apply } = useWorkspaceSelection();
  const [host, setHost] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuPoint | null>(null);
  const [sort, setSort] = useState<SortMode>('activity');
  const [showReplyTime, setShowReplyTime] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(Date.now);
  const header = useRef<View>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);
  const selectedHosts = host ? [host] : undefined;
  const visibleHosts = hosts.filter(entry => !host || entry.serverId === host);
  const replyFor = useWorkspaceReplyTimes(visibleHosts.map(entry => entry.serverId), now);
  const projects = useProjects({ hosts: selectedHosts, orderBy: 'displayName' });
  function sortTime(workspace: { ref: WorkspaceRef; lastPromptAt: string | null; createdAt: string | null }) {
    const prompt = activityTimestamp(workspace.lastPromptAt);
    if (sort === 'prompt') return prompt;
    if (sort === 'created') return activityTimestamp(workspace.createdAt);
    return latestActivity(replyFor(workspace.ref, prompt), prompt);
  }
  const workspaces = useWorkspaces({
    hosts: selectedHosts,
    where: workspace => !workspace.background || workspace.ref.key === view.active.workspace?.key,
    groupBy: workspace => workspace.indicator === 'done' ? workspace.project.key
      : [workspace.project.key, projectStatusKey(workspace.project.key, workspace.indicator)],
    orderBy: (a, b) => Number(Boolean(b.pinnedAt)) - Number(Boolean(a.pinnedAt))
      || sortTime(b) - sortTime(a)
      || a.ref.key.localeCompare(b.ref.key),
  });
  const itemsByProject = new Map(workspaces.map(group => [group.key, group.items]));
  const refsByKey = new Map(projects.map(project => [project.key, project]));
  const orderedProjects = [
    ...workspaces.flatMap(group => {
      const project = refsByKey.get(group.key);
      return project ? [project] : [];
    }),
    ...projects.filter(project => !itemsByProject.has(project.key)),
  ];
  const c = view.theme.colors;
  const { detailSize, titleSize, rowHeight, actionWidth } = sidebarRowMetrics(view.layout);
  const isOpen = (project: ProjectRef, items: readonly WorkspaceRef[]) =>
    expanded[project.key] ?? items.some(item => item.key === view.active.workspace?.key);
  const expandedItems = selection ? orderedProjects.flatMap(project => {
    const items = itemsByProject.get(project.key) ?? noWorkspaces;
    return isOpen(project, items) ? items : [];
  }) : noWorkspaces;
  return <View style={{ flex: 1, minHeight: 0 }}>
    {selection && <SelectionToolbar selection={selection} expandedItems={expandedItems} stop={stop} apply={apply} view={view} />}
    <SidebarScrollView style={{ flex: 1, minHeight: 0 }} contentContainerStyle={sidebarListStyles.list}
      nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {!selection && <View ref={header} collapsable={false} style={[sidebarListStyles.row, { minHeight: rowHeight, paddingLeft: 8, paddingRight: 4 }]}>
        <View accessibilityRole="header" accessibilityLabel={t('workspaces')} style={{ flex: 1, minWidth: 0 }}>
          <SidebarDetail label={host ? t('workspacesOnHost', { host: visibleHosts[0]?.label ?? host }) : t('workspaces')} color={c.foregroundMuted} fontSize={detailSize} />
        </View>
        <FeedbackPressable theme={view.theme} accessibilityRole="button" accessibilityLabel={t('selectWorkspaces')}
          onPress={() => start()} style={[sidebarListStyles.action, { width: actionWidth }]}>
          <Icon name="ListChecks" size={view.layout.compact ? 17 : 14} color={c.foregroundMuted} />
        </FeedbackPressable>
        <FeedbackPressable theme={view.theme} accessibilityRole="button" accessibilityLabel={t('displayOptions')}
          accessibilityState={{ expanded: menu !== null }} style={[sidebarListStyles.action, { width: actionWidth }]}
          onPress={() => header.current?.measureInWindow((x, y, width, height) => setMenu({ x: x + width - 208, y: y + height }))}>
          <Icon name="SlidersHorizontal" size={view.layout.compact ? 16 : 14} color={c.foregroundMuted} />
        </FeedbackPressable>
      </View>}
      {!selection && menu && <ContextMenu view={view} anchor={menu} close={() => setMenu(null)} label={t('displayOptions')} actions={[
        { id: 'reply-time', label: t(showReplyTime ? 'hideActivityTime' : 'showActivityTime'), onSelect: () => setShowReplyTime(value => !value) },
        ...sortOptions.map(option => ({
          id: 'sort-' + option,
          label: (option === sort ? '✓ ' : '') + t(option),
          onSelect: () => setSort(option),
        })),
        ...[{ serverId: null, label: t('allHosts') }, ...hosts].map(entry => ({
          id: entry.serverId ?? 'all-hosts',
          label: entry.serverId === host ? `✓ ${entry.label}` : entry.label,
          onSelect: () => setHost(entry.serverId),
        })),
      ]} />}
      {visibleHosts.map(entry => {
        const hostProjects = orderedProjects.filter(project => project.hostId === entry.serverId);
        return hostProjects.length > 0 && <View key={entry.serverId} style={{ paddingBottom: 5 }}>
          {hostProjects.map(project => {
            const items = itemsByProject.get(project.key) ?? noWorkspaces;
            return <ProjectSection key={project.key} reference={project} items={items}
              status={projectStatuses.find(status => itemsByProject.has(projectStatusKey(project.key, status)))}
              open={isOpen(project, items)}
              setOpen={open => setExpanded(previous => ({ ...previous, [project.key]: open }))}
              online={entry.status === 'online'} view={view} replyFor={replyFor} now={now} showReplyTime={showReplyTime}
              selection={selection} startSelection={start} />;
          })}
        </View>;
      })}
      {!orderedProjects.length && <View style={{ padding: 8 }}>
        <InterfaceText style={{ color: c.foregroundMuted, fontSize: titleSize }}>{t('noWorkspaces')}</InterfaceText>
      </View>}
    </SidebarScrollView>
  </View>;
}
