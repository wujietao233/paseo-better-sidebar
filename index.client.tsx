import type { PluginClientContext } from '@getpaseo/plugin/client';
import { messages } from './client/messages';
import { WorkspaceSidebar } from './client/sidebar';

export default function contribute(client: PluginClientContext) {
  return client.addSidebarView({
    id: 'better-sidebar',
    title: messages.message('title'),
    description: messages.message('description'),
    Component: WorkspaceSidebar,
  });
}
