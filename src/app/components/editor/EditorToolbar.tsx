import {
  MousePointer2, Plus, Copy, ZoomIn, ZoomOut, Maximize2, Trash2, Grid3x3,
  AlignStartVertical, AlignCenterVertical, AlignEndVertical,
  AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
  AlignHorizontalSpaceAround, AlignVerticalSpaceAround, HelpCircle, Route, Spline,
} from 'lucide-react';
import type { Node } from '@xyflow/react';

import type { Tool } from '../EditorContext';
import type { RouteMode } from '../../utils/routeEdge';
import { ROUTE_LABEL } from './routing';
import { ToolBtn, Sep } from './ToolBtn';
import { HelpPanel } from './HelpPanel';
import type { AlignMode } from './useArrangeActions';
import type { Flow } from './types';

interface ToolbarProps {
  isDark: boolean; panelBg: string; panelBdr: string; rf: Flow;
  tool: Tool; setTool: (t: Tool) => void;
  snap: boolean; setSnap: React.Dispatch<React.SetStateAction<boolean>>;
  routeMode: RouteMode; cycleRoute: () => void;
  help: boolean; setHelp: React.Dispatch<React.SetStateAction<boolean>>;
  deleteSelected: () => void; selectedNodes: Node[]; align: (mode: AlignMode) => void;
}

/** Tool, zoom and edit buttons, the align bar, tool hints and the help panel. */
export function EditorToolbar({
  isDark, panelBg, panelBdr, rf, tool, setTool, snap, setSnap, routeMode, cycleRoute,
  help, setHelp, deleteSelected, selectedNodes, align,
}: ToolbarProps) {
  const toolbarStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: 2, background: panelBg, border: `1px solid ${panelBdr}`,
    borderRadius: 8, padding: '4px 6px', boxShadow: isDark ? '0 4px 12px rgba(0,0,0,.5)' : '0 2px 8px rgba(0,0,0,.08)',
    backdropFilter: 'blur(8px)', userSelect: 'none', flexWrap: 'wrap',
  };

  return (
    <>
      <div style={toolbarStyle}>
        <ToolBtn isDark={isDark} active={tool === 'select'} onClick={() => setTool('select')} title="Select / Move"><MousePointer2 size={15} /></ToolBtn>
        <ToolBtn isDark={isDark} active={tool === 'addNode'} onClick={() => setTool('addNode')} title="Add node: click canvas to place"><Plus size={15} /></ToolBtn>
        <ToolBtn isDark={isDark} active={tool === 'clone'} onClick={() => setTool('clone')} title="Clone: click a node to copy"><Copy size={15} /></ToolBtn>
        {Sep(isDark)}
        <ToolBtn isDark={isDark} onClick={() => rf.zoomIn({ duration: 200 })} title="Zoom in"><ZoomIn size={15} /></ToolBtn>
        <ToolBtn isDark={isDark} onClick={() => rf.zoomOut({ duration: 200 })} title="Zoom out"><ZoomOut size={15} /></ToolBtn>
        <ToolBtn isDark={isDark} onClick={() => rf.fitView({ duration: 300, padding: 0.12 })} title="Fit view (F)"><Maximize2 size={15} /></ToolBtn>
        <ToolBtn isDark={isDark} active={snap} onClick={() => setSnap(s => !s)} title="Snap to grid (G)" testId="snap-toggle"><Grid3x3 size={15} /></ToolBtn>
        <ToolBtn isDark={isDark} active={routeMode !== 'curved'} onClick={cycleRoute} title={`${ROUTE_LABEL[routeMode]} (E cycles)`} testId="route-mode">
          {routeMode === 'orthogonal' ? <Route size={15} /> : <Spline size={15} />}
        </ToolBtn>
        {Sep(isDark)}
        <ToolBtn isDark={isDark} onClick={deleteSelected} title="Delete selected (Del)"><Trash2 size={15} /></ToolBtn>
        <ToolBtn isDark={isDark} active={help} onClick={() => setHelp(h => !h)} title="Keyboard shortcuts (?)" testId="help-toggle"><HelpCircle size={15} /></ToolBtn>
      </div>
      {selectedNodes.length >= 2 && (
        <div style={{ ...toolbarStyle, marginTop: 6 }} data-testid="align-bar">
          <ToolBtn isDark={isDark} onClick={() => align('left')} title="Align left"><AlignStartVertical size={15} /></ToolBtn>
          <ToolBtn isDark={isDark} onClick={() => align('hcenter')} title="Align centers horizontally"><AlignCenterVertical size={15} /></ToolBtn>
          <ToolBtn isDark={isDark} onClick={() => align('right')} title="Align right"><AlignEndVertical size={15} /></ToolBtn>
          {Sep(isDark)}
          <ToolBtn isDark={isDark} onClick={() => align('top')} title="Align top"><AlignStartHorizontal size={15} /></ToolBtn>
          <ToolBtn isDark={isDark} onClick={() => align('vcenter')} title="Align middles vertically"><AlignCenterHorizontal size={15} /></ToolBtn>
          <ToolBtn isDark={isDark} onClick={() => align('bottom')} title="Align bottom"><AlignEndHorizontal size={15} /></ToolBtn>
          {selectedNodes.length >= 3 && <>
            {Sep(isDark)}
            <ToolBtn isDark={isDark} onClick={() => align('hdist')} title="Distribute horizontally"><AlignHorizontalSpaceAround size={15} /></ToolBtn>
            <ToolBtn isDark={isDark} onClick={() => align('vdist')} title="Distribute vertically"><AlignVerticalSpaceAround size={15} /></ToolBtn>
          </>}
        </div>
      )}
      {tool === 'addNode' && (
        <div style={{ marginTop: 8, padding: '5px 10px', background: '#6366f1', color: '#fff', borderRadius: 6, fontSize: 11, fontWeight: 500 }}>
          Click canvas to place · Esc to exit
        </div>
      )}
      {tool === 'clone' && (
        <div style={{ marginTop: 8, padding: '5px 10px', background: '#d97706', color: '#fff', borderRadius: 6, fontSize: 11, fontWeight: 500 }}>
          Click any node to clone it (no connections)
        </div>
      )}
      {help && <HelpPanel isDark={isDark} toolbarStyle={toolbarStyle} />}
    </>
  );
}
