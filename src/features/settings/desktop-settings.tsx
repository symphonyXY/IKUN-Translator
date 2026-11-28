// DesktopSettings 只维护页面布局，桌面操作由工作台 hook 提供。
import type { Workbench } from '../../app/use-workbench';
import { SelectMenu } from '../../components/select-menu';
import { SettingToggle } from './setting-toggle';
type Props = Pick<
  Workbench,
  | 'preferences'
  | 'save'
  | 'closeBehavior'
  | 'setCloseBehavior'
  | 'port'
  | 'setPort'
  | 'busy'
  | 'engine'
  | 'engineAction'
>;
export function DesktopSettings({
  preferences,
  save,
  closeBehavior,
  setCloseBehavior,
  port,
  setPort,
  busy,
  engine,
  engineAction,
}: Props) {
  return (
    <>
      <div className="settings-group">
        <h2>Windows 伴侣</h2>
        <SettingToggle
          label="开机静默自启"
          description="登录 Windows 后启动引擎，主窗口保持隐藏"
          setting="loginAtStartup"
          preferences={preferences}
          save={save}
        />
        <SettingToggle
          label="悬浮迷你胶囊"
          description="仅在翻译时浮现，拖动可记住位置"
          setting="miniPill"
          preferences={preferences}
          save={save}
        />
        <SettingToggle
          label="完成或出错通知"
          description="点击系统通知可定位文献记录"
          setting="notifications"
          preferences={preferences}
          save={save}
        />
        <div className="setting-row">
          <div>
            <strong>关闭行为</strong>
            <p>点击窗口关闭按钮时</p>
          </div>
          <SelectMenu
            label="关闭行为"
            value={closeBehavior}
            onChange={setCloseBehavior}
            options={[
              { value: 'exit', label: '退出应用' },
              { value: 'tray', label: '缩进托盘' },
            ]}
          />
        </div>
        <div className="setting-row">
          <div>
            <strong>服务端口</strong>
            <p>保存后重启服务；同时修改 Zotero 插件中的端口</p>
          </div>
          <div className="actions">
            <input
              className="port"
              aria-label="服务端口"
              value={port}
              onChange={(e) => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))}
            />
            <button
              className="button"
              disabled={busy || engine.status === 'starting' || engine.status === 'stopping'}
              onClick={() => engineAction(() => window.desktop?.setPort(Number(port)))}
            >
              应用端口
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
