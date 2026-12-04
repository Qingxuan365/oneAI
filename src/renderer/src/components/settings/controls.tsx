import React, { useEffect, useState } from 'react';

/** 设置页通用控件：分节标题、开关、整数输入框与行样式 */

export const optionClass = (active: boolean) => (active ? 'option-active' : 'option');
export const SETTINGS_ROW_CLASS = 'settings-row flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-ui text-fg-muted';

export const Section: React.FC<{ title: string; hint?: string; aside?: React.ReactNode; children: React.ReactNode }> = ({ title, hint, aside, children }) => (
  <section className="space-y-2.5">
    <div className="settings-section-head">
      <h3 className="settings-section-title">
        {title}
        {hint && <span className="ml-2 text-xs font-normal text-fg-faint">{hint}</span>}
      </h3>
      <span className="home-rule" aria-hidden="true" />
      {aside}
    </div>
    {children}
  </section>
);

export const Switch: React.FC<{ checked: boolean; onChange: (checked: boolean) => void; label: string }> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative h-[22px] w-10 shrink-0 rounded-full p-0.5 transition-colors duration-200 shadow-inner ${checked ? 'bg-primary' : 'bg-control-hover/90'}`}
  >
    <span className={`block h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.32)] transition-transform duration-200 ${checked ? 'translate-x-[18px]' : 'translate-x-0'}`} />
  </button>
);


/** 整数输入框：输入过程中允许暂时为空或只有负号，合法且在范围内时即时生效，失焦时补齐为范围内的值 */
export const IntField: React.FC<{ value: number; min: number; max: number; label: string; onCommit: (value: number) => void }> = ({ value, min, max, label, onCommit }) => {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  // ± 按钮、恢复默认等外部改动后，没在输入时同步显示
  useEffect(() => { if (!focused) setText(String(value)); }, [value, focused]);
  const parse = (raw: string) => (/^-?\d+$/.test(raw.trim()) ? Number(raw.trim()) : null);
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={label}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        setText(e.target.value);
        const parsed = parse(e.target.value);
        if (parsed !== null && parsed >= min && parsed <= max) onCommit(parsed);
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parse(text);
        if (parsed !== null) onCommit(Math.max(min, Math.min(max, parsed)));
        else setText(String(value));
      }}
      className="input w-16 select-text text-center font-mono"
    />
  );
};

