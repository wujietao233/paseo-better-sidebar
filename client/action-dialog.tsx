import type { ReactNode } from 'react';
import { FeedbackPressable, InterfaceText as Text, sidebarFontSizes } from './visuals';
import { Modal, ScrollView, View, Pressable } from 'react-native';
import { useSidebarText } from './messages';
import type { PluginSidebarViewProps } from '@getpaseo/plugin/client';

/** Keep the editor inside the sidebar's owning view on desktop and compact drawers. */
export function ActionDialog({ open, title, close, busy, view, children }: {open:boolean;title:string;close():void;busy:boolean;view:PluginSidebarViewProps;children:ReactNode}) {
  const { t } = useSidebarText();
  const c=view.theme.colors;
  return <Modal transparent visible={open} animationType="fade" onRequestClose={()=>{if(!busy)close()}}>
    <View style={{flex:1,justifyContent:'center',alignItems:'center',padding:16,backgroundColor:'rgba(0,0,0,0.35)'}} {...{onKeyDown:(event:{key:string;stopPropagation():void})=>{if(event.key==='Escape'){event.stopPropagation();if(!busy)close()}}}}>
      <Pressable accessibilityLabel={t('closeDialog', { title })} disabled={busy} onPress={close} style={{position:"absolute",top:0,bottom:0,left:0,right:0}}/>
      <View accessibilityRole="none" role="dialog" accessibilityLabel={title} accessibilityViewIsModal style={{width:'100%',maxWidth:420,maxHeight:'90%',borderRadius:10,backgroundColor:c.surface0,borderWidth:1,borderColor:c.border,padding:16}}>
        <Text style={{color:c.foreground,fontSize:sidebarFontSizes(view.layout.compact).dialogTitle,fontWeight:'600',marginBottom:16}}>{title}</Text>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:12}}>{children}</ScrollView>
      </View>
    </View>
  </Modal>;
}

export function DialogButtons({ view, busy, disabled, close, submit, label }: {
  view: PluginSidebarViewProps; busy: boolean; disabled?: boolean; close(): void; submit(): void; label: string;
}) {
  const { t } = useSidebarText();
  const c = view.theme.colors;
  const { primary } = sidebarFontSizes(view.layout.compact);
  return <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
    <FeedbackPressable theme={view.theme} disabled={busy} onPress={close} style={{ padding: 8 }}><Text style={{ color: c.foregroundMuted, fontSize: primary }}>{t('cancel')}</Text></FeedbackPressable>
    <FeedbackPressable theme={view.theme} disabled={busy || disabled} onPress={submit}
      style={{ padding: 8, borderRadius: 5, backgroundColor: c.surface2, opacity: busy || disabled ? 0.55 : 1 }}>
      <Text style={{ color: c.foreground, fontSize: primary }}>{busy ? t('processing') : label}</Text>
    </FeedbackPressable>
  </View>;
}
