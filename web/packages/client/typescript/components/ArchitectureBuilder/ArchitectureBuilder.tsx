import * as React from 'react';
import { ComponentProps } from '@inductiveautomation/perspective-client';
import { observer } from 'mobx-react';
// @ts-ignore
import ReactFlow, { ReactFlowProvider, Background, Controls, ConnectionMode, useReactFlow, getRectOfNodes, getTransformForBounds, ControlButton } from 'reactflow';
import 'reactflow/dist/style.css';
import { toPng } from 'html-to-image';
import { Sidebar, PaletteItem } from './Sidebar';
import { ArchitectureNode } from './ArchitectureNode';
import { ViewParentContext } from './NodeView';
import { ContainerNode } from './ContainerNode';
import { NoteLabelNode } from './NoteLabelNode';
import { edgeTypes } from './CustomEdge';
import { mapIgnitionToReactFlowEdges } from './EdgeUtils';
import { useArchitectureFlowHandlers } from './useArchitectureFlowHandlers';
import { useCanvasHistory } from './useCanvasHistory';
import { ComponentErrorBoundary } from '../common/ComponentErrorBoundary';
import { TEXT_NODE_PALETTE_IDS } from './constants';
import { ContextMenuState, QuickAddState } from './types';
import { QuickAddMenu } from './QuickAddMenu';
import { StyleEditorModal } from './StyleEditorModal';
import { EdgeLabelDialog } from './EdgeLabelDialog';
import { ContextMenu } from './ContextMenu';
import { useLongPress } from './useLongPress';
import { CanvasSearch } from './CanvasSearch';

// ─── Node types registration ──────────────────────────────────────────────────

const nodeTypes = { architecture: ArchitectureNode, container: ContainerNode, Note: NoteLabelNode, Label: NoteLabelNode };

// ─── Selection sync (must live inside ReactFlowProvider) ──────────────────────
// Surgically flips `selected` on only the nodes whose selection changed,
// avoiding a full flowNodes reconstruction for every click.

interface ArchitectureFlowInnerProps { selectedNodeIds: string[]; }

const ArchitectureFlowInner: React.FC<ArchitectureFlowInnerProps> = ({ selectedNodeIds }) => {
    const { setNodes } = useReactFlow();
    const prevSelectedRef = React.useRef<Set<string>>(new Set());

    React.useEffect(() => {
        const prev = prevSelectedRef.current;
        const next = new Set(selectedNodeIds);
        prevSelectedRef.current = next;
        if (prev.size === next.size && selectedNodeIds.every(id => prev.has(id))) return;

        setNodes(nds => nds.map(n => {
            const shouldBeSelected = next.has(n.id);
            const wasSelected = prev.has(n.id);
            if (shouldBeSelected === wasSelected) return n;
            return { ...n, selected: shouldBeSelected };
        }));
    }, [selectedNodeIds, setNodes]);

    return null;
};

const EMPTY_HANDLE_SET = new Set<string>();

// ─── Utility functions (used only by ArchitectureBuilder) ─────────────────────

const extractDeep = (obj: any): any => {
    if (obj === null || obj === undefined) return undefined;
    if (typeof obj !== 'object') return obj;
    if (Array.isArray(obj) || typeof obj.map === 'function') return obj.map((item: any) => extractDeep(item));
    const plain: any = {};
    for (const key in obj) plain[key] = extractDeep(obj[key]);
    return plain;
};

const mapIgnitionToReactFlowNodes = (
    ignitionNodes: any,
    paletteMap: Map<string, any>,
    handleGearClick: (id: string) => void,
    handleResizeEnd: (id: string, x: number, y: number, w: number, h: number) => void,
    handleTextChange: (id: string, text: string) => void,
    globalHideHandles: boolean,
    globalHandleCount: number,
    highlightedHandlesMap: Record<string, Set<string>>,
    isEditable: boolean,
    handleActionIconClick: (id: string, iconName: string) => void,
    labelFontSizes: { component: string, container: string }
) => {
    if (!ignitionNodes) return [];
    return Object.entries(ignitionNodes)
        .filter(([id, nodeData]: any) => nodeData !== null && nodeData !== undefined)
        .map(([id, nodeData]: any) => {
            const palette = paletteMap.get(nodeData.paletteId);
            const isContainer = nodeData.paletteId === 'container';
            const isTextNode = TEXT_NODE_PALETTE_IDS.has(nodeData.paletteId);
            const paletteImage = (nodeData.useOverrideImage && palette?.overrideImage) ? palette.overrideImage : palette?.image || '';

            let type = 'architecture';
            if (isContainer) type = 'container';
            else if (isTextNode) type = nodeData.paletteId;

            const isUnlocked = nodeData.configs?.unlocked === true;
            const isViewNode = !isContainer && !isTextNode && !!palette?.viewPath;

            return {
                id, type, selected: false,
                position: { x: nodeData.x || 0, y: nodeData.y || 0 },
                zIndex: isContainer ? (nodeData.zIndex ?? -100) : 1000,
                style: {
                    width: nodeData.width || (isContainer ? 300 : (isTextNode ? 150 : 150)),
                    height: nodeData.height || (isContainer ? 300 : (isTextNode ? 80 : 150)),
                    pointerEvents: (isContainer && !isUnlocked) ? 'none' : 'auto'
                },
                dragHandle: (isContainer && !isUnlocked) ? '.custom-drag-handle' : undefined,
                data: {
                    label: nodeData.label || 'Unknown', image: paletteImage || nodeData.image || '', viewPath: palette?.viewPath || undefined, viewParams: palette?.viewParams ? extractDeep(palette.viewParams) : undefined, text: nodeData.text || '', tooltip: nodeData.tooltip || '', configs: nodeData.configs || {},
                    style: nodeData.style || {}, labelStyle: nodeData.labelStyle || {}, textStyle: nodeData.textStyle || {},
                    paletteId: nodeData.paletteId || 'unknown', inactive: nodeData.inactive || false,
                    hideHandles: nodeData.hideHandles, globalHideHandles, handleCount: globalHandleCount,
                    // The Settings text size; a hand-set labelStyle.fontSize still wins when the node renders
                    defaultFontSize: isContainer ? labelFontSizes.container : labelFontSizes.component,
                    highlightedHandles: highlightedHandlesMap[id] ?? EMPTY_HANDLE_SET,
                    actionIcons: nodeData.actionIcons,
                    isEditable,
                    unlockMovement: isUnlocked,
                    enableResize: isContainer || isTextNode || isViewNode,
                    onGearClick: handleGearClick, onTextChange: handleTextChange,
                    onResizeEnd: (isContainer || isTextNode || isViewNode) ? handleResizeEnd : undefined,
                    onActionIconClick: handleActionIconClick,
                },
            };
        });
};

const isInsideContainer = (item: any, container: any): boolean => {
    const iw = item.width || (item.paletteId === 'container' ? 300 : 150);
    const ih = item.height || (item.paletteId === 'container' ? 300 : 150);
    const cw = container.width || 300, ch = container.height || 300;
    if (iw >= cw || ih >= ch) return false;
    return item.x >= container.x && item.y >= container.y && item.x + iw <= container.x + cw && item.y + ih <= container.y + ch;
};

const computeHierarchyData = (nodesDict: any, edgesDict: any) => {
    const allEntries: [string, any][] = Object.entries(nodesDict).filter(([, n]) => n) as [string, any][];
    const containerEntries = allEntries.filter(([, n]) => n.paletteId === 'container');
    const containers = containerEntries.map(([id, n]) => ({ id, ...n }));

    const connectionsByNode: Record<string, string[]> = {};
    Object.entries(edgesDict).forEach(([edgeId, edge]: any) => {
        if (!edge) return;
        [edge.source, edge.target].forEach((nodeId: string) => {
            if (!nodeId) return;
            if (!connectionsByNode[nodeId]) connectionsByNode[nodeId] = [];
            if (!connectionsByNode[nodeId].includes(edgeId)) connectionsByNode[nodeId].push(edgeId);
        });
    });
    Object.values(connectionsByNode).forEach(arr => arr.sort());

    const cachedChains = new Map<string, any[]>();
    const getChain = (item: any): any[] => {
        if (cachedChains.has(item.id)) return cachedChains.get(item.id)!;
        const chain = containers
            .filter(c => c.id !== item.id && isInsideContainer(item, c))
            .sort((a, b) => ((b.width || 300) * (b.height || 300)) - ((a.width || 300) * (a.height || 300)));
        cachedChains.set(item.id, chain);
        return chain;
    };

    const getDirectParent = (item: any): string | null => {
        const chain = getChain(item);
        return chain.length > 0 ? chain[chain.length - 1].id : null;
    };

    const nodeEnrichments: Record<string, { hierarchy: string[]; connections: string[] }> = {};
    allEntries.forEach(([id, n]) => {
        nodeEnrichments[id] = { hierarchy: getChain({ id, ...n }).map(c => c.id), connections: connectionsByNode[id] || [] };
    });

    const treeMap: Record<string, any> = {};
    containers.forEach(c => { treeMap[c.id] = { id: c.id, typeId: c.typeId || 'container', label: c.label || '', areas: [], nodes: [] }; });
    containers.forEach(c => { const parent = getDirectParent(c); if (parent && treeMap[parent]) treeMap[parent].areas.push(treeMap[c.id]); });
    allEntries.filter(([, n]) => n.paletteId !== 'container').forEach(([id, n]) => {
        const entry = { id, typeId: n.typeId || n.paletteId || '', label: n.label || '' };
        const parent = getDirectParent({ id, ...n });
        if (parent && treeMap[parent]) treeMap[parent].nodes.push(entry);
    });

    const rootHierarchy = {
        areas: containers.filter(c => getDirectParent(c) === null).map(c => treeMap[c.id]),
        nodes: allEntries.filter(([id, n]) => n.paletteId !== 'container' && getDirectParent({ id, ...n }) === null).map(([id, n]) => ({ id, typeId: n.typeId || n.paletteId || '', label: n.label || '' })),
    };

    return { nodeEnrichments, rootHierarchy };
};

// ─── Component ────────────────────────────────────────────────────────────────

export interface ArchitectureBuilderProps {
    enabled?: any; enableOnClickEvents?: any; hideHandles?: any; handleCount?: any;
    refreshHierarchy?: boolean; snapEnabled?: any; showGrid?: any; snapPixels?: any; edgeWidth?: any;
    edgeHandleColor?: any; edgeHandleSize?: any; textSizing?: any;
    style?: any; connectionTypes: any; nodeTypeConnectionDefaults?: any; paletteItems: any[];
    nodes: any; edges: any; hierarchy?: any;
}

export const ArchitectureBuilder = observer((props: ComponentProps<ArchitectureBuilderProps>) => {
    const reactFlowWrapper = React.useRef<HTMLDivElement>(null);
    const wrapperBoundsRef = React.useRef<{ top: number; left: number }>({ top: 0, left: 0 });
    const clipboardRef = React.useRef<any>(null);
    const draggedItemRef = React.useRef<PaletteItem | null>(null);
    const hierarchyWriteRef = React.useRef<string>('');

    const [reactFlowInstance, setReactFlowInstance] = React.useState<any>(null);
    const [isSidebarOpen, setIsSidebarOpen] = React.useState(true);
    const [styleEditorNodeId, setStyleEditorNodeId] = React.useState<string | null>(null);
    // Edge whose label editor was requested via right-click → Config; cleared once the edge opens it.
    const [editingEdgeId, setEditingEdgeId] = React.useState<string | null>(null);
    const [contextMenu, setContextMenu] = React.useState<ContextMenuState | null>(null);
    const [quickAdd, setQuickAdd] = React.useState<QuickAddState | null>(null);
    const [activeSubMenu, setActiveSubMenu] = React.useState<'lineType' | 'connectionType' | 'animation' | 'swapNode' | 'order' | null>(null);
    // selectedId: the single selected node or edge. selectedNodeIds: every selected node (Ctrl-click / box select).
    // selectedId mirrors selectedNodeIds when exactly one node is selected, and is null for 2+.
    const [selectedId, setSelectedIdRaw] = React.useState<string | null>(null);
    const [selectedNodeIds, setSelectedNodeIds] = React.useState<string[]>([]);
    const lastPointerRef = React.useRef<{ x: number; y: number } | null>(null);
    const [canvasSearchOpen, setCanvasSearchOpen] = React.useState(false);
    const [localNodes, setLocalNodes] = React.useState<any[]>([]);
    const [localEdges, setLocalEdges] = React.useState<any[]>([]);
    const [hoveredEdgeId, setHoveredEdgeId] = React.useState<string | null>(null);

    // Suppress ResizeObserver loop limit exceeded error which can cause white-screen in Ignition Designer
    React.useEffect(() => {
        const suppressResizeObserverError = (e: ErrorEvent) => {
            if (e.message && (e.message.includes('ResizeObserver loop') || e.message.includes('ResizeObserver loop limit exceeded'))) {
                e.stopImmediatePropagation();
                e.preventDefault();
            }
        };

        const handleOnError = (msg: any) => {
            if (typeof msg === 'string' && (msg.includes('ResizeObserver loop') || msg.includes('ResizeObserver loop limit exceeded'))) {
                return true;
            }
            return false;
        };

        window.addEventListener('error', suppressResizeObserverError, true);
        const oldOnError = window.onerror;
        window.onerror = handleOnError;

        return () => {
            window.removeEventListener('error', suppressResizeObserverError, true);
            window.onerror = oldOnError;
        };
    }, []);

    // Cache wrapper bounds so context-menu event handlers don't need to call getBoundingClientRect()
    // on every right-click, avoiding forced reflows during React commit phases at high node counts.
    React.useEffect(() => {
        const el = reactFlowWrapper.current;
        if (!el) return;
        const update = () => {
            const r = el.getBoundingClientRect();
            wrapperBoundsRef.current = { top: r.top, left: r.left };
        };
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // Set document title and html[lang] for accessibility (WCAG 2.4.2, 3.1.1).
    // Both are restored on unmount so other Ignition views are not affected.
    React.useEffect(() => {
        const prevTitle = document.title;
        document.title = 'Architecture Builder';
        return () => { document.title = prevTitle; };
    }, []);

    React.useEffect(() => {
        const prevLang = document.documentElement.getAttribute('lang');
        document.documentElement.setAttribute('lang', 'en');
        return () => {
            if (prevLang === null) document.documentElement.removeAttribute('lang');
            else document.documentElement.setAttribute('lang', prevLang);
        };
    }, []);

    // ─── Prop extraction ───────────────────────────────────────────────────

    // Wrapped in useMemo so extractDeep (deep MobX clone) and JSON.stringify
    // only run when the relevant prop reference actually changes, not on every render.
    const rawNodesJson = React.useMemo(
        () => JSON.stringify(extractDeep(props.props.nodes) || {}),
        [props.props.nodes]
    );
    const rawEdgesJson = React.useMemo(
        () => JSON.stringify(extractDeep(props.props.edges) || {}),
        [props.props.edges]
    );
    const connectionTypesJson = React.useMemo(
        () => JSON.stringify(extractDeep(props.props.connectionTypes) || {}),
        [props.props.connectionTypes]
    );
    // No useMemo here — Perspective mutates this observable in place on write, so the
    // reference never changes. Computing without memo lets MobX track deep changes.
    const nodeTypeConnectionDefaultsJson = JSON.stringify(extractDeep(props.props.nodeTypeConnectionDefaults) || {});
    const paletteItemsJson = React.useMemo(
        () => JSON.stringify(extractDeep(props.props.paletteItems) || []),
        [props.props.paletteItems]
    );

    // Scalar display props use the same extractDeep + JSON pipeline as complex props.
    // Direct property access on Perspective's observable store can miss scalar updates;
    // running them through extractDeep forces a MobX subscription that reliably
    // triggers re-renders when any of these values change in the Designer or Session.
    const rawConfigJson = React.useMemo(() => JSON.stringify({
        edgeWidth:             extractDeep(props.props.edgeWidth),
        edgeHandleColor:       extractDeep(props.props.edgeHandleColor),
        edgeHandleSize:        extractDeep(props.props.edgeHandleSize),
        snapEnabled:          extractDeep(props.props.snapEnabled),
        showGrid:              extractDeep(props.props.showGrid),
        snapPixels:            extractDeep(props.props.snapPixels),
        hideHandles:           extractDeep(props.props.hideHandles),
        textSizing:            extractDeep(props.props.textSizing),
        handleCount:           extractDeep(props.props.handleCount),
        enabled:               extractDeep(props.props.enabled),
        enableOnClickEvents:   extractDeep(props.props.enableOnClickEvents),
    }), [
        props.props.edgeWidth, props.props.edgeHandleColor, props.props.edgeHandleSize, props.props.snapEnabled, props.props.showGrid, props.props.snapPixels,
        props.props.hideHandles, props.props.handleCount, props.props.enabled, props.props.textSizing,
        props.props.enableOnClickEvents,
    ]);

    const rawNodesDict = React.useMemo(() => JSON.parse(rawNodesJson), [rawNodesJson]);
    const rawEdgesDict = React.useMemo(() => JSON.parse(rawEdgesJson), [rawEdgesJson]);
    const connectionTypes = React.useMemo(() => JSON.parse(connectionTypesJson), [connectionTypesJson]);
    const nodeTypeConnectionDefaults = React.useMemo(() => JSON.parse(nodeTypeConnectionDefaultsJson), [nodeTypeConnectionDefaultsJson]);
    const paletteItems = React.useMemo(() => JSON.parse(paletteItemsJson), [paletteItemsJson]);
    const rawConfig = React.useMemo(() => JSON.parse(rawConfigJson), [rawConfigJson]);

    const globalHideHandles = rawConfig.hideHandles === true || String(rawConfig.hideHandles ?? '').toLowerCase() === 'true';
    const globalHandleCount = Math.max(1, Math.min(5, Number(rawConfig.handleCount) || 3));
    const labelFontSizes = React.useMemo(() => {
        const sizing = rawConfig.textSizing || {};
        const px = (value: any, fallback: number) => `${Math.max(6, Number(value) || fallback)}px`;
        return { component: px(sizing.component, 20), container: px(sizing.container, 24) };
    }, [rawConfig.textSizing?.component, rawConfig.textSizing?.container]);
    const isEnabled = rawConfig.enabled !== false && String(rawConfig.enabled ?? 'true').toLowerCase() !== 'false';
    const snapEnabled = rawConfig.snapEnabled !== false && String(rawConfig.snapEnabled ?? 'true').toLowerCase() !== 'false';
    const showGrid = rawConfig.showGrid !== false && String(rawConfig.showGrid ?? 'true').toLowerCase() !== 'false';
    const snapPixels = Number(rawConfig.snapPixels) || 15;
    const snapGrid = React.useMemo<[number, number]>(() => [snapPixels, snapPixels], [snapPixels]);
    const globalEdgeWidth = Math.max(1, Number(rawConfig.edgeWidth) || 6);
    const edgeHandleColor = typeof rawConfig.edgeHandleColor === 'string' ? rawConfig.edgeHandleColor.trim() : '';
    const edgeHandleSize = Math.max(0.5, Math.min(4, Number(rawConfig.edgeHandleSize) || 1));

    // ─── Undo/redo history ─────────────────────────────────────────────────

    // `historyStore` is substituted for props.store when constructing the
    // handler hooks, which routes all of their writes through the history
    // recorder. Derived writes below use writeWithoutHistory instead so they
    // never appear as undo steps.
    const {
        historyStore, writeWithoutHistory,
        undo, redo, canUndo, canRedo, historyEpoch,
    } = useCanvasHistory({ store: props.store, rawNodesJson, rawEdgesJson });

    // ─── Hierarchy sync ────────────────────────────────────────────────────

    React.useEffect(() => {
        if (!props.store?.props || !rawNodesDict || !rawEdgesDict) return;

        const { nodeEnrichments, rootHierarchy } = computeHierarchyData(rawNodesDict, rawEdgesDict);

        writeWithoutHistory('hierarchy', rootHierarchy);

        const enrichedNodes: any = {};
        Object.keys(rawNodesDict).forEach(id => {
            if (!rawNodesDict[id]) return;
            const { image: _image, ...nodeWithoutImage } = rawNodesDict[id];
            enrichedNodes[id] = { ...nodeWithoutImage, ...nodeEnrichments[id] };
        });

        const serialized = JSON.stringify(enrichedNodes);
        if (serialized !== hierarchyWriteRef.current) {
            hierarchyWriteRef.current = serialized;
            writeWithoutHistory('nodes', enrichedNodes);
        }
        writeWithoutHistory('refreshHierarchy', false);
    }, [props.props.refreshHierarchy, props.store, writeWithoutHistory]);

    // ─── Selection state ───────────────────────────────────────────────────
    // Refs are updated synchronously by the setters so several selection updates in
    // one event (React Flow's select changes, then onNodeClick) see each other.

    const selectedIdRef = React.useRef<string | null>(null);
    const selectedNodeIdsRef = React.useRef<string[]>([]);
    const rawEdgesForSelectionRef = React.useRef<any>(rawEdgesDict);
    rawEdgesForSelectionRef.current = rawEdgesDict;

    // Select exactly these nodes (Ctrl-click, box select, paste).
    const setSelectedNodes = React.useCallback((ids: string[]) => {
        const prev = selectedNodeIdsRef.current;
        if (ids.length === prev.length && ids.every((id, i) => id === prev[i])) return;
        const single = ids.length === 1 ? ids[0] : null;
        selectedNodeIdsRef.current = ids;
        selectedIdRef.current = single;
        setSelectedNodeIds(ids);
        setSelectedIdRaw(single);
    }, []);

    // Select one node or edge, or clear (null). Drop-in for the previous plain useState setter.
    const setSelectedId = React.useCallback((value: React.SetStateAction<string | null>) => {
        const next = typeof value === 'function' ? (value as (p: string | null) => string | null)(selectedIdRef.current) : value;
        selectedIdRef.current = next;
        setSelectedIdRaw(next);
        // A just-created node is not in rawNodesDict yet, so anything that is not an edge counts as a node.
        const ids = next && !rawEdgesForSelectionRef.current?.[next] ? [next] : [];
        selectedNodeIdsRef.current = ids;
        setSelectedNodeIds(ids);
    }, []);

    // ─── Handlers hook ─────────────────────────────────────────────────────

    const {
        isUpdatingEdge, isDraggingNode, updatingEdgeRef,
        rawNodesDictRef,
        rawEdgesDictRef,
        closeContextMenu,
        getValidIntersection,
        isValidConnection,
        handleWaypointsChange,
        handleLabelChange,
        onConnect, onEdgeUpdate, onEdgeUpdateStart, onEdgeUpdateEnd, onConnectStart, onConnectEnd,
        onEdgesDelete, deleteEdgeWithEvent, onEdgeContextMenu, onEdgeClick,
        handleLineTypeChange, handleConnectionTypeChange, handleAnimationChange, handleSetConnectionDefault, handleSetDefaultForType, handleClearConnectionDefault,
        handleGearClick, handlePaletteItemClick, handleResizeEnd, handleTextChange, handleActionIconClick,
        onNodesChange, onNodeDragStart, onNodeDrag, onNodeDragStop,
        onNodesDelete, onNodeContextMenu, onNodeClick,
        executeCopy, executePaste,
        onDragOver, onDrop, addNodeFromEdgeDrop, onMoveStart, onPaneClick, onPaneContextMenu,
        handleNodeSwap, handleContextMenuAction,
    } = useArchitectureFlowHandlers({
        store: historyStore,
        componentEvents: props.componentEvents,
        rawNodesDict,
        rawEdgesDict,
        connectionTypes,
        nodeTypeConnectionDefaults,
        globalHandleCount,
        paletteItems,
        snapEnabled,
        snapPixels,
        reactFlowInstance,
        reactFlowWrapper,
        wrapperBoundsRef,
        isEnabled,
        enableOnClickEvents: rawConfig.enableOnClickEvents !== false,
        selectedId,
        setSelectedId,
        selectedNodeIdsRef,
        setSelectedNodes,
        setLocalNodes,
        setLocalEdges,
        contextMenu,
        setContextMenu,
        setActiveSubMenu,
        setStyleEditorNodeId,
        setEditingEdgeId,
        clipboardRef,
        draggedItemRef,
        setQuickAdd,
    });

    // Palette items the edge-drop menu offers: anything that shares a connection type with the source node.
    const quickAddItems = React.useMemo(() => {
        if (!quickAdd) return [];
        const sourceTypes: string[] = rawNodesDict?.[quickAdd.sourceId]?.supportedConnections || [];
        return (paletteItems || []).filter((item: any) =>
            item.id !== 'container' && !TEXT_NODE_PALETTE_IDS.has(item.id) &&
            (item.supportedConnections || []).some((c: string) => sourceTypes.includes(c)));
    }, [quickAdd, rawNodesDict, paletteItems]);

    // ─── Derived flow data ─────────────────────────────────────────────────

    // Stable fingerprint of connection topology only — excludes waypoints, animation, labels.
    // Recomputes only when a connection endpoint changes, not on every waypoint drag.
    const edgeTopologyJson = React.useMemo(() =>
        JSON.stringify(
            Object.entries(rawEdgesDict as Record<string, any>)
                .filter(([, e]) => e)
                .map(([id, e]) => ({
                    id,
                    source: e.source,
                    target: e.target,
                    sourceHandle: e.sourceHandle,
                    targetHandle: e.targetHandle
                }))
                .sort((a, b) => a.id.localeCompare(b.id))
        ),
    [rawEdgesDict]);

    const highlightedHandlesMap = React.useMemo<Record<string, Set<string>>>(() => {
        const parsed: Array<{ id: string; source: string; target: string; sourceHandle?: string; targetHandle?: string }> =
            JSON.parse(edgeTopologyJson);
        const map: Record<string, Set<string>> = {};
        parsed.forEach(e => {
            if (e.source && e.sourceHandle) {
                if (!map[e.source]) map[e.source] = new Set();
                map[e.source].add(e.sourceHandle);
            }
            if (e.target && e.targetHandle) {
                if (!map[e.target]) map[e.target] = new Set();
                map[e.target].add(e.targetHandle);
            }
        });
        return map;
    }, [edgeTopologyJson]);

    const paletteMap = React.useMemo(
        () => new Map<string, any>(paletteItems.map((p: any) => [p.id, p])),
        [paletteItems]
    );

    const flowNodes = React.useMemo(
        () => mapIgnitionToReactFlowNodes(rawNodesDict, paletteMap, handleGearClick, handleResizeEnd, handleTextChange, globalHideHandles, globalHandleCount, highlightedHandlesMap, isEnabled, handleActionIconClick, labelFontSizes),
        [rawNodesDict, paletteMap, handleGearClick, handleResizeEnd, handleTextChange, globalHideHandles, globalHandleCount, highlightedHandlesMap, isEnabled, handleActionIconClick, labelFontSizes]
    );
    const flowEdges = React.useMemo(() =>
        mapIgnitionToReactFlowEdges(rawEdgesDict, rawNodesDict, connectionTypes, selectedId, handleWaypointsChange, handleLabelChange, snapEnabled, snapPixels, globalEdgeWidth, setEditingEdgeId, edgeHandleColor, edgeHandleSize),
        [rawEdgesDict, rawNodesDict, connectionTypes, selectedId, handleWaypointsChange, handleLabelChange, snapEnabled, snapPixels, globalEdgeWidth, edgeHandleColor, edgeHandleSize]
    );

    // Selection is read from the ref and is deliberately NOT a dependency: rebuilding every node on each selection
    // change (e.g. continuously while box-selecting) hands React Flow fresh nodes with no measured width/height,
    // and it treats zero-size nodes as inside any selection box, selecting everything. Selection changes are applied
    // to the existing nodes by onNodesChange and ArchitectureFlowInner, which keep their measured size.
    React.useEffect(() => {
        if (!isDraggingNode) {
            const selected = new Set(selectedNodeIdsRef.current);
            setLocalNodes(flowNodes.map((n: any) => ({ ...n, selected: selected.has(n.id) })));
        }
    }, [flowNodes, isDraggingNode]);

    // Tracks which history epoch the localEdges mirror was built for. The
    // render immediately after an undo pairs fresh flowEdges with the previous
    // localEdges (the resync effect only runs post-commit), which would show one
    // frame of stale waypoints — displayEdges ignores the mirror when it lags.
    const localEdgesEpochRef = React.useRef(0);

    React.useEffect(() => {
        if (!isUpdatingEdge && !isDraggingNode) {
            localEdgesEpochRef.current = historyEpoch;
            setLocalEdges(flowEdges);
        }
    }, [flowEdges, isUpdatingEdge, isDraggingNode, historyEpoch]);

    React.useEffect(() => {
        let hasChanges = false;
        const corrected: Record<string, any> = {};

        for (const [edgeId, edge] of Object.entries(rawEdgesDict as Record<string, any>)) {
            const updated: any = { ...edge };

            const srcParts = (edge.sourceHandle as string)?.split('-');
            if (srcParts && parseInt(srcParts[1], 10) >= globalHandleCount) {
                updated.sourceHandle = `${srcParts[0]}-${globalHandleCount - 1}`;
                updated.waypoints = [];
                hasChanges = true;
            }

            const tgtParts = (edge.targetHandle as string)?.split('-');
            if (tgtParts && parseInt(tgtParts[1], 10) >= globalHandleCount) {
                updated.targetHandle = `${tgtParts[0]}-${globalHandleCount - 1}`;
                updated.waypoints = [];
                hasChanges = true;
            }

            corrected[edgeId] = updated;
        }

        if (hasChanges) {
            // Derived migration, not a user edit — and it clears waypoints, so
            // it must never become an undo target.
            writeWithoutHistory('edges', corrected);
        }
    }, [globalHandleCount]);

    const localEdgeMap = React.useMemo(
        () => new Map(localEdges.map((e: any) => [e.id, e])),
        [localEdges]
    );

    const displayEdges = React.useMemo(() => {
        return flowEdges.filter(e => !isUpdatingEdge || e.id !== updatingEdgeRef.current).map((fresh: any) => {
            const local = localEdgeMap.get(fresh.id);
            const isHovered = fresh.id === hoveredEdgeId;
            const isSelected = fresh.data?.isSelected === true;
            const isAnimated = fresh.data?.animation !== 'none';

            let zIndex = fresh.zIndex || 2000;
            if (isHovered) zIndex = Math.max(zIndex, 4000);
            if (isAnimated) zIndex = 5000;

            const strokeWidth = (isHovered || isSelected) ? globalEdgeWidth + 2 : globalEdgeWidth;
            const waypoints = (localEdgesEpochRef.current === historyEpoch ? local?.data?.waypoints : undefined)
                ?? fresh.data?.waypoints;
            return {
                ...fresh,
                updatable: isEnabled,
                zIndex,
                style: { ...fresh.style, strokeWidth },
                data: { ...fresh.data, waypoints, isEditable: isEnabled },
            };
        });
    }, [localEdgeMap, flowEdges, hoveredEdgeId, globalEdgeWidth, isEnabled, isUpdatingEdge, historyEpoch]);

    // ─── Undo/redo guards ──────────────────────────────────────────────────

    // Refuse mid-drag / mid-reconnect: applying a snapshot then writes props
    // that the local-mirror resync effects deliberately ignore while a gesture
    // is in flight, leaving the dragged geometry painted over restored props.
    // The user releases the mouse and undoes the completed gesture as one step.
    const canHistoryAct = !isDraggingNode && !isUpdatingEdge;
    const handleUndo = React.useCallback(() => {
        if (isDraggingNode || isUpdatingEdge) return;
        undo();
    }, [undo, isDraggingNode, isUpdatingEdge]);
    const handleRedo = React.useCallback(() => {
        if (isDraggingNode || isUpdatingEdge) return;
        redo();
    }, [redo, isDraggingNode, isUpdatingEdge]);

    // ─── Keyboard shortcuts ────────────────────────────────────────────────

    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { closeContextMenu(); setStyleEditorNodeId(null); setCanvasSearchOpen(false); return; }
            if ((e.ctrlKey || e.metaKey) && e.key === 'f') { e.preventDefault(); setCanvasSearchOpen(open => !open); return; }
            if (!isEnabled) return;
            if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
            // Placed after the INPUT/TEXTAREA guard on purpose: inline label
            // editors and the style modal keep native browser undo.
            if (e.ctrlKey || e.metaKey) {
                const k = e.key.toLowerCase(); // Ctrl+Shift+Z reports 'Z'
                if (k === 'z') { e.preventDefault(); if (e.shiftKey) handleRedo(); else handleUndo(); return; }
                if (k === 'y') { e.preventDefault(); handleRedo(); return; }
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
                const ids = selectedNodeIdsRef.current.filter(id => rawNodesDictRef.current[id]);
                if (ids.length > 0) executeCopy(ids);
            }
            if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && rawEdgesDictRef.current[selectedId]) {
                e.preventDefault();
                deleteEdgeWithEvent(selectedId);
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
                if (clipboardRef.current && props.store?.props && reactFlowInstance && reactFlowWrapper.current) {
                    // Paste centered on the mouse; fall back to the canvas center if the mouse is not over it.
                    const rect = reactFlowWrapper.current.getBoundingClientRect();
                    const p = lastPointerRef.current;
                    const overCanvas = p && p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom;
                    const flowPos = reactFlowInstance.screenToFlowPosition({
                        x: overCanvas ? p!.x : rect.left + rect.width / 2,
                        y: overCanvas ? p!.y : rect.top + rect.height / 2,
                    });
                    executePaste(flowPos.x, flowPos.y);
                }
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [isEnabled, selectedId, props.store, reactFlowInstance, executeCopy, executePaste, closeContextMenu, deleteEdgeWithEvent, rawEdgesDictRef, handleUndo, handleRedo]);

    const flyToNode = React.useCallback((nodeId: string, x: number, y: number, w: number, h: number) => {
        if (reactFlowInstance) {
            reactFlowInstance.fitBounds({ x, y, width: w, height: h }, { padding: 0.5, duration: 600 });
        }
        setSelectedId(nodeId);
        setCanvasSearchOpen(false);
    }, [reactFlowInstance]);

    // ─── Long-press context menu (mobile/touch support) ─────────────────────

    const handleLongPress = React.useCallback((clientX: number, clientY: number, target: Element) => {
        if (!isEnabled) return;
        const bounds = wrapperBoundsRef.current;

        const top = clientY - bounds.top;
        const left = clientX - bounds.left;

        // Try to detect node
        const nodeEl = target.closest('.react-flow__node');
        if (nodeEl) {
            const id = nodeEl.getAttribute('data-id');
            if (id && rawNodesDictRef.current[id]) {
                setSelectedId(id);
                const isContainer = rawNodesDictRef.current[id].paletteId === 'container';
                setContextMenu({ id, top, left, type: 'node', isContainer, clientX, clientY });
                setActiveSubMenu(null);
                return;
            }
        }

        // Try to detect edge
        const edgeEl = target.closest('.react-flow__edge');
        if (edgeEl) {
            const id = edgeEl.getAttribute('data-testid')?.replace('rf__edge-', '');
            if (id && rawEdgesDictRef.current[id]) {
                setContextMenu({ id, top, left, type: 'edge', clientX, clientY });
                setActiveSubMenu(null);
                return;
            }
        }

        // Fallback: pane
        if (reactFlowInstance) {
            setContextMenu({ id: 'pane', top, left, type: 'pane', clientX, clientY });
            setActiveSubMenu(null);
        }
    }, [isEnabled, reactFlowInstance, setContextMenu, setActiveSubMenu, setSelectedId]);

    const handleScreenshot = React.useCallback(() => {
        const element = document.querySelector('.react-flow__viewport') as HTMLElement;
        if (!element || !reactFlowInstance) return;

        const nodes = reactFlowInstance.getNodes();
        if (nodes.length === 0) return;

        const nodesBounds = getRectOfNodes(nodes);
        const padding = 50;
        const width = nodesBounds.width + padding * 2;
        const height = nodesBounds.height + padding * 2;

        const [x, y, zoom] = getTransformForBounds(
            nodesBounds,
            width,
            height,
            0.1,
            2.0
        );

        toPng(element, {
            backgroundColor: 'transparent',
            width: width,
            height: height,
            style: {
                width: `${width}px`,
                height: `${height}px`,
                transform: `translate(${x}px, ${y}px) scale(${zoom})`,
            },
            filter: (node) => {
                if (
                    node?.classList?.contains('react-flow__controls') ||
                    node?.classList?.contains('react-flow__minimap')
                ) {
                    return false;
                }
                return true;
            }
        }).then((dataUrl) => {
            const link = document.createElement('a');
            link.download = `architecture-full-canvas-${new Date().toISOString().split('T')[0]}.png`;
            link.href = dataUrl;
            link.click();
        }).catch((err) => {
            console.error('Failed to generate screenshot:', err);
        });
    }, [reactFlowInstance]);

    const longPressHandlers = useLongPress(handleLongPress);

    const { classes } = props.props.style || {};
    const emitProps = props.emit({ classes });

    // ─── Render ────────────────────────────────────────────────────────────

    return (
        <ComponentErrorBoundary>
            <div {...emitProps} style={{ ...emitProps.style, display: 'flex', backgroundColor: 'var(--neutral-00)' }} tabIndex={0}>
                <style>{`
                .arch-theme-wrapper {
                    display: flex; flex-direction: row; flex: 1; width: 100%; height: 100%;
                    --edge: #78D175; --panel: #78D175; --cloud: #25A4E9; --standard: #FF8C00;
                    --cirrusLink: #156D97; --sepasoft: #2DA449; --ia-darkgray: #39464B;
                    --ia-green: #8DC63E; --ia-gray: #445C6D; --ignition-orange: #F7901E;
                    --ignition-blue: #003E69; --ignition-darkblue: #002143;
                    --edge-green: #78D175; --edge-gray: #283439; --edge-dark-gray: #1E2528; --edge-light-gray: #4E5558;
                }
                .arch-node-gear { transform-origin: 50% 50%; transition: transform 0.75s ease-in-out; }
                .arch-node-gear:hover { transform: rotate(360deg); }
                .arch-node-gear:active { transform: translateX(-100%) rotate(-360deg); }
                .arch-node-svg-wrapper svg { width: 100%; height: 100%; max-width: 100%; max-height: 100%; object-fit: contain; }
                /* Animation keyframes: distance must match (dash + gap) for seamless loops */
                @keyframes arch-flow-forward { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
                @keyframes arch-flow-reverse { from { stroke-dashoffset: 0; } to { stroke-dashoffset: 100; } }

                /* Base handle is a transparent anchor — React Flow's translate(-50%,-50%) is forced via !important */
                .arch-node-handle {
                    background: transparent !important;
                    border-color: transparent !important;
                    transform: translate(-50%, -50%) !important;
                }

                /* ::before provides the large, zoom-aware hit area (interaction zone).
                   It uses the --hit-size variable passed from React state. */
                .arch-node-handle::before {
                    content: '';
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    width: var(--hit-size, 24px);
                    height: var(--hit-size, 24px);
                    background: transparent;
                }

                /* ::after renders the visible dot and owns all visual transitions.
                   By default, it is invisible (opacity: 0) to maintain a zero-footprint aesthetic when idle. */
                .arch-node-handle::after {
                    content: '';
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    width: 6px;
                    height: 6px;
                    border-radius: 50%;
                    background: var(--neutral-90);
                    border: 1px solid var(--neutral-90);
                    pointer-events: none;
                    opacity: 0;
                    transition: transform 0.15s ease-in-out, background 0.15s ease-in-out, border-color 0.15s ease-in-out, opacity 0.15s ease-in-out;
                }

                /* Show handles when:
                   1. The specific handle is hovered.
                   2. The parent node is hovered or selected.
                   3. The user is actively creating or moving an edge on the canvas.
                */
                .arch-node-handle:hover::after,
                .react-flow__node:hover .arch-node-handle::after,
                .react-flow__node.selected .arch-node-handle::after,
                .arch-creating-edge .arch-node-handle::after,
                .arch-moving-edge .arch-node-handle::after {
                    opacity: 1;
                }

                /* Handle Hover State: Provide clear feedback and scale the dot. */
                .arch-node-handle:hover::after {
                    background: var(--callToAction) !important;
                    border-color: var(--callToAction) !important;
                    transform: translate(-50%, -50%) scale(2.0);
                    opacity: 1 !important;
                }

                /* Suppressed: handle is in DOM for edge routing but completely invisible/non-interactive. */
                .arch-node-handle--suppressed::after { opacity: 0 !important; pointer-events: none !important; }
                .arch-node-handle--suppressed::before { pointer-events: none !important; }

                /* Connected handle: Always visible and emphasized when the edge/node is selected. */
                .arch-node-handle--connected::after {
                    opacity: 1 !important;
                    background: var(--callToAction) !important;
                    border-color: var(--callToAction) !important;
                    width: 10px !important;
                    height: 10px !important;
                    box-shadow: 0 0 8px var(--callToAction);
                }
                /* React Flow connection states: base stays transparent, ::after carries the color */
                .react-flow__handle.connecting { background: transparent !important; border-color: transparent !important; }
                .react-flow__handle.connecting::after { background: #3b82f6 !important; border-color: #2563eb !important; width: 14px !important; height: 14px !important; }
                .react-flow__handle.valid { background: transparent !important; border-color: transparent !important; cursor: crosshair !important; }
                .react-flow__handle.valid::after { background: #22c55e !important; border-color: #16a34a !important; width: 14px !important; height: 14px !important; }
                /* Cursors live on the base handle (the pointer-events target) */
                .arch-creating-edge .arch-node-handle { cursor: crosshair !important; }
                .arch-moving-edge .arch-node-handle { cursor: grab !important; }
                .arch-creating-edge .arch-node-handle.connecting:not(.valid):hover,
                .arch-moving-edge   .arch-node-handle.connecting:not(.valid):hover { cursor: not-allowed !important; }
                .arch-creating-edge .arch-node-handle.connecting:not(.valid):hover::after,
                .arch-moving-edge   .arch-node-handle.connecting:not(.valid):hover::after { background: #ef4444 !important; border-color: #dc2626 !important; }
                /* Keep the group selection outline visible but let clicks/drags reach the nodes under it,
                   so individual nodes can still be ctrl-clicked, right-clicked and dragged (drags move all selected). */
                .react-flow__nodesselection-rect { pointer-events: none !important; }
                .react-flow__attribution a { min-height: 24px; min-width: 24px; display: inline-flex; align-items: center; padding: 0 6px; }
                `}</style>

                <div className="arch-theme-wrapper">
                    {isEnabled && <Sidebar paletteItems={paletteItems} isOpen={isSidebarOpen} toggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)} onDragStartItem={(item) => { draggedItemRef.current = item; }} onItemClick={handlePaletteItemClick} />}

                    <div role="main" aria-label="Architecture Builder Canvas" style={{ flexGrow: 1, height: '100%', position: 'relative', overflow: 'hidden' }} ref={reactFlowWrapper} className={isUpdatingEdge ? 'arch-moving-edge' : ''} {...longPressHandlers} onMouseMove={(e) => { lastPointerRef.current = { x: e.clientX, y: e.clientY }; }}>
                        <ViewParentContext.Provider value={props.store}>
                        <ReactFlowProvider>
                            <ArchitectureFlowInner selectedNodeIds={selectedNodeIds} />
                            <ReactFlow
                                nodes={localNodes} edges={displayEdges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
                                isValidConnection={isValidConnection} onInit={setReactFlowInstance}
                                onDrop={isEnabled ? onDrop : undefined} onDragOver={isEnabled ? onDragOver : undefined}
                                onConnect={isEnabled ? onConnect : undefined} onEdgeUpdate={isEnabled ? onEdgeUpdate : undefined}
                                onEdgeUpdateStart={isEnabled ? onEdgeUpdateStart : undefined}
                                onEdgeUpdateEnd={isEnabled ? onEdgeUpdateEnd : undefined}
                                onConnectStart={isEnabled ? onConnectStart : undefined}
                                onConnectEnd={isEnabled ? onConnectEnd : undefined}
                                onNodeDragStart={isEnabled ? onNodeDragStart : undefined} onNodeDrag={isEnabled ? onNodeDrag : undefined} onNodeDragStop={isEnabled ? onNodeDragStop : undefined}
                                onNodesChange={onNodesChange}
                                onNodeClick={onNodeClick} onEdgeClick={onEdgeClick}
                                onNodesDelete={isEnabled ? onNodesDelete : undefined} onEdgesDelete={isEnabled ? onEdgesDelete : undefined}
                                onNodeContextMenu={isEnabled ? onNodeContextMenu : undefined} onEdgeContextMenu={isEnabled ? onEdgeContextMenu : undefined}
                                onEdgeMouseEnter={(_evt, edge) => setHoveredEdgeId(edge.id)}
                                onEdgeMouseLeave={() => setHoveredEdgeId(null)}
                                onPaneClick={onPaneClick} onPaneContextMenu={isEnabled ? onPaneContextMenu : undefined} onMoveStart={onMoveStart}
                                nodesDraggable={isEnabled} nodesConnectable={isEnabled} elementsSelectable={isEnabled}
                                connectionMode={ConnectionMode.Loose} snapToGrid={snapEnabled} snapGrid={snapGrid}
                                connectionLineStyle={{ stroke: '#cccccc', strokeWidth: 6, fill: 'none' }}
                                elevateNodesOnSelect={false}
                                minZoom={0.05}
                                panOnScroll={false}
                                zoomOnScroll={true}
                                panOnDrag={true}
                                selectionOnDrag={false}
                                multiSelectionKeyCode={['Control', 'Meta', 'Shift']}
                                selectionKeyCode={['Shift', 'Control', 'Meta']}
                                deleteKeyCode={['Delete', 'Backspace']}
                                proOptions={{ hideAttribution: true }}
                            >
                                {showGrid && <Background gap={snapPixels} />}
                                <Controls showInteractive={false}>
                                    {isEnabled && (
                                        <ControlButton
                                            onClick={handleUndo}
                                            disabled={!canUndo || !canHistoryAct}
                                            title="Undo (Ctrl+Z)"
                                            aria-label="Undo"
                                            style={{ opacity: (canUndo && canHistoryAct) ? 1 : 0.35, cursor: (canUndo && canHistoryAct) ? 'pointer' : 'default' }}
                                        >
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', color: '#555555' }}>
                                                <path d="M3 7v6h6"></path>
                                                <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"></path>
                                            </svg>
                                        </ControlButton>
                                    )}
                                    {isEnabled && (
                                        <ControlButton
                                            onClick={handleRedo}
                                            disabled={!canRedo || !canHistoryAct}
                                            title="Redo (Ctrl+Shift+Z)"
                                            aria-label="Redo"
                                            style={{ opacity: (canRedo && canHistoryAct) ? 1 : 0.35, cursor: (canRedo && canHistoryAct) ? 'pointer' : 'default' }}
                                        >
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', color: '#555555' }}>
                                                <path d="M21 7v6h-6"></path>
                                                <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13"></path>
                                            </svg>
                                        </ControlButton>
                                    )}
                                    <ControlButton onClick={handleScreenshot} title="Download Full Screenshot" aria-label="Download Full Screenshot">
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', color: '#555555' }}>
                                            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                                            <circle cx="12" cy="13" r="4"></circle>
                                        </svg>
                                    </ControlButton>
                                </Controls>
                            </ReactFlow>
                        </ReactFlowProvider>
                        </ViewParentContext.Provider>

                        {canvasSearchOpen && (
                            <CanvasSearch
                                nodes={rawNodesDict}
                                paletteItems={paletteItems}
                                onFlyTo={flyToNode}
                                onClose={() => setCanvasSearchOpen(false)}
                            />
                        )}

                        {styleEditorNodeId && rawNodesDict[styleEditorNodeId] && (
                            <StyleEditorModal
                                node={rawNodesDict[styleEditorNodeId]}
                                onSave={(newStyle, newLabelStyle, newTextStyle) => {
                                    if (props.store?.props) {
                                        const nextNodes = { ...rawNodesDict };
                                        nextNodes[styleEditorNodeId].style = newStyle;
                                        nextNodes[styleEditorNodeId].labelStyle = newLabelStyle;
                                        nextNodes[styleEditorNodeId].textStyle = newTextStyle;
                                        historyStore.props?.write('nodes', nextNodes);
                                    }
                                    setStyleEditorNodeId(null);
                                }}
                                onCancel={() => setStyleEditorNodeId(null)}
                            />
                        )}

                        {editingEdgeId && rawEdgesDict[editingEdgeId] && (
                            <EdgeLabelDialog
                                key={editingEdgeId}
                                initialText={flowEdges.find((e: any) => e.id === editingEdgeId)?.label ?? ''}
                                onSave={(text) => {
                                    const current = flowEdges.find((e: any) => e.id === editingEdgeId)?.label ?? '';
                                    if (text !== current) handleLabelChange(editingEdgeId, text);
                                    setEditingEdgeId(null);
                                }}
                                onCancel={() => setEditingEdgeId(null)}
                            />
                        )}

                        {quickAdd && quickAddItems.length > 0 && (
                            <QuickAddMenu
                                quickAdd={quickAdd}
                                items={quickAddItems}
                                wrapperRef={reactFlowWrapper}
                                onSelect={(item) => addNodeFromEdgeDrop(item, quickAdd)}
                                onClose={closeContextMenu}
                            />
                        )}

                        {contextMenu && (
                            <ContextMenu
                                contextMenu={contextMenu}
                                activeSubMenu={activeSubMenu}
                                setActiveSubMenu={setActiveSubMenu}
                                rawNodesDict={rawNodesDict}
                                rawEdgesDict={rawEdgesDict}
                                paletteItems={paletteItems}
                                connectionTypes={connectionTypes}
                                clipboardRef={clipboardRef}
                                wrapperRef={reactFlowWrapper}
                                getValidIntersection={getValidIntersection}
                                handleContextMenuAction={handleContextMenuAction}
                                handleNodeSwap={handleNodeSwap}
                                handleLineTypeChange={handleLineTypeChange}
                                handleConnectionTypeChange={handleConnectionTypeChange}
                                handleAnimationChange={handleAnimationChange}
                                handleSetConnectionDefault={handleSetConnectionDefault}
                                handleSetDefaultForType={handleSetDefaultForType}
                                handleClearConnectionDefault={handleClearConnectionDefault}
                                nodeTypeConnectionDefaults={nodeTypeConnectionDefaults}
                            />
                        )}
                    </div>
                </div>
            </div>
        </ComponentErrorBoundary>
    );
});
