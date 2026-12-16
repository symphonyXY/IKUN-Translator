// 设置页：即改即生效，按外观、常规设置、程序更新、预览与存储四张独立清晰卡片排布。
import type { Workbench } from '../../app/use-workbench';
import { AppearanceSettings } from './appearance-settings';
import { DesktopSettings } from './desktop-settings';
import { UpstreamSettings } from './upstream-settings';
import { StorageSettings } from './storage-settings';

export function SettingsPage(props: Workbench) {
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">WORKSPACE / PREFERENCES</div>
          <h1>设置</h1>
          <p>外观、液态玻璃、常规桌面行为与程序更新均即时生效</p>
        </div>
      </div>
      <div className="settings-stack">
        <AppearanceSettings {...props} />
        <section className="panel settings-group" aria-label="常规设置">
          <DesktopSettings {...props} />
        </section>
        <UpstreamSettings {...props} />
        <StorageSettings {...props} />
      </div>
    </>
  );
}
