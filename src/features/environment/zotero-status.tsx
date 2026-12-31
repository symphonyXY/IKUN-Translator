// 概览和插件面板共用状态文案：严格区分运行中（绿）、未运行（中性灰）、待配置（橙黄）与异常（红）。
import { BookOpen, ClipboardCheck, FolderOpen } from 'lucide-react';

export function pluginLabel(profile?: ZoteroProfile) {
  return (
    (
      {
        current: '已安装并启用',
        newer: '已安装较新版本',
        outdated: '可离线更新',
        pending: '待 Zotero 确认',
        missing: '未安装',
        disabled: '已禁用',
        inactive: '尚未启用',
        unreadable: '信息无法读取',
      } as Record<string, string>
    )[profile?.state || ''] || '未发现配置'
  );
}

export function resolveZoteroBadge(state?: ZoteroState): {
  badgeClass: string;
  badgeText: string;
  subtitle: string;
} {
  if (!state) {
    return {
      badgeClass: 'checking',
      badgeText: '检测中',
      subtitle: '正在自动查找安装目录与配置',
    };
  }
  const profile = state.profiles[0];
  const installed = state.installs.length > 0;
  const running = state.running.length > 0;
  const pluginReady = ['current', 'newer'].includes(profile?.state || '');
  const pluginBroken = !state.bundled.valid || profile?.state === 'unreadable';

  if (state.error) {
    return {
      badgeClass: 'diag-red',
      badgeText: 'Zotero 检测异常',
      subtitle: state.error,
    };
  }
  if (!installed) {
    return {
      badgeClass: 'diag-red',
      badgeText: '未发现 Zotero',
      subtitle: '未检测到 Zotero 安装目录，请先安装或启动一次 Zotero',
    };
  }
  if (pluginBroken) {
    return {
      badgeClass: 'diag-red',
      badgeText: 'Zotero 插件异常',
      subtitle: state.bundled.error || '无法读取 Zotero 扩展信息，请前往环境配置排查',
    };
  }
  if (!pluginReady) {
    return {
      badgeClass: 'diag-yellow',
      badgeText:
        profile?.state === 'outdated'
          ? 'Zotero 插件可更新'
          : profile?.state === 'disabled'
            ? 'Zotero 插件已禁用'
            : 'Zotero 待配置插件',
      subtitle: state.installs[0]?.path || '请在环境配置中安装或启用插件',
    };
  }
  if (!running) {
    return {
      badgeClass: '',
      badgeText: 'Zotero 未运行',
      subtitle: state.installs[0]?.path || 'Zotero 当前未启动',
    };
  }
  return {
    badgeClass: 'diag-green',
    badgeText: 'Zotero 运行中',
    subtitle: state.installs[0]?.path || 'Zotero 正在运行',
  };
}

export function ZoteroOverview({
  state,
  contact,
  open,
  showPlugin,
}: {
  state?: ZoteroState;
  contact: BackendActivity['contact'];
  open: () => void;
  showPlugin: () => void;
}) {
  const profile = state?.profiles[0];
  const { badgeClass, badgeText, subtitle } = resolveZoteroBadge(state);
  const pluginReady = ['current', 'newer'].includes(profile?.state || '');

  return (
    <>
      <div className="card-top">
        <div className="icon-box">
          <BookOpen />
        </div>
        <span className={'status ' + badgeClass}>
          <i />
          {badgeText}
        </span>
      </div>
      <h3>Zotero {state?.installs[0]?.version || '联动'}</h3>
      <p title={subtitle}>{subtitle}</p>
      <div className="endpoint">
        <span>默认配置 · 插件 {profile?.fileVersion || '—'}</span>
        <b>{pluginLabel(profile)}</b>
      </div>
      <p className="zotero-contact">
        {state?.error
          ? '请前往环境配置重新检测 Zotero 状态'
          : state && !state.installs.length
            ? '未找到 Zotero 程序 · 安装后点击“环境配置”一键连接'
            : contact
              ? `最近请求 ${new Date(contact.at).toLocaleTimeString()}`
              : state && !state.running.length
                ? pluginReady
                  ? '插件已就绪 · 打开 Zotero 后可右键 PDF 发起翻译'
                  : 'Zotero 暂未启动 · 请先前往环境配置安装插件'
                : '尚未收到插件请求 · 请确认两端端口一致'}
      </p>
      <div className="actions">
        <button className="button" onClick={showPlugin}>
          <FolderOpen />
          打开插件文件夹
        </button>
        <button className="button" onClick={open}>
          <ClipboardCheck />
          环境配置
        </button>
      </div>
    </>
  );
}
