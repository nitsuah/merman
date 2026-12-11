import { useState } from 'react';

// ─── Toolbar button ──────────────────────────────────────────────────────────

export function ToolBtn({ active, onClick, title, children, isDark, testId }: {
  active?: boolean; onClick: () => void; title: string; isDark: boolean; children: React.ReactNode; testId?: string;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button title={title} aria-label={title} onClick={onClick} data-testid={testId}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: 30, height: 30, borderRadius: 6, border: 'none', flexShrink: 0,
        background: active ? '#6366f1' : hov ? (isDark ? '#374151' : '#f3f4f6') : 'transparent',
        color: active ? '#fff' : isDark ? '#d1d5db' : '#374151',
        cursor: 'pointer', transition: 'background .1s, color .1s',
      }}
    >{children}</button>
  );
}
export const Sep = (isDark: boolean) => <div style={{ width: 1, height: 20, background: isDark ? '#374151' : '#e5e7eb', margin: '0 2px', flexShrink: 0 }} />;
