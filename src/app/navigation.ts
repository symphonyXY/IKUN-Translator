// 统一维护侧栏项目，页面切换与指示器共用。
import { LayoutDashboard, History, ClipboardCheck, Settings2 } from 'lucide-react';
export const nav = [
  { id: 'overview', label: '概览', icon: LayoutDashboard },
  { id: 'tasks', label: '任务与历史', icon: History },
  { id: 'check', label: 'Zotero 与自检', icon: ClipboardCheck },
  { id: 'settings', label: '设置', icon: Settings2 },
] as const;
