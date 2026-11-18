import { memo, useState, useEffect, useRef, useCallback, useContext } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { EditorContext } from '../EditorContext';

function ServiceNode({ id, data, selected }: NodeProps) {
  const { onLabelChange, tool, onCloneNode, isDark } = useContext(EditorContext);
  const label  = data.label  as string;
  const styles = data.styles as Record<string, string>;

  const [editing, setEditing] = useState(false);
  const [draft,   setDraft]   = useState('');
  const [hovered, setHovered] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const startEdit = useCallback(() => {
    if (tool !== 'select') return;
    setDraft(label);
    setEditing(true);
  }, [label, tool]);

  const commit = useCallback(() => {
    setEditing(false);
    if (draft.trim() && draft !== label) onLabelChange(id, draft.trim());
  }, [draft, id, label, onLabelChange]);

  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  const hasStyle   = !!(styles.backgroundColor || styles.borderColor);
  const bg         = hasStyle ? styles.backgroundColor : isDark ? '#1f2937' : '#ffffff';
  const borderCol  = hasStyle ? styles.borderColor     : isDark ? '#4b5563' : '#d1d5db';
  const textColor  = hasStyle ? (styles.color ?? (isDark ? '#f9fafb' : '#111827')) : (isDark ? '#f3f4f6' : '#111827');
  const borderStyle = (styles.borderStyle as string) ?? 'solid';

  const ringColor = selected
    ? '#6366f1'
    : hovered && tool === 'clone' ? '#f59e0b'
    : 'transparent';

  // Handles: visible on hover or selected, subtle otherwise
  const showHandles = hovered || selected;
  const handleBase: React.CSSProperties = {
    width: 10, height: 10,
    background: isDark ? '#818cf8' : '#6366f1',
    border: `2px solid ${isDark ? '#111827' : '#fff'}`,
    borderRadius: '50%',
    opacity: showHandles ? 1 : 0,
    transition: 'opacity .15s, transform .15s',
    transform: showHandles ? 'scale(1)' : 'scale(0.6)',
    zIndex: 10,
  };

  return (
    <>
      {/* All 4 directions — connectionMode="loose" lets any connect to any */}
      <Handle type="source" position={Position.Top}    style={{ ...handleBase, top: -5 }}    />
      <Handle type="source" position={Position.Right}  style={{ ...handleBase, right: -5 }}  />
      <Handle type="source" position={Position.Bottom} style={{ ...handleBase, bottom: -5 }} />
      <Handle type="source" position={Position.Left}   style={{ ...handleBase, left: -5 }}   />

      <div
        onDoubleClick={startEdit}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={() => { if (tool === 'clone') onCloneNode(id); }}
        style={{
          backgroundColor: bg,
          borderColor: borderCol,
          borderWidth: 2,
          borderStyle,
          color: textColor,
          borderRadius: 6,
          padding: '6px 12px',
          minWidth: 110,
          maxWidth: 240,
          textAlign: 'center',
          fontSize: 12,
          lineHeight: 1.45,
          outline: `2px solid ${ringColor}`,
          outlineOffset: 2,
          boxShadow: isDark ? '0 2px 6px rgba(0,0,0,.4)' : '0 1px 4px rgba(0,0,0,.08)',
          userSelect: 'none',
          position: 'relative',
          transition: 'outline-color .1s, box-shadow .1s',
        }}
      >
        {tool === 'clone' && hovered && (
          <div style={{
            position: 'absolute', top: -9, right: -9,
            width: 18, height: 18, borderRadius: '50%',
            background: '#f59e0b', color: '#fff',
            fontSize: 14, fontWeight: 700, lineHeight: '18px', textAlign: 'center',
            pointerEvents: 'none', zIndex: 20,
          }}>+</div>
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
              fontSize: 12, textAlign: 'center', width: '100%', color: 'inherit',
            }}
          />
        ) : (
          <div dangerouslySetInnerHTML={{ __html: label }} />
        )}
      </div>
    </>
  );
}

export default memo(ServiceNode);
