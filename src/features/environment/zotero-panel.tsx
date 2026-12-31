// 负责多配置选择、两步拖入指引与安全退出安装的明确选择；不在后台自动结束 Zotero。
import { useEffect, useRef, useState } from 'react';
import { BookOpen, FolderOpen, RefreshCw, X } from 'lucide-react';
import { SelectMenu } from '../../components/select-menu';
import { pluginLabel } from './zotero-status';
export function ZoteroPanel({
  state,
  refresh,
  afterInstall,
  flash,
}: {
  state?: ZoteroState;
  refresh: () => Promise<void>;
  afterInstall: () => Promise<void>;
  flash: (message: string) => void;
}) {
  const [selected, setSelected] = useState(''),
    [busy, setBusy] = useState(false),
    [flow, setFlow] = useState<'choice' | 'guide' | null>(null),
    [message, setMessage] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const profile = state?.profiles.find((x) => x.id === selected) || state?.profiles[0];
  useEffect(() => {
    if (flow && !dialog.current?.open) dialog.current?.showModal();
    else if (!flow && dialog.current?.open) dialog.current.close();
  }, [flow]);
  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setMessage(String(error));
      flash(String(error));
    } finally {
      setBusy(false);
    }
  };
  const guide = () =>
    void act(async () => {
      await window.desktop?.showPlugin();
      setFlow('guide');
    });
  const install = (mode: 'offline' | 'close-restart') =>
    void act(async () => {
      if (!profile) return;
      const result = await window.desktop?.installPlugin({ profileId: profile.id, mode });
      if (!result) return;
      if (result.requiresChoice) {
        setFlow('choice');
        return;
      }
      setFlow(null);
      setMessage(result.message);
      flash(result.message);
      await afterInstall();
    });
  const running = !!state?.running.length,
    version = state?.bundled.version;
  return (
    <section className="panel zotero-panel" aria-label="Zotero 离线插件安装">
      <div className="zotero-heading">
        <div className="icon-box">
          <BookOpen />
        </div>
        <div className="grow">
          <strong>Zotero {state?.installs[0]?.version || '自动检测'}</strong>
          <p>
            {state?.error ||
              `${running ? '运行中' : '未运行'} · 内置插件 ${version || '不可用'} · 仅使用随包 .xpi`}
          </p>
        </div>
        <button className="button" disabled={busy} onClick={() => void act(refresh)}>
          <RefreshCw />
          重新检测
        </button>
      </div>
      {state?.installs[0] && <p className="environment-path">{state.installs[0].path}</p>}
      <div className="profile-picker">
        <span>目标配置</span>
        {state?.profiles.length ? (
          <SelectMenu
            label="Zotero 目标配置"
            value={profile?.id || ''}
            onChange={setSelected}
            options={state.profiles.map((p) => ({
              value: p.id,
              label: p.name + (p.default ? '（默认）' : ''),
            }))}
          />
        ) : (
          <p>未发现配置，请先启动 Zotero 一次，再重新检测。</p>
        )}
      </div>
      {profile && (
        <>
          <p className="environment-path">{profile.path}</p>
          <div className="plugin-facts">
            <span
              className={
                ['current', 'newer'].includes(profile.state)
                  ? 'diag-green'
                  : profile.state === 'unreadable'
                    ? 'diag-red'
                    : 'diag-yellow'
              }
            >
              {pluginLabel(profile)}
            </span>
            <span>
              文件 {profile.fileVersion || '无'} / 登记 {profile.registeredVersion || '无'}
            </span>
          </div>
        </>
      )}
      {!!state?.warnings.length && (
        <p className="environment-message">{state.warnings.join('；')}</p>
      )}
      <div className="actions">
        <button className="button" disabled={busy || !state?.bundled.valid} onClick={guide}>
          <FolderOpen />
          手动安装插件（查看拖入步骤）
        </button>
        <button
          className="button"
          disabled={
            busy || !profile || !state?.bundled.valid || !!state?.error || profile.state === 'newer'
          }
          onClick={() => {
            if (running) setFlow('choice');
            else install('offline');
          }}
        >
          {busy ? '正在处理…' : running ? '安装 / 更新选项' : '离线一键安装 / 更新'}
        </button>
        {!running && profile && (
          <button
            className="button"
            disabled={busy || !state?.installs.length}
            onClick={() =>
              void act(async () => {
                const result = await window.desktop?.launchZotero(profile.id);
                if (result) {
                  flash(result);
                  setMessage(result);
                }
                await refresh();
              })
            }
          >
            启动 Zotero
          </button>
        )}
      </div>
      {message && (
        <p className="environment-message" role="status">
          {message}
        </p>
      )}
      <dialog
        ref={dialog}
        className="environment-dialog"
        onCancel={(event) => {
          if (busy) event.preventDefault();
          else setFlow(null);
        }}
        onClick={(event) => {
          if (event.target === dialog.current && !busy) setFlow(null);
        }}
      >
        <div className="dialog-heading">
          <h2>{flow === 'choice' ? 'Zotero 正在运行' : '手动安装 Zotero 插件（2 步完成）'}</h2>
          <button
            className="icon-button"
            aria-label="关闭安装指引"
            disabled={busy}
            onClick={() => setFlow(null)}
          >
            <X />
          </button>
        </div>
        {flow === 'choice' ? (
          <>
            <p>目标：{profile?.name}。请先保存 Zotero 中的工作，再选择安装方式。</p>
            <button className="install-choice" disabled={busy} onClick={guide}>
              <strong>① 手动拖入安装（不用关闭 Zotero）</strong>
              <span>推荐 · 自动打开插件所在文件夹，直接拖进 Zotero 插件窗口即可安装</span>
            </button>
            <button
              className="install-choice"
              disabled={busy}
              onClick={() => install('close-restart')}
            >
              <strong>② 自动关闭 Zotero、装好插件并重新打开</strong>
              <span>
                {busy ? '正在等待退出或写入…' : '仅温柔请求正常退出；若 15 秒内未退出则自动取消'}
              </span>
            </button>
          </>
        ) : (
          <>
            <ol>
              <li>在 Zotero 顶部菜单点「工具 → 插件」，打开插件管理窗口。</li>
              <li>
                把刚为你打开文件夹里已选中的插件文件（.xpi）直接拖进 Zotero
                插件窗口并确认安装；随后核对端口一致即可。
              </li>
            </ol>
            <button className="button" disabled={busy} onClick={guide}>
              <FolderOpen />
              重新打开插件所在文件夹
            </button>
          </>
        )}
        {message && (
          <p className="environment-message" role="status">
            {message}
          </p>
        )}
        <p className="dialog-note">
          已有插件会先备份。安装后需由 Zotero 确认启用；不会改动文献或扩展数据库。
        </p>
      </dialog>
    </section>
  );
}
