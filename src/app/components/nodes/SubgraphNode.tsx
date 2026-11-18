import { memo, useState, useEffect, useRef, useCallback, useContext } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import { SideHandles, useIsConnectTarget } from './handles';
import { EditorContext } from '../EditorContext';

function SubgraphNode({ id, data, selected }: NodeProps) {
  const { onLabelChange, tool, onCloneNode, isDark } = useContext(EditorContext);
  const label  = data.label  as string;
  const styles = (data.styles ?? {}) as Record<string, string>;
  const isTarget = useIsConnectTarget(id);

  const [editing, setEditing] = useState(false);
  const [draft,   setDraft]   = useState('');
  const [hovered, setHovered] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const startEdit = useCallback(() => { setDraft(label); setEditing(true); }, [label]);
  const commit = useCallback(() => {
    setEditing(false);
    if (draft.trim() && draft !== label) onLabelChange(id, draft.trim());
  }, [draft, id, label, onLabelChange]);
  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  const hasStyle   = !!(styles.backgroundColor || styles.borderColor);
  const bg         = hasStyle ? styles.backgroundColor : isDark ? 'rgba(31,41,55,.5)' : 'rgba(249,250,251,.65)';
  const borderCol  = hovered && tool === 'clone'
    ? '#f59e0b'
    : (hasStyle ? styles.borderColor : isDark ? '#374151' : '#9ca3af');
  const titleColor = hasStyle ? (styles.color ?? (isDark ? '#e5e7eb' : '#374151')) : (isDark ? '#d1d5db' : '#374151');


  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        width: '100%', height: '100%', borderRadius: 8,
        borderWidth: 1,
        borderStyle: (styles.borderStyle as string) ?? 'solid',
        borderColor: isTarget ? '#22c55e' : borderCol,
        boxShadow: isTarget ? '0 0 0 2px #22c55e' : undefined,
        backgroundColor: bg,
        boxSizing: 'border-box', overflow: 'visible', position: 'relative',
        transition: 'border-color .1s',
      }}
    >
      <NodeResizer
        minWidth={140} minHeight={80}
        isVisible={selected && tool === 'select'}
        color="#6366f1"
        lineStyle={{ strokeDasharray: '4 2' }}
      />

      <SideHandles nodeId={id} visible={hovered || !!selected} isDark={isDark} />

      {/* Title bar */}
      <div
        onDoubleClick={startEdit}
        onClick={() => { if (tool === 'clone') onCloneNode(id); }}
        style={{
          padding: '4px 10px',
          borderBottom: `1px solid ${borderCol}`,
          fontSize: 11, fontWeight: 700, letterSpacing: '.02em',
          color: titleColor,
          cursor: tool === 'clone' ? 'copy' : tool === 'select' ? 'text' : 'default',
          background: isDark ? 'rgba(17,24,39,.45)' : 'rgba(255,255,255,.6)',
          minHeight: 28, display: 'flex', alignItems: 'center', gap: 6, borderRadius: '8px 8px 0 0',
        }}
      >
        {tool === 'clone' && hovered && (
          <span style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 15, height: 15, borderRadius: '50%',
            background: '#f59e0b', color: '#fff', fontSize: 12, fontWeight: 700, flexShrink: 0,
          }}>+</span>
        )}
        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={e => {
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') setEditing(false);
              e.stopPropagation();
            }}
            onClick={e => e.stopPropagation()}
            style={{
              border: 'none', outline: 'none', background: 'transparent',
              fontSize: 11, fontWeight: 700, width: '100%', color: 'inherit',
            }}
          />
        ) : label}
        {data.direction ? <span style={{ marginLeft: 'auto', fontSize: 9, fontWeight: 500, opacity: .55 }}>{String(data.direction)}</span> : null}
      </div>
    </div>
  );
}

export default memo(SubgraphNode);
