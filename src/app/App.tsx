import { useState, useCallback, useRef } from 'react';
import { Moon, Sun, Download } from 'lucide-react';
import { parseMermaid, type ParsedDiagram } from './utils/parseMermaid';
import { serializeMermaid } from './utils/serializeMermaid';
import { VisualEditor } from './components/VisualEditor';

const DEFAULT_SOURCE = `flowchart LR
    subgraph LOCAL["LOCAL"]
        direction TB
        stash["stash<br>(prompt repo)"]
        obsidian["obsidian +<br>nexus/smartlinks"]
        Odysseus["Odysseus"]
        ninerouter["9router"]
        vhs["vhs<br>(llava, img sight)"]
        Docker["Docker Hub<br>(AI cli + local models)"]
        motor["motor-pool"]
    end
    subgraph FRONTIER["FRONTIER"]
        direction TB
        claude["Claude Code<br>(oauth) $20/mon"]
        copilot["Copilot<br>(oauth) $10/mon"]
        gemini["Gemini<br>(chat + cli) < $5/mon"]
        free["Free Models:<br>OpenRouter, OpenCode,<br>Nvidia NIM, Ollama Cloud,<br>Groq, Kiro + more"]
    end
    subgraph CLOUD_INFRA["CLOUD INFRA"]
        direction TB
    end
    Overseer["Overseer"]
    Github["Github"]
    Netlify["Netlify<br>$9/mon"]
    Neon["Neon (db)<br>< $5/mon"]

    obsidian --> stash
    claude --> obsidian
    Odysseus --> ninerouter
    Odysseus --> vhs
    vhs --> motor
    ninerouter --> copilot
    Overseer --> Github
    Netlify --> Neon
    Docker --> Neon

     Odysseus:::core
     stash:::have
     obsidian:::have
     ninerouter:::have
     vhs:::have
     Docker:::have
     motor:::have
     claude:::sibling
     copilot:::sibling
     gemini:::sibling
     free:::sibling
     Overseer:::have
     Github:::sibling
     Netlify:::missing
     Neon:::missing
     LOCAL:::groupbox
     FRONTIER:::groupbox
     CLOUD_INFRA:::groupbox
    classDef have fill:#f0fdf4,stroke:#16a34a,stroke-width:2px,color:#000000
    classDef core fill:#f5f3ff,stroke:#a78bfa,stroke-width:2px,color:#000000
    classDef sibling fill:#e0f2fe,stroke:#0284c7,stroke-width:2px,color:#000000
    classDef broken fill:#fef2f2,stroke:#dc2626,stroke-width:2px,color:#000000
    classDef missing fill:#fef2f2,stroke:#dc2626,stroke-width:2px,stroke-dasharray: 3 3,color:#000000
    classDef groupbox fill:transparent,stroke:#9ca3af,stroke-width:1px,color:#000000`;

const LEGEND = [
  { border: '#16a34a', bg: '#f0fdf4', dashed: false, label: 'Running' },
  { border: '#a78bfa', bg: '#f5f3ff', dashed: false, label: 'Core' },
  { border: '#0284c7', bg: '#e0f2fe', dashed: false, label: 'Sibling' },
  { border: '#dc2626', bg: '#fef2f2', dashed: false, label: 'Broken' },
  { border: '#dc2626', bg: '#fef2f2', dashed: true,  label: 'Missing' },
];

export default function App() {
  const [isDark, setIsDark] = useState(() =>
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('infra-theme') === 'dark'
      : false
  );
  const [source, setSource] = useState(DEFAULT_SOURCE);
  const [diagram, setDiagram] = useState<ParsedDiagram>(() => parseMermaid(DEFAULT_SOURCE));
  const [editorOpen, setEditorOpen] = useState(false);
  const [textDraft, setTextDraft] = useState(DEFAULT_SOURCE);
  const skipNextParse = useRef(false);

  const toggleTheme = () => {
    setIsDark(d => {
      const next = !d;
      try { localStorage.setItem('infra-theme', next ? 'dark' : 'light'); } catch { /* */ }
      return next;
    });
  };

  const handleDownload = () => {
    const blob = new Blob([source], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'infrastructure.mmd';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Visual editor pushed a change → serialize to text
  const handleDiagramChange = useCallback((newDiagram: ParsedDiagram) => {
    const serialized = serializeMermaid(newDiagram);
    skipNextParse.current = true;
    setDiagram(newDiagram);
    setSource(serialized);
    setTextDraft(serialized);
  }, []);

  // Text editor apply
  const handleApplyText = useCallback(() => {
    const parsed = parseMermaid(textDraft);
    setDiagram(parsed);
    setSource(textDraft);
  }, [textDraft]);

  const handleResetText = useCallback(() => {
    setTextDraft(DEFAULT_SOURCE);
    setSource(DEFAULT_SOURCE);
    setDiagram(parseMermaid(DEFAULT_SOURCE));
  }, []);

  const isDirty = textDraft !== source;

  // Theme colours for non-canvas UI
  const hdrBg    = isDark ? '#111827' : '#fff';
  const hdrBdr   = isDark ? '#1f2937' : '#e5e7eb';
  const hdrText  = isDark ? '#f3f4f6' : '#111827';
  const subText  = isDark ? '#9ca3af' : '#6b7280';
  const btnBg    = isDark ? '#1f2937' : '#fff';
  const btnBdr   = isDark ? '#374151' : '#d1d5db';
  const btnTxt   = isDark ? '#d1d5db' : '#374151';
  const panelBg  = isDark ? '#111827' : '#fff';
  const panelBdr = isDark ? '#1f2937' : '#e5e7eb';
  const editorBg = isDark ? '#0d1117' : '#f8fafc';
  const editorTx = isDark ? '#a5f3fc' : '#1e293b';

  const iconBtn = (onClick: () => void, title: string, children: React.ReactNode, highlight?: boolean) => (
    <button
      onClick={onClick}
      title={title}
      style={{
        display: 'flex', alignItems: 'center', gap: 5,
        padding: '4px 10px', fontSize: 12, borderRadius: 6,
        border: `1px solid ${highlight ? '#6366f1' : btnBdr}`,
        background: highlight ? '#6366f1' : btnBg,
        color: highlight ? '#fff' : btnTxt,
        cursor: 'pointer', transition: 'all .12s', whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  );

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: isDark ? '#0d1117' : '#f8fafc' }}>
      {/* ── Header ── */}
      <header style={{
        background: hdrBg,
        borderBottom: `1px solid ${hdrBdr}`,
        padding: '6px 14px',
        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        flexShrink: 0,
        boxShadow: isDark ? '0 1px 0 rgba(255,255,255,.04)' : '0 1px 3px rgba(0,0,0,.06)',
      }}>
        {/* Title */}
        <span style={{ fontSize: 14, fontWeight: 700, color: hdrText, whiteSpace: 'nowrap', flexShrink: 0 }}>
          Infrastructure Overview
        </span>

        {/* Legend — inline */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, flexWrap: 'wrap' }}>
          {LEGEND.map(({ border, bg, dashed, label }) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <div style={{
                width: 13, height: 13, borderRadius: 3,
                border: `2px ${dashed ? 'dashed' : 'solid'} ${border}`,
                backgroundColor: bg, flexShrink: 0,
              }} />
              <span style={{ fontSize: 11, color: subText }}>{label}</span>
            </div>
          ))}
        </div>

        {/* Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {iconBtn(handleDownload, 'Download Mermaid source (.mmd)',
            <><Download size={13} /> Download</>
          )}
          {iconBtn(
            () => setEditorOpen(o => !o),
            editorOpen ? 'Hide source editor' : 'Edit source',
            editorOpen ? 'Hide Source' : 'Edit Source',
            editorOpen,
          )}
          <button
            onClick={toggleTheme}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: 30, height: 30, borderRadius: 6,
              border: `1px solid ${btnBdr}`,
              background: btnBg, color: btnTxt,
              cursor: 'pointer', transition: 'all .12s',
            }}
          >
            {isDark ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </header>

      {/* ── Body ── */}
      <main style={{ flex: 1, overflow: 'hidden', display: 'flex', minHeight: 0 }}>
        {/* Text editor panel */}
        {editorOpen && (
          <div style={{
            width: 360, flexShrink: 0,
            borderRight: `1px solid ${panelBdr}`,
            background: panelBg,
            display: 'flex', flexDirection: 'column',
          }}>
            <div style={{
              padding: '6px 10px',
              borderBottom: `1px solid ${panelBdr}`,
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: subText, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Mermaid Source
              </span>
              {isDirty && (
                <span style={{ fontSize: 10, color: '#f59e0b', fontWeight: 600 }}>Unsaved</span>
              )}
            </div>
            <textarea
              value={textDraft}
              onChange={e => setTextDraft(e.target.value)}
              spellCheck={false}
              style={{
                flex: 1, resize: 'none',
                fontFamily: 'monospace', fontSize: 11,
                color: editorTx, background: editorBg,
                padding: 10, lineHeight: 1.6,
                border: 'none', outline: 'none',
              }}
            />
            <div style={{
              padding: '6px 10px',
              borderTop: `1px solid ${panelBdr}`,
              display: 'flex', gap: 6,
            }}>
              <button
                onClick={handleApplyText}
                disabled={!isDirty}
                style={{
                  padding: '4px 12px', fontSize: 11, borderRadius: 5,
                  background: '#1e293b', color: '#fff', border: 'none',
                  cursor: isDirty ? 'pointer' : 'not-allowed', opacity: isDirty ? 1 : 0.4,
                }}
              >
                Apply
              </button>
              <button
                onClick={handleResetText}
                style={{
                  padding: '4px 10px', fontSize: 11, borderRadius: 5,
                  background: 'transparent', color: btnTxt,
                  border: `1px solid ${btnBdr}`, cursor: 'pointer',
                }}
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {/* Visual editor */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <VisualEditor diagram={diagram} isDark={isDark} onChange={handleDiagramChange} />
        </div>
      </main>
    </div>
  );
}
