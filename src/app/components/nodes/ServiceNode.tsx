import { memo, useState, useEffect, useRef, useCallback, useContext } from 'react';
import type { NodeProps } from '@xyflow/react';
import { EditorContext } from '../EditorContext';
import { SideHandles, useIsConnectTarget } from './handles';
import type { NodeShape } from '../../utils/parseMermaid';

// Polygon shapes drawn as SVG (viewBox 0..100, stretched to the node box)
const POLY: Partial<Record<NodeShape, string>> = {
  diamond: '50,0 100,50 50,100 0,50',
  hexagon: '12,0 88,0 100,50 88,100 12,100 0,50',
  parallelogram: '12,0 100,0 88,100 0,100',
  parallelogram_alt: '0,0 88,0 100,100 12,100',
  trapezoid: '12,0 88,0 100,100 0,100',
  trapezoid_alt: '0,0 100,0 88,100 12,100',
  asymmetric: '0,0 100,0 100,100 0,100 12,50',
};

function ServiceNode({ id, data, selected }: NodeProps) {
  const { onLabelChange, tool, onCloneNode, isDark } = useContext(EditorContext);
  const label  = data.label as string;
  const shape  = (data.shape as NodeShape) ?? 'rect';
  const styles = (data.styles ?? {}) as Record<string, string>;
  const isTarget = useIsConnectTarget(id);

  const [editing, setEditing] = useState(false);
  const [draft,   setDraft]   = useState('');
  const [hovered, setHovered] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const startEdit = useCallback(() => {
    if (tool !== 'select') return;
    setDraft(label.replace(/<br\s*\/?>/gi, '\\n'));
    setEditing(true);
  }, [label, tool]);

  const commit = useCallback(() => {
    setEditing(false);
    const next = draft.trim().replace(/\\n/g, '<br>');
    if (next && next !== label) onLabelChange(id, next);
  }, [draft, id, label, onLabelChange]);

  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);

  const hasStyle  = !!(styles.backgroundColor || styles.borderColor);
  const bg        = hasStyle && styles.backgroundColor ? styles.backgroundColor : isDark ? '#1f2937' : '#ffffff';
  const borderCol = hasStyle && styles.borderColor ? styles.borderColor : isDark ? '#4b5563' : '#d1d5db';
  const textColor = styles.color ?? (isDark ? '#f3f4f6' : '#111827');
  const dashed    = styles.borderStyle === 'dashed';

  const ringColor = isTarget ? '#22c55e'
    : selected ? '#6366f1'
    : hovered && tool === 'clone' ? '#f59e0b'
    : 'transparent';

  const poly = POLY[shape];
  const isCircle = shape === 'circle' || shape === 'doublecircle';
  const radius =
    shape === 'round' ? 16 :
    shape === 'stadium' ? 999 :
    isCircle ? '50%' :
    shape === 'cylinder' ? '50% / 12px' : 6;

  const boxStyle: React.CSSProperties = poly ? {
    background: 'transparent', border: 'none',
    padding: shape === 'diamond' ? '22px 30px' : '8px 26px',
    minHeight: shape === 'diamond' ? 64 : undefined,
  } : {
    backgroundColor: bg,
    border: `2px ${dashed ? 'dashed' : 'solid'} ${borderCol}`,
    borderRadius: radius,
    padding: isCircle ? 14 : shape === 'cylinder' ? '14px 12px 8px' : '6px 12px',
    boxShadow: [
      shape === 'subroutine' ? `inset 6px 0 0 -4px ${borderCol}, inset -6px 0 0 -4px ${borderCol}` : '',
      shape === 'doublecircle' ? `0 0 0 3px ${bg}, 0 0 0 5px ${borderCol}` : '',
      shape === 'cylinder' ? `inset 0 10px 0 -8px ${borderCol}` : '',
      isDark ? '0 2px 6px rgba(0,0,0,.4)' : '0 1px 4px rgba(0,0,0,.08)',
    ].filter(Boolean).join(', '),
    aspectRatio: isCircle ? '1 / 1' : undefined,
    display: isCircle ? 'flex' : undefined,
    alignItems: 'center', justifyContent: 'center',
  };

  return (
    <>
      <SideHandles nodeId={id} visible={hovered || !!selected} isDark={isDark} />
      <div
        onDoubleClick={startEdit}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={() => { if (tool === 'clone') onCloneNode(id); }}
        data-shape={shape}
        style={{
          ...boxStyle,
          color: textColor,
          minWidth: isCircle ? 80 : 110,
          maxWidth: 240,
          textAlign: 'center',
          fontSize: 12,
          lineHeight: 1.45,
          outline: `2px solid ${ringColor}`,
          outlineOffset: 3,
          userSelect: 'none',
          position: 'relative',
          transition: 'outline-color .1s',
        }}
      >
        {poly && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', zIndex: -1 }}>
            <polygon points={poly} fill={bg} stroke={borderCol} strokeWidth={2}
              vectorEffect="non-scaling-stroke" strokeDasharray={dashed ? '4 3' : undefined} />
          </svg>
        )}
        {tool === 'clone' && hovered && (
          <div style={{
            position: 'absolute', top: -9, right: -9, width: 18, height: 18, borderRadius: '50%',
            background: '#f59e0b', color: '#fff', fontSize: 14, fontWeight: 700, lineHeight: '18px',
            textAlign: 'center', pointerEvents: 'none', zIndex: 20,
          }}>+</div>
        )}
        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            title="Use \n for a line break"
            onChange={e => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={e => {
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') setEditing(false);
              e.stopPropagation();
            }}
            onClick={e => e.stopPropagation()}
            className="nodrag"
            style={{ border: 'none', outline: 'none', background: 'transparent', fontSize: 12, textAlign: 'center', width: '100%', color: 'inherit' }}
          />
        ) : (
          // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml -- label is passed through sanitizeLabel(), which escapes all markup except attribute-less br/b/i/u/small/code tags
          <div dangerouslySetInnerHTML={{ __html: sanitizeLabel(label) }} />
        )}
      </div>
    </>
  );
}

/** Allow only <br>, <b>, <i>, <u>, <small>, <code> in labels; escape everything else. */
export function sanitizeLabel(s: string): string {
  const esc = s.replace(/&(?![a-zA-Z]+;|#\d+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/&lt;(\/?)(br|b|i|u|small|code)\s*\/?&gt;/gi, '<$1$2>');
}

export default memo(ServiceNode);
