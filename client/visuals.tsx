import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View, type TextProps } from 'react-native';
import type { WorkspaceIndicator } from '@getpaseo/plugin';
import type { PluginSidebarViewProps } from '@getpaseo/plugin/client';
import { WorkspaceRowBadge } from '@getpaseo/plugin/client/ui';

const compactFontSizes = { heading: 16, primary: 15, secondary: 14, dialogTitle: 17 };
const desktopFontSizes = { heading: 13, primary: 12, secondary: 11, dialogTitle: 15 };

export function sidebarFontSizes(compact: boolean) {
  return compact ? compactFontSizes : desktopFontSizes;
}

export const interfaceFont = Platform.OS === 'web' ? { fontFamily: 'var(--paseo-ui-font, inherit)' } : undefined;

export function InterfaceText({ style, ...props }: TextProps) {
  return <Text {...props} style={[interfaceFont, style]} />;
}

export function sidebarRowMetrics({ compact, platform }: PluginSidebarViewProps['layout']) {
  return {
    rowHeight: compact ? 44 : 36,
    iconSize: compact ? 20 : 16,
    actionWidth: compact ? 30 : 24,
    titleSize: 14,
    detailSize: platform === 'web' ? 12 : 13,
  };
}

const projectColors = ['#7a6aa8', '#3d7ea6', '#388068', '#a4673a', '#b05c80', '#6a70b8', '#368080', '#b06260', '#8f7838', '#5179b0'];

export function projectColor(key: string) {
  let hash = 0;
  for (const character of key) hash = (31 * hash + character.charCodeAt(0)) >>> 0;
  return projectColors[hash % projectColors.length];
}

export function workspaceStatusColor(colors: PluginSidebarViewProps['theme']['colors'], status: WorkspaceIndicator) {
  return {
    needs_input: colors.statusWarning,
    failed: colors.statusDanger,
    running: colors.accent,
    attention: colors.statusSuccess,
    done: colors.border,
  }[status];
}

export const sidebarListStyles = StyleSheet.create({
  list: { paddingHorizontal: 8, paddingTop: 2, paddingBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 8 },
  rowContent: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 8,
    paddingVertical: 8,
    borderRadius: 8,
  },
  leading: { height: 20, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  title: { flex: 1, minWidth: 0, fontWeight: '400', lineHeight: 20 },
  action: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
});

export function SidebarDetail({ label, color, fontSize, accessibilityLabel }: {
  label: string;
  color: string;
  fontSize: number;
  accessibilityLabel?: string;
}) {
  // The badge uses Paseo's small text token, which is also used for sidebar timestamps.
  if (WorkspaceRowBadge) return <WorkspaceRowBadge label={label} accessibilityLabel={accessibilityLabel} />;
  return <InterfaceText numberOfLines={1} accessibilityLabel={accessibilityLabel} style={{ color, fontSize, lineHeight: 16 }}>{label}</InterfaceText>;
}

export function useMotion(target: number) {
  const value = useRef(new Animated.Value(target)).current;
  useEffect(() => {
    let active = true;
    let animation: ReturnType<typeof Animated.timing> | undefined;
    const run = (reduce: boolean) => {
      if (!active) return;
      animation?.stop();
      if (reduce) { value.setValue(target); return; }
      animation = Animated.timing(value, { toValue: target, duration: 120, easing: Easing.out(Easing.cubic), useNativeDriver: false });
      animation.start();
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(run);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', run);
    return () => { active = false; animation?.stop(); subscription.remove(); };
  }, [value, target]);
  return value;
}
export function FeedbackPressable({ theme, style, disabled, onHoverIn, onHoverOut, onFocus, onBlur, focusRef, hoverBackground, ...props }: import('react-native').PressableProps & { theme: import('@getpaseo/plugin/client').PluginSidebarViewProps['theme']; focusRef?: import('react').Ref<View>; hoverBackground?: string }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const c = theme.colors;
  return <Pressable {...props} ref={focusRef} disabled={disabled}
    onHoverIn={event => { setHovered(true); onHoverIn?.(event); }}
    onHoverOut={event => { setHovered(false); onHoverOut?.(event); }}
    onFocus={event => { const target = event.target as unknown as { matches?: (selector: string) => boolean }; setFocused(Platform.OS !== 'web' || !!target?.matches?.(':focus-visible')); onFocus?.(event); }}
    onBlur={event => { setFocused(false); onBlur?.(event); }}
    style={state => {
      const base = typeof style === 'function' ? style(state) : style;
      return [{ borderRadius: 5, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as import('react-native').ViewStyle, base, !disabled && (hovered || focused || state.pressed) && {
        backgroundColor: hoverBackground === 'transparent' ? 'transparent' : state.pressed ? c.surface2 : hoverBackground || c.surface1,
      }, !disabled && focused && Platform.OS === 'web' && { outlineStyle: 'solid', outlineWidth: 1, outlineOffset: -1, outlineColor: c.foregroundMuted } as import('react-native').ViewStyle];
    }} />;
}
