// 带说明的布尔偏好开关，保持现有可访问性和保存行为。
type Props = {
  label: string;
  description: string;
  setting: 'loginAtStartup' | 'miniPill' | 'notifications';
  preferences: Preferences;
  save: (patch: Partial<Preferences>) => Promise<void>;
};
export function SettingToggle({ label, description, setting, preferences, save }: Props) {
  return (
    <div className="setting-row">
      <div>
        <strong>{label}</strong>
        <p>{description}</p>
      </div>
      <button
        className={'switch ' + (preferences[setting] ? 'on' : '')}
        onClick={() => void save({ [setting]: !preferences[setting] })}
        role="switch"
        aria-checked={preferences[setting]}
        aria-label={label}
      >
        <span />
      </button>
    </div>
  );
}
