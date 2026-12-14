// 概览和插件面板共用状态文案，不把“文件存在”误报为“已启用”。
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
  const profile = state?.profiles[0],
    ready = ['current', 'newer'].includes(profile?.state || '');
  return (
    <>
      <div className="card-top">
        <div className="icon-box">
          <BookOpen />
        </div>
        <span
          className={'status ' + (state?.error ? 'diag-red' : ready ? 'diag-green' : 'diag-yellow')}
        >
          <i />
          {state
            ? state.error
              ? '检测受限'
              : state.running.length
                ? 'Zotero 运行中'
                : state.installs.length
                  ? 'Zotero 未运行'
                  : '未发现 Zotero'
            : '检测中'}
        </span>
      </div>
      <h3>Zotero {state?.installs[0]?.version || '联动'}</h3>
      <p title={state?.installs[0]?.path}>
        {state?.error || state?.installs[0]?.path || '正在自动查找安装目录与配置'}
      </p>
      <div className="endpoint">
        <span>默认配置 · 插件 {profile?.fileVersion || '—'}</span>
        <b>{pluginLabel(profile)}</b>
      </div>
      <p className="zotero-contact">
        {contact
          ? `最近请求 ${new Date(contact.at).toLocaleTimeString()}`
          : '尚未收到插件请求 · 请确认两端端口一致'}
      </p>
      <div className="actions">
        <button className="button" onClick={showPlugin}>
          <FolderOpen />
          查看离线插件
        </button>
        <button className="button" onClick={open}>
          <ClipboardCheck />
          安装与自检
        </button>
      </div>
    </>
  );
}
