// ─── Keyboard shortcut help ──────────────────────────────────────────────────

const SHORTCUTS: [string, string][] = [
  ['Drag from a node edge', 'Connect (snaps to nearest handle)'],
  ['Drag an edge end', 'Reconnect to another node/handle'],
  ['Double-click node / edge label', 'Edit label (\\n = line break)'],
  ['R', 'Reverse selected edge(s)'],
  ['T', 'Cycle arrow type on selected edge(s)'],
  ['Del / Backspace', 'Delete selection'],
  ['Shift + drag', 'Box-select'],
  ['Ctrl/⌘ + click', 'Add to selection'],
  ['Ctrl/⌘ + A', 'Select all'],
  ['Ctrl/⌘ + C / V', 'Copy / paste'],
  ['Ctrl/⌘ + Z', 'Undo'],
  ['Ctrl/⌘ + Shift + Z / Ctrl + Y', 'Redo'],
  ['G', 'Toggle snap to grid'],
  ['E', 'Cycle edge routing: smart → orthogonal → curved'],
  ['F', 'Fit view'],
  ['?', 'Toggle this help'],
  ['Right-click', 'Context menu (shapes, styles, arrow types)'],
];

export function HelpPanel({ isDark, toolbarStyle }: { isDark: boolean; toolbarStyle: React.CSSProperties }) {
  return (
    <div data-testid="help-panel" style={{ ...toolbarStyle, marginTop: 6, display: 'block', padding: '8px 12px', maxWidth: 380, fontSize: 11, color: isDark ? '#d1d5db' : '#374151' }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Shortcuts</div>
      <table style={{ borderCollapse: 'collapse' }}><tbody>
        {SHORTCUTS.map(([k, v]) => (
          <tr key={k}>
            <td style={{ padding: '2px 10px 2px 0', whiteSpace: 'nowrap' }}><code style={{ background: isDark ? '#1f2937' : '#f3f4f6', borderRadius: 4, padding: '1px 5px' }}>{k}</code></td>
            <td style={{ padding: '2px 0' }}>{v}</td>
          </tr>
        ))}
      </tbody></table>
    </div>
  );
}
