import { useCallback, useRef, useState, useMemo } from 'react';
import {
  ReactFlow, Background, Controls, MiniMap,
  useNodesState, useEdgesState,
  useReactFlow, ReactFlowProvider, Panel,
  type Edge, type Node,
  type NodeTypes, type EdgeTypes, ConnectionMode,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { GitBranch } from 'lucide-react';

import { EditorContext, type Tool } from './EditorContext';
import { ContextMenu } from './ContextMenu';
import ServiceNode from './nodes/ServiceNode';
import SubgraphNode from './nodes/SubgraphNode';
import { ROUTE_MODES, type RouteMode } from '../utils/routeEdge';
import { EditableEdge, RECONNECT_RADIUS } from './editor/EditableEdge';
import { MarkerDefs } from './editor/MarkerDefs';
import { EditorToolbar } from './editor/EditorToolbar';
import { RouteContext, ROUTE_KEY, loadRouteMode } from './editor/routing';
import type { Props, CMState } from './editor/types';
import { useEditorCursors } from './editor/useEditorCursors';
import { useDiagramSync } from './editor/useDiagramSync';
import { useNodeEditing } from './editor/useNodeEditing';
import { useEdgeActions } from './editor/useEdgeActions';
import { useNodeActions } from './editor/useNodeActions';
import { useArrangeActions } from './editor/useArrangeActions';
import { useKeyboardShortcuts } from './editor/useKeyboardShortcuts';
import { useContextMenuHandlers } from './editor/useContextMenuHandlers';
import { useContextMenuEntries } from './editor/useContextMenuEntries';
import { useChangeHandlers } from './editor/useChangeHandlers';
import { useEdgeRouting } from './editor/useEdgeRouting';
import { useExportApi } from './editor/useExportApi';

export { EDGE_KINDS } from './editor/edges';
export type { EditorApi } from './editor/types';

const NODE_TYPES: NodeTypes = { serviceNode: ServiceNode as never, subgraphNode: SubgraphNode as never };
const EDGE_TYPES: EdgeTypes = { editableEdge: EditableEdge as never };

// ─── Inner editor ────────────────────────────────────────────────────────────

function VisualEditorInner({ diagram, isDark, onChange, apiRef }: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [tool, setTool] = useState<Tool>('select');
  const [cm, setCm] = useState<CMState | null>(null);
  const [snap, setSnap] = useState(false);
  const [routeMode, setRouteMode] = useState<RouteMode>(loadRouteMode);
  const cycleRoute = useCallback(() => setRouteMode(m => {
    const next = ROUTE_MODES[(ROUTE_MODES.indexOf(m) + 1) % ROUTE_MODES.length];
    try { localStorage.setItem(ROUTE_KEY, next); } catch { /* private mode */ }
    return next;
  }), []);
  const [help, setHelp] = useState(false);
  const rf = useReactFlow();

  const diagramRef = useRef(diagram);
  diagramRef.current = diagram;
  const clipboard = useRef<{ nodes: Node[]; edges: Edge[] }>({ nodes: [], edges: [] });
  const lastKey = useRef('');

  const uid = useCallback((prefix = 'node') => {
    const used = new Set(rf.getNodes().map(n => n.id).concat(rf.getEdges().map(e => e.id)));
    let k = 1; while (used.has(`${prefix}${k}`)) k++;
    return `${prefix}${k}`;
  }, [rf]);

  useEditorCursors(tool);

  const { pushChange, commit, mapEdges } = useDiagramSync({ diagram, onChange, rf, setNodes, setEdges, diagramRef, lastKey });

  const { handleNodeDragStop, handleLabelChange, handleEdgeLabelChange, handleCloneNode } =
    useNodeEditing({ rf, uid, commit, mapEdges });

  const { handleConnect, handleReconnect, reverseEdges, setEdgeKind, setEdgeColor, autoRoute } =
    useEdgeActions({ rf, uid, commit, mapEdges, diagramRef });

  const { removeNodes, deleteSelected, disconnectNode, applyClass, applyShape, addNodeAt, addSubgraphAt } =
    useNodeActions({ rf, uid, commit, diagramRef });

  const selectedNodes = nodes.filter(n => n.selected);
  const { align, paste } = useArrangeActions({ rf, commit, clipboard });

  useKeyboardShortcuts({
    rf, clipboard, setNodes, setCm, setTool, setHelp, setSnap,
    deleteSelected, paste, reverseEdges, setEdgeKind, cycleRoute,
  });

  const { handlePaneClick, handleNodeCtx, handleEdgeCtx, handlePaneCtx } =
    useContextMenuHandlers({ rf, tool, setCm, addNodeAt });

  const cmEntries = useContextMenuEntries({
    cm, nodes, edges, diagram, rf, clipboard, setNodes, commit, handleCloneNode, applyClass, applyShape,
    disconnectNode, removeNodes, reverseEdges, setEdgeKind, setEdgeColor, autoRoute, addNodeAt, addSubgraphAt, paste,
  });

  const { wrappedNodesChange, wrappedEdgesChange } = useChangeHandlers({ rf, onNodesChange, onEdgesChange, pushChange });

  const { renderEdges, routeCtx } = useEdgeRouting(nodes, edges, routeMode);

  useExportApi({ apiRef, rf, isDark, nodes, edges });

  const ctx = useMemo(() => ({ tool, isDark, onLabelChange: handleLabelChange, onEdgeLabelChange: handleEdgeLabelChange, onCloneNode: handleCloneNode }),
    [tool, isDark, handleLabelChange, handleEdgeLabelChange, handleCloneNode]);

  const panelBg = isDark ? 'rgba(17,24,39,.95)' : '#fff';
  const panelBdr = isDark ? '#374151' : '#e5e7eb';
  const canvasBg = isDark ? '#0d1117' : '#f8fafc';
  const gridCol = isDark ? '#1a2233' : '#e2e5e9';

  return (
    <EditorContext.Provider value={ctx}>
     <RouteContext.Provider value={routeCtx}>
      <div className="rf-wrap" style={{ width: '100%', height: '100%' }}>
        <MarkerDefs />
        <ReactFlow
          nodes={nodes} edges={renderEdges}
          onNodesChange={wrappedNodesChange}
          onEdgesChange={wrappedEdgesChange}
          onConnect={handleConnect}
          onReconnect={handleReconnect}
          edgesReconnectable
          reconnectRadius={RECONNECT_RADIUS}
          connectionRadius={36}
          connectionMode={ConnectionMode.Loose}
          onNodeDragStop={handleNodeDragStop}
          onPaneClick={handlePaneClick}
          onNodeContextMenu={handleNodeCtx as never}
          onEdgeContextMenu={handleEdgeCtx as never}
          onPaneContextMenu={handlePaneCtx as never}
          nodeTypes={NODE_TYPES} edgeTypes={EDGE_TYPES}
          defaultEdgeOptions={{ type: 'editableEdge' }}
          fitView fitViewOptions={{ padding: 0.12 }}
          snapToGrid={snap} snapGrid={[16, 16]}
          nodesDraggable={tool === 'select'}
          nodesConnectable={tool === 'select'}
          elementsSelectable={tool === 'select'}
          panOnDrag={tool !== 'addNode'}
          selectionKeyCode="Shift"
          multiSelectionKeyCode={['Meta', 'Control']}
          deleteKeyCode={null}
          minZoom={0.1}
          style={{ background: canvasBg }}
          forceColorMode={isDark ? 'dark' : 'light'}
        >
          <Background color={gridCol} gap={snap ? 16 : 24} size={snap ? 1.5 : 1} />
          <Controls showInteractive={false} style={{ background: panelBg, border: `1px solid ${panelBdr}`, borderRadius: 8 }} />
          <MiniMap zoomable pannable nodeStrokeWidth={2} style={{ background: isDark ? '#1a2233' : '#f9fafb', border: `1px solid ${panelBdr}`, borderRadius: 8 }} />


          <Panel position="top-left">
            <EditorToolbar
              isDark={isDark} panelBg={panelBg} panelBdr={panelBdr} rf={rf}
              tool={tool} setTool={setTool} snap={snap} setSnap={setSnap}
              routeMode={routeMode} cycleRoute={cycleRoute} help={help} setHelp={setHelp}
              deleteSelected={deleteSelected} selectedNodes={selectedNodes} align={align}
            />
          </Panel>

          <Panel position="bottom-left">
            <div style={{ fontSize: 10, color: isDark ? '#6b7280' : '#9ca3af', display: 'flex', alignItems: 'center', gap: 5, padding: '3px 8px', background: isDark ? 'rgba(17,24,39,.7)' : 'rgba(255,255,255,.75)', border: `1px solid ${panelBdr}`, borderRadius: 6, marginLeft: 44 }}>
              <GitBranch size={10} />
              Drag node edges to connect · drag edge ends to reconnect · R reverse · T arrow type · ? help
            </div>
          </Panel>
        </ReactFlow>
      </div>

      {cm && <ContextMenu x={cm.x} y={cm.y} entries={cmEntries} onClose={() => setCm(null)} isDark={isDark} />}
     </RouteContext.Provider>
    </EditorContext.Provider>
  );
}

export type VisualEditorProps = Props;

export function VisualEditor(props: VisualEditorProps) {
  return (
    <ReactFlowProvider>
      <VisualEditorInner {...props} />
    </ReactFlowProvider>
  );
}
