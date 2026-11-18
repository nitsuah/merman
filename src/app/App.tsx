import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { Moon, Sun, Download, Image as ImageIcon, Undo2, Redo2, AlertTriangle, Code2, FileImage } from 'lucide-react';
import { parseMermaid, parseClassDefStyles, type ParsedDiagram } from './utils/parseMermaid';
import { serializeMermaid } from './utils/serializeMermaid';
import { VisualEditor, type EditorApi } from './components/VisualEditor';
import { retargetLayout } from './utils/retargetLayout';

declare global {
  interface Window {
    /** Headless hooks used by scripts/render.mjs */
    merman?: { ready: () => boolean; exportSvg: (o?: { isDark?: boolean }) => string; exportPng: (scale?: number, o?: { isDark?: boolean }) => Promise<string>; source: () => string; unknown: () => { line: number; text: string }[] };
  }
}

const STORE_KEY = 'merman-source';
const loadSaved = (): string | null => { try { return localStorage.getItem(STORE_KEY); } catch { return null; } };

/** `#mmd=<base64url utf-8>` lets a link (or a headless browser) open a specific diagram. */
function loadFromHash(): string | null {
  try {
    const m = /[#&]mmd=([^&]+)/.exec(location.hash);
    if (!m) return null;
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  } catch { return null; }
}
export function encodeHash(src: string): string {
  const bytes = new TextEncoder().encode(src);
  let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const DEFAULT_SOURCE = `---
title: Infrastructure Overview
---
flowchart LR
    %% legend: have=Running, core=Core, sibling=Sibling, broken=Broken, missing=Missing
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

const DIRECTIONS = ['LR', 'TB', 'RL', 'BT'] as const;
const HISTORY_MAX = 200;

export default function App() {
  const [isDark, setIsDark] = useState(() => {
    try { return localStorage.getItem('infra-theme') === 'dark'; } catch { return false; }
  });
  const [fromHash] = useState(() => loadFromHash());
  const [initial] = useState(() => fromHash ?? loadSaved() ?? DEFAULT_SOURCE);
  const apiRef = useRef<EditorApi | null>(null);
  const [source, setSource] = useState(initial);
  const [diagram, setDiagram] = useState<ParsedDiagram>(() => parseMermaid(initial));
  const [editorOpen, setEditorOpen] = useState(false);
  const [textDraft, setTextDraft] = useState(initial);
  const [showUnknown, setShowUnknown] = useState(false);
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const [, bump] = useState(0);
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const diagramRef = useRef(diagram);
  diagramRef.current = diagram;

  // ── History-aware source commit ──────────────────────────────────────────
  const lastCommit = useRef<{ origin: string; at: number }>({ origin: '', at: 0 });
  const commitSource = useCallback((next: string, parsed?: ParsedDiagram, origin: 'visual' | 'text' | 'command' = 'visual') => {
    const prev = sourceRef.current;
    if (next === prev) return;
    // Collapse a typing session in the code panel into one undo step
    const now = Date.now();
    const coalesce = origin === 'text' && lastCommit.current.origin === 'text' && now - lastCommit.current.at < 4000;
    lastCommit.current = { origin, at: now };
    if (!coalesce) {
      past.current.push(prev);
      if (past.current.length > HISTORY_MAX) past.current.shift();
    }
    future.current = [];
    sourceRef.current = next;
    setSource(next);
    setTextDraft(next);
    setDiagram(parsed ?? parseMermaid(next));
    bump(x => x + 1);
  }, []);

  const undo = useCallback(() => {
    lastCommit.current = { origin: '', at: 0 };
    const prev = past.current.pop();
    if (prev === undefined) return;
    future.current.push(sourceRef.current);
    sourceRef.current = prev;
    setSource(prev); setTextDraft(prev); setDiagram(parseMermaid(prev));
    bump(x => x + 1);
  }, []);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (next === undefined) return;
    past.current.push(sourceRef.current);
    sourceRef.current = next;
    setSource(next); setTextDraft(next); setDiagram(parseMermaid(next));
    bump(x => x + 1);
  }, []);

  useEffect(() => {
    const h = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
      if (!(ev.metaKey || ev.ctrlKey)) return;
      const k = ev.key.toLowerCase();
      if (k === 'z' && !ev.shiftKey) { ev.preventDefault(); undo(); }
      else if ((k === 'z' && ev.shiftKey) || k === 'y') { ev.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [undo, redo]);

  // ── Autosave (debounced) ─────────────────────────────────────────────────
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (fromHash !== null && source === fromHash) return; // just viewing a shared link
        if (source === DEFAULT_SOURCE) localStorage.removeItem(STORE_KEY);
        else localStorage.setItem(STORE_KEY, source);
      } catch { /* storage unavailable (sandboxed iframe etc.) */ }
    }, 400);
    return () => clearTimeout(t);
  }, [source, fromHash]);

  const toggleTheme = () => setIsDark(d => {
    try { localStorage.setItem('infra-theme', !d ? 'dark' : 'light'); } catch { /* */ }
    return !d;
  });

  const slug = (diagram.title ?? 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'diagram';

  const download = (href: string, name: string) => {
    const a = document.createElement('a');
    a.href = href; a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  };
  const handleDownload = () => {
    const url = URL.createObjectURL(new Blob([source], { type: 'text/plain' }));
    download(url, `${slug}.mmd`);
    URL.revokeObjectURL(url);
  };
  const handleExportSvg = () => {
    const svg = apiRef.current?.exportSvg();
    if (!svg) return;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    download(url, `${slug}.svg`);
    URL.revokeObjectURL(url);
  };
  const handleExportPng = async () => {
    try {
      const png = await apiRef.current?.exportPng(2);
      if (png) download(png, `${slug}.png`);
    } catch (err) {
      alert('PNG export failed: ' + (err as Error).message);
    }
  };

  // Headless hooks (render CLI, automation)
  useEffect(() => {
    window.merman = {
      ready: () => !!apiRef.current?.isReady(),
      exportSvg: (o) => apiRef.current?.exportSvg(o) ?? '',
      exportPng: (scale, o) => apiRef.current?.exportPng(scale, o) ?? Promise.resolve(''),
      source: () => sourceRef.current,
      unknown: () => diagramRef.current.unknown ?? [],
    };
  }, []);

  // ── Visual editor → text ─────────────────────────────────────────────────
  const handleDiagramChange = useCallback((d: ParsedDiagram) => {
    commitSource(serializeMermaid(d), d);
  }, [commitSource]);

  // ── Text → visual (Apply button, or live after a pause) ──────────────────
  const handleApplyText = useCallback(() => commitSource(textDraft, undefined, 'text'), [textDraft, commitSource]);
  useEffect(() => {
    if (textDraft === source) return;
    const t = setTimeout(() => commitSource(textDraft, undefined, 'text'), 700);
    return () => clearTimeout(t);
  }, [textDraft, source, commitSource]);

  const handleResetText = useCallback(() => commitSource(DEFAULT_SOURCE, undefined, 'command'), [commitSource]);

  // ── Direction toggle: rotate manual positions (or auto layout if none) ────
  const setDirection = useCallback((dir: string) => {
    const d = { ...diagram, direction: dir, layout: retargetLayout(diagram, dir) };
    commitSource(serializeMermaid(d), d, 'command');
  }, [diagram, commitSource]);
  const relayout = useCallback(() => {
    const d = { ...diagram, layout: undefined };
    commitSource(serializeMermaid(d), d, 'command');
  }, [diagram, commitSource]);

  // ── Legend from classDefs (labels from `%% legend:` when present) ────────
  const legend = useMemo(() => {
    const defs = diagram.legend
      ? diagram.classDefs.filter(c => diagram.legend![c.name])
      : diagram.classDefs;
    return defs.map(c => {
      const css = parseClassDefStyles(c.rawStyles);
      return { key: c.name, label: diagram.legend?.[c.name] ?? c.name, border: css.borderColor ?? '#9ca3af', bg: css.backgroundColor ?? 'transparent', dashed: css.borderStyle === 'dashed' };
    });
  }, [diagram.classDefs, diagram.legend]);

  const unknown = diagram.unknown ?? [];
  const isDirty = textDraft !== source;
  const dirNorm = diagram.direction === 'TD' ? 'TB' : diagram.direction;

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

  const iconBtn = (onClick: () => void, title: string, children: React.ReactNode, opts: { highlight?: boolean; disabled?: boolean; testId?: string } = {}) => (
    <button
      onClick={onClick} title={title} aria-label={title} disabled={opts.disabled} data-testid={opts.testId}
      style={{
        display: 'flex', alignItems: 'center', gap: 5, padding: '4px 10px', fontSize: 12, borderRadius: 6,
        border: `1px solid ${opts.highlight ? '#6366f1' : btnBdr}`,
        background: opts.highlight ? '#6366f1' : btnBg, color: opts.highlight ? '#fff' : btnTxt,
        cursor: opts.disabled ? 'not-allowed' : 'pointer', opacity: opts.disabled ? 0.4 : 1,
        transition: 'all .12s', whiteSpace: 'nowrap',
      }}
    >{children}</button>
  );

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: isDark ? '#0d1117' : '#f8fafc', fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' }}>
      <header style={{
        background: hdrBg, borderBottom: `1px solid ${hdrBdr}`, padding: '6px 14px',
        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flexShrink: 0,
        boxShadow: isDark ? '0 1px 0 rgba(255,255,255,.04)' : '0 1px 3px rgba(0,0,0,.06)', position: 'relative', zIndex: 20,
      }}>
        <span data-testid="title" style={{ fontSize: 14, fontWeight: 700, color: hdrText, whiteSpace: 'nowrap', flexShrink: 0 }}>
          {diagram.title ?? 'Untitled diagram'}
        </span>

        <div data-testid="legend" style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, flexWrap: 'wrap' }}>
          {legend.map(({ key, border, bg, dashed, label }) => (
            <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <div style={{ width: 13, height: 13, borderRadius: 3, border: `2px ${dashed ? 'dashed' : 'solid'} ${border}`, backgroundColor: bg, flexShrink: 0 }} />
              <span style={{ fontSize: 11, color: subText }}>{label}</span>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
          {unknown.length > 0 && (
            <div style={{ position: 'relative' }}>
              <button data-testid="unknown-badge" onClick={() => setShowUnknown(s => !s)}
                title="Lines merman kept as-is but could not draw"
                style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '4px 10px', fontSize: 12, borderRadius: 6, border: '1px solid #f59e0b', background: isDark ? '#3b2a06' : '#fffbeb', color: isDark ? '#fcd34d' : '#92400e', cursor: 'pointer' }}>
                <AlertTriangle size={13} /> {unknown.length} line{unknown.length === 1 ? '' : 's'} not understood
              </button>
              {showUnknown && (
                <div style={{ position: 'absolute', right: 0, top: '110%', zIndex: 50, width: 360, maxHeight: 280, overflow: 'auto', background: panelBg, border: `1px solid ${panelBdr}`, borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.18)', padding: 10, fontSize: 11, color: btnTxt }}>
                  <div style={{ marginBottom: 6, color: subText }}>Kept verbatim in the source; not shown on the canvas:</div>
                  {unknown.map((u, i) => (
                    <div key={i} style={{ fontFamily: 'monospace', padding: '2px 0', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                      <span style={{ color: subText }}>L{u.line}:</span> {u.text}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <div data-testid="direction" style={{ display: 'flex', border: `1px solid ${btnBdr}`, borderRadius: 6, overflow: 'hidden' }} title="Diagram direction (re-lays out)">
            {DIRECTIONS.map(d => (
              <button key={d} data-testid={`dir-${d}`} onClick={() => setDirection(d)}
                style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, border: 'none', cursor: 'pointer', background: dirNorm === d ? '#6366f1' : btnBg, color: dirNorm === d ? '#fff' : btnTxt }}>
                {d}
              </button>
            ))}
          </div>
          {iconBtn(relayout, 'Re-run auto layout (discard manual positions)', 'Auto layout')}
          {iconBtn(undo, 'Undo (Ctrl/⌘+Z)', <Undo2 size={13} />, { disabled: !past.current.length, testId: 'undo' })}
          {iconBtn(redo, 'Redo (Ctrl/⌘+Shift+Z)', <Redo2 size={13} />, { disabled: !future.current.length, testId: 'redo' })}
          {iconBtn(handleDownload, 'Download Mermaid source (.mmd)', <><Download size={13} /> .mmd</>)}
          {iconBtn(handleExportSvg, 'Export the whole diagram as SVG', <><ImageIcon size={13} /> SVG</>, { testId: 'export-svg' })}
          {iconBtn(handleExportPng, 'Export the whole diagram as PNG (2x)', <><FileImage size={13} /> PNG</>, { testId: 'export-png' })}
          {iconBtn(() => setEditorOpen(o => !o), editorOpen ? 'Hide source editor' : 'Edit source', <><Code2 size={13} /> {editorOpen ? 'Hide Source' : 'Edit Source'}</>, { highlight: editorOpen, testId: 'toggle-source' })}
          <button onClick={toggleTheme} title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 30, height: 30, borderRadius: 6, border: `1px solid ${btnBdr}`, background: btnBg, color: btnTxt, cursor: 'pointer' }}>
            {isDark ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </header>

      <main style={{ flex: 1, overflow: 'hidden', display: 'flex', minHeight: 0 }}>
        {editorOpen && (
          <div style={{ width: 380, flexShrink: 0, borderRight: `1px solid ${panelBdr}`, background: panelBg, display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '6px 10px', borderBottom: `1px solid ${panelBdr}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: subText, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Mermaid Source</span>
              <span style={{ fontSize: 10, color: isDirty ? '#f59e0b' : subText, fontWeight: 600 }}>{isDirty ? 'Applying…' : 'In sync'}</span>
            </div>
            <textarea
              data-testid="source"
              value={textDraft}
              onChange={e => setTextDraft(e.target.value)}
              spellCheck={false}
              style={{ flex: 1, resize: 'none', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 11, color: editorTx, background: editorBg, padding: 10, lineHeight: 1.6, border: 'none', outline: 'none', whiteSpace: 'pre', overflow: 'auto' }}
            />
            <div style={{ padding: '6px 10px', borderTop: `1px solid ${panelBdr}`, display: 'flex', gap: 6 }}>
              <button data-testid="apply" onClick={handleApplyText} disabled={!isDirty}
                style={{ padding: '4px 12px', fontSize: 11, borderRadius: 5, background: '#1e293b', color: '#fff', border: 'none', cursor: isDirty ? 'pointer' : 'not-allowed', opacity: isDirty ? 1 : 0.4 }}>
                Apply now
              </button>
              <button onClick={handleResetText}
                style={{ padding: '4px 10px', fontSize: 11, borderRadius: 5, background: 'transparent', color: btnTxt, border: `1px solid ${btnBdr}`, cursor: 'pointer' }}>
                Reset to default
              </button>
              <span style={{ marginLeft: 'auto', fontSize: 10, color: subText, alignSelf: 'center' }}>auto-applies after a pause</span>
            </div>
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <VisualEditor diagram={diagram} isDark={isDark} onChange={handleDiagramChange} apiRef={apiRef} />
        </div>
      </main>
    </div>
  );
}
