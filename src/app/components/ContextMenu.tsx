import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface MenuAction {
  label: string;
  icon?: React.ReactNode;
  shortcut?: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export interface ChipGroup {
  kind: 'chips';
  label: string;
  options: { id: string; label: string; active: boolean; dot?: string }[];
  onSelect: (id: string) => void;
}

export type MenuEntry = MenuAction | { kind: 'sep' } | ChipGroup;

interface Props {
  x: number;
  y: number;
  entries: MenuEntry[];
  onClose: () => void;
  isDark: boolean;
}

export function ContextMenu({ x, y, entries, onClose, isDark }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  // adjust to stay inside viewport
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.right > window.innerWidth - 8)  el.style.left = `${x - r.width}px`;
    if (r.bottom > window.innerHeight - 8) el.style.top = `${y - r.height}px`;
  }, [x, y]);

  // close on outside click or Escape
  useEffect(() => {
    let active = false;
    const tid = window.setTimeout(() => { active = true; }, 80);
    const down = (e: MouseEvent) => {
      if (active && !ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      clearTimeout(tid);
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);

  const bg     = isDark ? '#1f2937' : '#ffffff';
  const border = isDark ? '#374151' : '#e5e7eb';
  const shadow = isDark ? '0 8px 24px rgba(0,0,0,.6)' : '0 4px 16px rgba(0,0,0,.12)';
  const txtNorm  = isDark ? '#e5e7eb' : '#111827';
  const txtMuted = isDark ? '#6b7280' : '#9ca3af';
  const hoverBg  = isDark ? '#374151' : '#f3f4f6';
  const dangerTxt = '#ef4444';
  const dangerHov = isDark ? 'rgba(239,68,68,.15)' : '#fef2f2';

  return createPortal(
    <div
      ref={ref}
      onContextMenu={e => e.preventDefault()}
      style={{
        position: 'fixed',
        left: x,
        top: y,
        zIndex: 99999,
        minWidth: 192,
        background: bg,
        border: `1px solid ${border}`,
        borderRadius: 10,
        boxShadow: shadow,
        padding: '4px 0',
        userSelect: 'none',
        fontSize: 13,
      }}
    >
      {entries.map((entry, i) => {
        if ('kind' in entry && entry.kind === 'sep') {
          return <div key={i} style={{ borderTop: `1px solid ${border}`, margin: '4px 0' }} />;
        }

        if ('kind' in entry && entry.kind === 'chips') {
          const cg = entry as ChipGroup;
          return (
            <div key={i} style={{ padding: '6px 10px' }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: txtMuted, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6 }}>
                {cg.label}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {cg.options.map(opt => (
                  <button
                    key={opt.id}
                    onClick={() => { cg.onSelect(opt.id); onClose(); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 4,
                      padding: '2px 8px', borderRadius: 12, fontSize: 11, cursor: 'pointer',
                      border: `1.5px solid ${opt.active ? '#6366f1' : (isDark ? '#4b5563' : '#d1d5db')}`,
                      background: opt.active ? (isDark ? 'rgba(99,102,241,.2)' : '#ede9fe') : 'transparent',
                      color: opt.active ? '#818cf8' : txtNorm,
                      fontWeight: opt.active ? 600 : 400,
                      transition: 'all .1s',
                    }}
                  >
                    {opt.dot && (
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: opt.dot, flexShrink: 0 }} />
                    )}
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          );
        }

        // Normal action
        const action = entry as MenuAction;
        return (
          <button
            key={i}
            disabled={action.disabled}
            onClick={() => { if (!action.disabled) { action.onClick(); onClose(); } }}
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              width: '100%', padding: '6px 12px',
              border: 'none', background: 'transparent', textAlign: 'left',
              color: action.danger ? dangerTxt : txtNorm,
              cursor: action.disabled ? 'default' : 'pointer',
              opacity: action.disabled ? 0.45 : 1,
              fontSize: 13,
              transition: 'background .08s',
            }}
            onMouseEnter={e => {
              if (!action.disabled)
                (e.currentTarget as HTMLButtonElement).style.background =
                  action.danger ? dangerHov : hoverBg;
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
            }}
          >
            <span style={{ width: 16, height: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.7, flexShrink: 0 }}>
              {action.icon}
            </span>
            <span style={{ flex: 1 }}>{action.label}</span>
            {action.shortcut && (
              <span style={{ fontSize: 10, color: txtMuted, fontFamily: 'monospace' }}>{action.shortcut}</span>
            )}
          </button>
        );
      })}
    </div>,
    document.body
  );
}
