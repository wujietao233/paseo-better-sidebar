import { defineTranslations, type PluginClientContext } from '@getpaseo/plugin/client';
import { WorkspaceSidebar } from './client/sidebar';

const translations = defineTranslations({
  resources: {
    en: {
      title: 'Better Sidebar',
      description: 'Sort workspaces by recent conversation activity and move them between projects.',
    },
    'zh-CN': {
      title: '侧边栏增强',
      description: '按最近会话活动排列工作区，并支持移动工作区到其他项目。',
    },
  },
});

export default function contribute(client: PluginClientContext) {
  return client.addSidebarView({
    id: 'better-sidebar',
    title: translations.message('title'),
    description: translations.message('description'),
    Component: WorkspaceSidebar,
  });
}
