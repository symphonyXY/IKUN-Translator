// 外观与液态玻璃设置：即改即生效，支持 4 外观、4 系统强调色与 0-100% 无级玻璃透度调节。
import type { Workbench } from '../../app/use-workbench';
import type { Palette } from '../../app/types';
import { SelectMenu } from '../../components/select-menu';
import { ThemeSwitch } from '../../components/theme-switch';

type Props = Pick<
  Workbench,
  | 'theme'
  | 'setTheme'
  | 'palette'
  | 'setPalette'
  | 'glassOpacity'
  | 'setGlassOpacity'
  | 'motion'
  | 'setMotion'
>;

const PALETTES: { value: Palette; label: string; dot: string }[] = [
  { value: 'graphite', label: '钛金石墨', dot: '#52525B' },
  { value: 'blue', label: '苹果蓝', dot: '#006CE0' },
  { value: 'indigo', label: '靛青', dot: '#5856D6' },
  { value: 'teal', label: '清碧', dot: '#007A87' },
];

function opacityStageLabel(value: number) {
  if (value <= 20) return 'Clear · 通透';
  if (value >= 85) return 'Tinted · 实底';
  return 'Regular · 均衡';
}

export function AppearanceSettings({
  theme,
  setTheme,
  palette,
  setPalette,
  glassOpacity,
  setGlassOpacity,
  motion,
  setMotion,
}: Props) {
  return (
    <section className="panel settings-group" aria-label="外观与液态玻璃">
      <h2>外观与液态玻璃</h2>
      <div className="setting-row">
        <div>
          <strong>外观主题</strong>
          <p>支持浅色、深色、夜间暖暗护眼与跟随 Windows 外观</p>
        </div>
        <ThemeSwitch value={theme} onChange={setTheme} />
      </div>

      <div className="setting-row">
        <div>
          <strong>系统强调色</strong>
          <p>默认钛金石墨，所有组合满足高对比可读性</p>
        </div>
        <div className="palette-picker" role="radiogroup" aria-label="系统强调色">
          {PALETTES.map((item) => (
            <button
              key={item.value}
              type="button"
              role="radio"
              aria-checked={palette === item.value}
              className="palette-swatch"
              onClick={() => setPalette(item.value)}
            >
              <i style={{ background: item.dot }} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="setting-row">
        <div>
          <strong>液态玻璃透度</strong>
          <p>实时联动 Win11 原生材质；系统关闭透明或高对比时自动回退实底</p>
        </div>
        <div className="glass-slider-wrap">
          <div className="glass-slider-head">
            <span>{opacityStageLabel(glassOpacity)}</span>
            <b>{glassOpacity}%</b>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            aria-label="液态玻璃透度"
            className="glass-slider"
            value={glassOpacity}
            onChange={(e) => setGlassOpacity(Number(e.target.value))}
          />
        </div>
      </div>

      <div className="setting-row">
        <div>
          <strong>物理动效与追光</strong>
          <p>控制弹簧滑块、镜面亮边与微磁吸；同时遵循系统的减少动画偏好</p>
        </div>
        <SelectMenu
          label="物理动效与追光"
          value={motion}
          onChange={setMotion}
          options={[
            { value: 'normal', label: '标准物理动效' },
            { value: 'off', label: '关闭动效' },
          ]}
        />
      </div>
    </section>
  );
}
