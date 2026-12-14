// 设置页：即改即生效，按外观、Windows 伴侣、版本与上游更新、预览与存储四张独立清晰卡片排布。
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
          <p>外观、液态玻璃、Windows 伴侣行为与上游更新检测均即时生效</p>
        </div>
      </div>
      <div className="settings-stack">
        <AppearanceSettings {...props} />
        <section className="panel settings-group" aria-label="Windows 伴侣">
          <DesktopSettings {...props} />
        </section>
        <UpstreamSettings {...props} />
        <StorageSettings {...props} />
      </div>
    </>
  );
}
