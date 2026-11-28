// AppearanceSettings 只维护页面布局，桌面操作由工作台 hook 提供。
import type { Workbench } from '../../app/use-workbench';
import { SelectMenu } from '../../components/select-menu';
import { ThemeSwitch } from '../../components/theme-switch';
import type { Material } from '../../app/types';
type Props = Pick<
  Workbench,
  'theme' | 'setTheme' | 'material' | 'setMaterial' | 'motion' | 'setMotion'
>;
export function AppearanceSettings({
  theme,
  setTheme,
  material,
  setMaterial,
  motion,
  setMotion,
}: Props) {
  return (
    <>
      <div className="settings-group">
        <h2>外观与动效</h2>
        <div className="setting-row">
          <div>
            <strong>主题</strong>
            <p>默认跟随 Windows 外观</p>
          </div>
          <ThemeSwitch value={theme} onChange={setTheme} />
        </div>
        <div className="setting-row">
          <div>
            <strong>玻璃质感</strong>
            <p>系统关闭透明或高对比度时自动使用实底</p>
          </div>
          <SelectMenu
            label="玻璃质感"
            value={material}
            onChange={(v) => setMaterial(v as Material)}
            options={[
              { value: 'clear', label: '通透' },
              { value: 'standard', label: '标准' },
              { value: 'solid', label: '实底' },
            ]}
          />
        </div>
        <div className="setting-row">
          <div>
            <strong>动效强度</strong>
            <p>也会遵循系统的减少动画设置</p>
          </div>
          <SelectMenu
            label="动效强度"
            value={motion}
            onChange={setMotion}
            options={[
              { value: 'normal', label: '标准' },
              { value: 'off', label: '关闭' },
            ]}
          />
        </div>
      </div>
    </>
  );
}
