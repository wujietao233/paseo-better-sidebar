import { useRef, useState } from 'react';
import { View } from 'react-native';
import { usePaseo, type PluginSidebarViewProps, type WorkspaceRef } from '@getpaseo/plugin/client';
import { Icon, useToast } from '@getpaseo/plugin/client/ui';
import { ActionDialog, DialogButtons } from './action-dialog';
import { useSidebarText } from './messages';
import { ContextMenu, type MenuPoint } from './context-menu';
import { FeedbackPressable, InterfaceText, sidebarFontSizes, sidebarRowMetrics } from './visuals';

export interface WorkspaceSelection {
  readonly selected: ReadonlyMap<string, WorkspaceRef>;
  readonly busy: boolean;
  toggle(items: readonly WorkspaceRef[]): void;
}

type BatchAction = 'pin' | 'unpin' | 'archive';

export function useWorkspaceSelection() {
  const { t } = useSidebarText();
  const paseo = usePaseo();
  const toast = useToast();
  const pending = useRef(false);
  const [selected, setSelected] = useState<ReadonlyMap<string, WorkspaceRef> | null>(null);
  const [busy, setBusy] = useState(false);

  function start(initial?: WorkspaceRef) {
    if (!pending.current) setSelected(new Map(initial ? [[initial.key, initial]] : []));
  }

  function stop() {
    if (!pending.current) setSelected(null);
  }

  function toggle(items: readonly WorkspaceRef[]) {
    if (pending.current || !items.length) return;
    setSelected(current => {
      if (!current) return current;
      const next = new Map(current);
      const remove = items.every(item => next.has(item.key));
      for (const item of items) {
        if (remove) next.delete(item.key);
        else next.set(item.key, item);
      }
      return next;
    });
  }

  async function apply(action: BatchAction) {
    if (pending.current || !selected?.size) return;
    pending.current = true;
    setBusy(true);
    const succeeded: string[] = [];
    let firstError: string | undefined;
    try {
      for (const item of selected.values()) {
        try {
          const workspace = paseo.workspaces.ref(item);
          if (action === 'archive') {
            const result = await workspace.archive();
            if (result.error || !result.archivedAt) throw new Error(result.error || t('archiveUnconfirmed'));
          } else {
            await workspace.setPinned(action === 'pin');
          }
          succeeded.push(item.key);
        } catch (error) {
          firstError ??= error instanceof Error ? error.message : String(error);
        }
      }
      setSelected(current => {
        if (!current) return current;
        const next = new Map(current);
        for (const key of succeeded) next.delete(key);
        return next;
      });
      const failures = selected.size - succeeded.length;
      if (failures) toast.error(t('batchFailed', { succeeded: succeeded.length, failed: failures }) + (firstError ? ` ${firstError}` : ''));
      else toast.show(t(action === 'archive' ? 'batchArchived' : action === 'pin' ? 'batchPinned' : 'batchUnpinned', { count: succeeded.length }), { variant: 'success' });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const selection: WorkspaceSelection | undefined = selected ? { selected, busy, toggle } : undefined;
  return { selection, start, stop, apply };
}

export function SelectionMark({ checked, size, color }: { checked: boolean | 'mixed'; size: number; color: string }) {
  const name = checked === 'mixed' ? 'SquareMinus' : checked ? 'SquareCheck' : 'Square';
  return <Icon name={name} size={size} color={color} />;
}

export function SelectionToolbar({ selection, expandedItems, stop, apply, view }: {
  selection: WorkspaceSelection;
  expandedItems: readonly WorkspaceRef[];
  stop(): void;
  apply(action: BatchAction): Promise<void>;
  view: PluginSidebarViewProps;
}) {
  const { t } = useSidebarText();
  const button = useRef<View>(null);
  const [menu, setMenu] = useState<MenuPoint | null>(null);
  const [archive, setArchive] = useState(false);
  const c = view.theme.colors;
  const { rowHeight, actionWidth, detailSize } = sidebarRowMetrics(view.layout);
  const { primary } = sidebarFontSizes(view.layout.compact);
  const count = selection.selected.size;
  const allExpandedSelected = expandedItems.length > 0 && expandedItems.every(item => selection.selected.has(item.key));
  const text = { color: c.foreground, fontSize: detailSize };
  async function confirmArchive() {
    await apply('archive');
    setArchive(false);
  }

  return <View style={{ borderBottomWidth: 1, borderBottomColor: c.border, paddingHorizontal: 8, paddingBottom: 4 }}>
    <View style={{ minHeight: rowHeight, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <InterfaceText accessibilityLiveRegion="polite" style={text}>{t(selection.busy ? 'processingCount' : 'selectedCount', { count })}</InterfaceText>
      <FeedbackPressable theme={view.theme} accessibilityRole="button" accessibilityLabel={t('exitSelection')} disabled={selection.busy}
        onPress={stop} style={{ width: actionWidth, minHeight: rowHeight, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="X" color={c.foregroundMuted} size={16} />
      </FeedbackPressable>
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <FeedbackPressable theme={view.theme} accessibilityRole="button" disabled={selection.busy || !expandedItems.length}
        onPress={() => selection.toggle(expandedItems)} style={{ paddingHorizontal: 6, minHeight: rowHeight, justifyContent: 'center' }}>
        <InterfaceText style={[text, { opacity: expandedItems.length ? 1 : 0.45 }]}>{t(allExpandedSelected ? 'deselectExpanded' : 'selectExpanded')}</InterfaceText>
      </FeedbackPressable>
      <View ref={button} collapsable={false}>
        <FeedbackPressable theme={view.theme} accessibilityRole="button" disabled={selection.busy || !count}
          accessibilityState={{ expanded: menu !== null }}
          onPress={() => button.current?.measureInWindow((x, y, width, height) => setMenu({ x: x + width - 208, y: y + height }))}
          style={{ paddingHorizontal: 8, minHeight: rowHeight, justifyContent: 'center', backgroundColor: c.surface2, opacity: count ? 1 : 0.45 }}>
          <InterfaceText style={text}>{t('batchActions')}</InterfaceText>
        </FeedbackPressable>
      </View>
    </View>
    {menu && <ContextMenu view={view} anchor={menu} close={() => setMenu(null)} label={t('batchActions')} actions={[
      { id: 'pin', label: t('pinSelected'), onSelect: () => { void apply('pin'); } },
      { id: 'unpin', label: t('unpinSelected'), onSelect: () => { void apply('unpin'); } },
      { id: 'archive', label: t('archiveSelected'), danger: true, onSelect: () => setArchive(true) },
    ]} />}
    {archive && <ActionDialog view={view} title={t('batchArchive')} open busy={selection.busy} close={() => setArchive(false)}>
      <InterfaceText style={{ color: c.foreground, fontSize: primary }}>{t('confirmBatchArchive', { count })}</InterfaceText>
      <DialogButtons view={view} busy={selection.busy} disabled={!count} close={() => setArchive(false)}
        submit={() => { void confirmArchive(); }} label={t('archive')} />
    </ActionDialog>}
  </View>;
}
