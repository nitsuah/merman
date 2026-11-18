import { Handle, Position, useConnection } from '@xyflow/react';

/** Four connection handles (ids t/r/b/l). Loose connection mode lets any connect to any. */
export function SideHandles({ nodeId, visible, isDark }: { nodeId: string; visible: boolean; isDark: boolean }) {
  const connection = useConnection();
  const connecting = connection.inProgress;
  const isTarget = connecting && connection.toNode?.id === nodeId;
  const show = visible || connecting;
  const base: React.CSSProperties = {
    width: 10, height: 10,
    background: isDark ? '#818cf8' : '#6366f1',
    border: `2px solid ${isDark ? '#111827' : '#fff'}`,
    borderRadius: '50%',
    opacity: show ? (isTarget || visible ? 1 : 0.55) : 0,
    transition: 'opacity .12s, transform .12s, background .12s',
    zIndex: 10,
  };
  const sides: [string, Position, React.CSSProperties][] = [
    ['t', Position.Top, { top: -5 }],
    ['r', Position.Right, { right: -5 }],
    ['b', Position.Bottom, { bottom: -5 }],
    ['l', Position.Left, { left: -5 }],
  ];
  return (
    <>
      {sides.map(([id, p, s]) => (
        <Handle key={id} id={id} type="source" position={p} style={{ ...base, ...s }} />
      ))}
    </>
  );
}

export function useIsConnectTarget(nodeId: string) {
  const c = useConnection();
  return c.inProgress && c.toNode?.id === nodeId && c.fromNode?.id !== nodeId;
}
