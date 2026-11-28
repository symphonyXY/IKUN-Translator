// 设置页将外观、Windows 行为及存储操作组合为三组。
import type { Workbench } from '../../app/use-workbench';
import { AppearanceSettings } from './appearance-settings';
import { DesktopSettings } from './desktop-settings';
import { StorageSettings } from './storage-settings';
export function SettingsPage(props: Workbench) {
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">WORKSPACE / PREFERENCES</div>
          <h1>设置</h1>
          <p>调整工作台外观和应用行为</p>
        </div>
      </div>
      <div className="settings-panel panel">
        <AppearanceSettings {...props} />
        <DesktopSettings {...props} />
        <StorageSettings {...props} />
      </div>
    </>
  );
}
