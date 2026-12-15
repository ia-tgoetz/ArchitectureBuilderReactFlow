# Ignition Perspective Architecture Builder

The **Architecture Builder** is a specialized, interactive visualization module for Ignition Perspective, built with React Flow, TypeScript, and Styled Components. It enables users to design complex system architectures, infrastructure maps, and network topologies directly within the Perspective Designer and Runtime.

## 📥 Download
[Download the latest ArchitectureBuilder.modl](https://github.com/ia-tgoetz/ArchitectureBuilderReactFlow/releases/latest/download/ArchitectureBuilder.modl)

**Latest release (v1.1.6):** Adds a `textSizing` property (`{component, container}`, default 20 / 24 px) that sets the label size of every node on the canvas, so changing it resizes labels already placed. A node's own `labelStyle.fontSize` still overrides it; leave `fontSize` out of palette items so dropped nodes follow `textSizing`.

**v1.1.5:** Adds `edgeHandleColor` and `edgeHandleSize` Designer properties to customize the drag handles shown on a selected edge's segments — bind them to per-user preferences so each user can pick a color and size. Any edge segment at least two grid steps long, including the first and last segments, can now be dragged.

**v1.1.4:** Sidebar palette labels now always render at 14px — `labelStyle.fontSize` applies to the node on the canvas only. Also adds an [Identifier Model](#identifier-model) section to the README and corrects the `typeId` / `paletteId` prop descriptions (`paletteId` drives swap matching; `typeId` feeds `nodeTypeConnectionDefaults`).

**v1.1.3:** Adds full **Undo / Redo** to the canvas — `Ctrl+Z` / `Ctrl+Shift+Z` (or `Ctrl+Y`), plus dedicated buttons in the canvas control bar. Covers every canvas edit, undoes each action as a single step, and restores manual edge routing exactly.

**v1.1.2:** Adds a `showGrid` Designer property (Boolean, default `true`). When set to `false`, the background dot grid on the canvas is hidden while pan and zoom remain active.

**v1.1.1:** Fixes Area (Container) border styling — custom borders now persist through selection, and setting the border style to "Default" no longer clears the other border settings.

**v1.1.0:** Adds a "Collapse All" / "Expand All" toggle above the sidebar palette groups, letting users collapse or expand every category at once instead of toggling each one individually.

---

## Component Overview

The Architecture Builder renders a pan/zoom infinite canvas. Users drag palette items onto the canvas to place nodes, draw edges between them, group nodes inside container zones, and export the full state as structured JSON through Ignition's prop system.

### Key Functional Features
- **Drag-and-Drop Palette:** Deploy nodes from a categorized sidebar (Gateways, Databases, Devices, Zones, Text). A "Collapse All" / "Expand All" toggle lets you fold or unfold every category at once.
- **Intelligent Edge Routing:** Edges follow strictly orthogonal (horizontal/vertical) paths. Manual waypoint control via segment drag.
- **Hierarchy & Containers:** Group infrastructure nodes within "Area/Site" containers with nesting support and linked/unlinked move behavior.
- **In-Place Editing:** Double-click labels or notes for inline text editing (`Enter` for newline, `Ctrl+Enter` to submit).
- **Canvas Search:** `Ctrl+F` / `Cmd+F` opens a floating search bar to locate nodes by label, palette type, or ID.
- **Undo / Redo:** Up to 50 steps of canvas history via `Ctrl+Z` / `Ctrl+Shift+Z` or the control-bar buttons. One action undoes as one step, and changes are written back through the property tree so `nodes` and `edges` stay accurate.
- **State Management:** Visual flagging of inactive nodes (grayscale/blur) without breaking edge connections.
- **Context Menus:** Right-click menus for node configuration, style editing, edge routing, and structural operations.

---

## Designer Props Tree

All properties below are accessible in the Ignition Designer's **Props** panel under the component. They are registered in `getPropsReducer` inside `perspective-client.ts` and defined in `architecturebuilder.props.json`.

### Canvas Behavior

| Property | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `enabled` | Boolean | `true` | When `false`, hides the sidebar palette and disables all editing. Pan and zoom remain active. |
| `enableOnClickEvents` | Boolean | `true` | When `true`, node/edge click events fire even if `enabled` is `false`. Useful for read-only navigation views. |
| `snapEnabled` | Boolean | `true` | Enables grid snapping when moving nodes. |
| `showGrid` | Boolean | `true` | When `false`, hides the background dot grid on the canvas. Pan and zoom remain active. |
| `snapPixels` | Number | `15` | Grid snap resolution in pixels. |
| `edgeWidth` | Number | `6` | Global edge stroke thickness in pixels. Selected edges render at `edgeWidth + 2`. |
| `edgeHandleColor` | String | `""` | CSS color of the segment drag handles on a selected edge. Empty uses the theme accent (`--callToAction`) at 60% opacity; a custom color is used as-is (use `rgba()` for transparency). |
| `edgeHandleSize` | Number | `1` | Size multiplier for the segment drag handles. Range: 0.5–4. |
| `textSizing` | Object | `{component: 20, container: 24}` | Label font size in px for component nodes and for area (container) nodes. A node's own `labelStyle.fontSize` overrides it. |
| `hideHandles` | Boolean | `false` | Hides connection handles on all nodes globally. Can be overridden per palette item. |
| `handleCount` | Number | `3` | Number of connection handles per side of each node. Range: 1–5. Higher values increase per-node memory cost. |
| `refreshHierarchy` | Boolean | `false` | Write-only trigger. Toggle to force a recalculation of the `hierarchy` output prop. |
| `style` | Object | — | Standard Ignition Perspective style object (classes, CSS properties). |

---

### Canvas Data

These properties hold the live canvas state. Read them in scripts to export or analyze the diagram; write them to load a saved diagram.

### Identifier Model

Three distinct identifiers appear across palette items and canvas nodes. They are **not** interchangeable, and the naming is the most common source of confusion — so read this before the tables below.

| Level | Field | Meaning | Cardinality |
| :--- | :--- | :--- | :--- |
| Palette item | `id` | Unique key for one palette entry. | 1 per palette item (59 shipped) |
| Palette item | `typeId` | Coarse logical grouping, deliberately shared across entries. | ~20 distinct values across those 59 |
| Canvas node | `id` | Unique **instance** id, generated on drop. | 1 per node on the canvas |
| Canvas node | `paletteId` | Copy of the source palette item's `id`. | — |
| Canvas node | `typeId` | Copy of the source palette item's `typeId`. | — |

> **The naming caveat:** a node's own unique id is `id` (it is the key of the entry in the `nodes` dictionary). The *palette item's* `id` is stored on the node as **`paletteId`**. Two different things, and `id` refers to whichever level you are currently looking at.

**Which one do I use?**

- Reference a specific node instance — edge `source`/`target`, selection, `hierarchy`, event `nodeUuid` → **node `id`**
- Resolve the icon, style, renderer, or swap candidates → **`paletteId`**
- Define behavior for a whole *class* of components, i.e. `nodeTypeConnectionDefaults` → **`typeId`**

**Why both `paletteId` and `typeId`?** Because `typeId` groups. Only 13 of the 59 built-in palette items have `typeId === id`; the rest collapse into shared buckets — 11 items map to `Database`, 9 to `Client`, 7 to `Broker`, 5 each to `Device` and `network-component`. That grouping exists so a single `nodeTypeConnectionDefaults` entry (`"Client__Database": "db"`) covers every combination in those buckets. Keyed by `paletteId` instead, the same rule would need 11 × 9 = 99 separate entries. Everything else — rendering, geometry, edge validity — keys off `paletteId`; `typeId` never reaches the renderer.

> **A third, unrelated use of the name:** edge event payloads reuse the field name `paletteId` to carry the edge's `connectionType`. In an edge event, `paletteId` is **not** a palette item id. See [Component Events](#component-events).

#### `nodes` (Object)

A dictionary keyed by UUID. Each entry represents a node on the canvas.

| Field | Type | Description |
| :--- | :--- | :--- |
| `paletteId` | String | References a `paletteItems[].id` entry. The node's primary type key — resolves icon, style, renderer, and swap candidates. |
| `typeId` | String | Copied from the source palette item's `typeId` (e.g., `"Database"`, `"Client"`). Consumed by [`nodeTypeConnectionDefaults`](#nodetypeconnectiondefaults-object) to auto-select a connection type; **not** used for swap matching. |
| `label` | String | Display label rendered below the node image. |
| `x` / `y` | Number | Canvas coordinates (pixels). |
| `width` / `height` | Number | Node dimensions; used by containers and resizable text nodes. |
| `image` | String | Per-node image override. Accepts a base64 data URL or any image format. Overrides the palette item's image for this node only. |
| `useOverrideImage` | Boolean | When `true`, displays the `overrideImage` from the palette item instead of the primary image. Has no effect if the palette item has no `overrideImage` set. |
| `inactive` | Boolean | When `true`, renders the node with a grayscale filter to indicate an offline or pending state. |
| `text` | String | Editable text content for Note and Label nodes. Ignored by all other node types. |
| `hideHandles` | Boolean | Per-node override for the global `hideHandles` setting. |
| `zIndex` | Number | Z-order for container layering; lower values render behind higher values. |
| `style` | Object | Per-node background, border, and padding overrides. |
| `labelStyle` | Object | Font, color, and alignment overrides for the label. |
| `textStyle` | Object | Text style for Note/Label node types. |
| `tooltip` | String | Hover tooltip text. |
| `configs` | Object | Arbitrary configuration bag stored per node (e.g., `{unlocked: true}` for containers). |
| `supportedConnections` | Array | List of `connectionType` keys this node can participate in. Copied from the palette item on drop; can be overridden per node. |
| `hierarchy` | Array | **Read-only.** Container IDs this node is nested within, ordered outermost to innermost. Computed automatically. |
| `connections` | Array | **Read-only.** Edge UUIDs connected to this node. Computed automatically. |
| `actionIcons` | Array | Row of action icons rendered in the node's bottom-right corner, 30x30px each. Each entry: `{icon: "material/action/settings", name: "configure", color: "#F05A28", enabled: true}`. `icon` is a Material icon path in `library/name` form, entered as plain text (e.g. copy the path from the Icon component's own picker elsewhere in the project — see note below). Clicking an icon with `enabled: true` fires `onActionIconClick`; icons with `enabled: false` are greyed out and non-interactive. Not currently gated by `enableOnClickEvents`. |

> **Designer editing note:** `icon`/`color` use Ignition's standard `format` schema hints, but Ignition's JSON property editor does not reliably surface the Icon Selector / color picker widgets for properties nested inside an array-of-objects list like `actionIcons` (confirmed IA-side limitation, not fixable from module code). Type the icon path as plain text (`library/iconName`) and the color as a hex string. Similarly, clicking `+` to add a new `actionIcons` entry does not reliably pre-fill the schema's default values — this is documented IA behavior for array item defaults, not a bug in this module. Fill in each new entry's fields manually.

#### `edges` (Object)

A dictionary keyed by UUID. Each entry represents a connection between two nodes.

| Field | Type | Description |
| :--- | :--- | :--- |
| `source` / `target` | String | Node UUIDs for the two endpoints. |
| `sourceHandle` / `targetHandle` | String | Handle IDs identifying which connection point on each node. |
| `connectionType` | String | Key into `connectionTypes` (e.g., `"gateway-network"`, `"mqtt"`). Controls color and label. |
| `lineType` | String | Visual style: `"step"`, `"smoothstep"`, or `"straight"`. |
| `animation` | String | Flow animation: `"none"`, `"forward"`, `"bidirectional"`. Auto-disabled for edges on inactive nodes. |
| `dashed` | Boolean | When `true`, renders the edge as a dashed line. Default `false`. |
| `arrow` | Boolean | When `true`, renders an arrowhead at the target end. Default `true`. |
| `showLabel` | Boolean | When `true`, displays the `labelText` along the edge midpoint. Default `false`. |
| `labelText` | String | Text displayed on the edge when `showLabel` is `true`. |
| `waypoints` | Array | Ordered `{x, y}` routing points. Empty array = auto-routed; populated = manual routing persists across node moves. Clear via right-click → **Clear Path**. |

#### `paletteItems` (Array)

Defines the sidebar catalog. Each item controls what is draggable and how it renders on the canvas.

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | String | Unique palette identifier. Referenced by `nodes[].paletteId`. |
| `typeId` | String | Coarse logical grouping; multiple palette IDs can share a typeId — and that sharing is the point. It is the grouping [`nodeTypeConnectionDefaults`](#nodetypeconnectiondefaults-object) builds its pair key from. |
| `label` | String | Display name in the sidebar and default node label. |
| `category` | String | Sidebar group heading (e.g., `"Gateways"`, `"Databases"`, `"Devices/OPC"`). |
| `image` | String | Path to the node icon image. |
| `overrideImage` | String | Optional alternate icon (swapped in via style editor). |
| `viewPath` | String | Optional project-relative path of a Perspective view (e.g. `Exchange/Widgets/PumpCard`) rendered live inside nodes of this item, instead of the image. Selected view nodes can be resized. |
| `viewParams` | Object | Optional parameters passed to the `viewPath` view. |
| `tooltip` | String | Sidebar hover tooltip. |
| `supportedConnections` | Array | List of `connectionType` keys this node type can participate in. |
| `swappableWith` | Array | Palette IDs that this node can be swapped to via right-click. |
| `defaultConfigs` | Object | Initial `configs` values written when a node is first dropped. |
| `hideHandles` | Boolean | Overrides global `hideHandles` for this palette item only. |
| `style` / `labelStyle` | Object | Default visual overrides applied when the node is created. `labelStyle.fontSize` applies to the node on the canvas only — the sidebar palette label always renders at 14px. |

**Built-in palette categories (40+ items):**
- **Gateways:** Standard, Edge IIOT, Edge Panel, Cloud
- **Databases:** SQLDB, Postgres, MySQL, MSSQL, MariaDB, Oracle, SQLite, Snowflake, Azure SQL, RDS, TigerData, MongoDB, QuestDB
- **Devices/OPC:** OPC-UA server and 30+ device/instrument types
- **Zones:** Area/Site container node
- **Text:** Note (sticky), Label

#### `connectionTypes` (Object)

A dictionary keyed by connection type ID. Controls how edges of that type are rendered.

| Field | Description |
| :--- | :--- |
| `label` | Human-readable name shown in menus. |
| `color` | Edge stroke color (hex or CSS variable). |
| `docs` | Optional URL opened from the edge context menu. |
| `multiple` | Whether multiple edges of this type between the same node pair are permitted. |
| `arrow` | Whether edges of this type render an arrowhead at the target end. |

**Built-in connection types:** `gateway-network`, `mqtt`, `device-driver`, `opc-ua`, `opc-com`, `kafka`, `db`, `client`, `standard`, `mongodb`, `rest`, `idp`.

#### `nodeTypeConnectionDefaults` (Object)

A dictionary that stores the **preferred connection type** for each pair of node types. When a new edge is drawn, the component looks up the pair in this map and auto-selects the preferred type — eliminating the need to manually set the connection type after every new connection.

**Key format:** Keys are the two `typeId` values sorted alphabetically and joined with a double underscore (`__`), e.g. `"gateway__mqtt-broker"`. Sorting makes the key order-independent (source/target direction does not matter).

**Value:** A connection type ID that exists in `connectionTypes`. If the stored type is not valid for a given pair at connection time, the component falls back to the first valid type in the intersection.

```json
{
  "nodeTypeConnectionDefaults": {
    "gateway__mqtt-broker": "mqtt",
    "database__gateway": "db",
    "gateway__standard-gateway": "gateway-network"
  }
}
```

**Setting defaults from the canvas:**

| Method | How |
| :--- | :--- |
| Right-click edge → **⭐ Set as Default** | Saves the edge's current connection type as the default for its node-type pair. Overwrites any existing default. |
| Right-click edge → **✕ Clear Default** | Removes the preferred type for this pair. Only visible when the edge's type is already the current default. |
| Right-click edge → **Connection Type** submenu | Each type entry shows a ⭐ icon. Clicking it sets or clears that specific type as the default without changing the edge's connection type. |

Changes made on the canvas write back to this prop immediately; changes made directly in the Designer's prop inspector propagate to the canvas in real time (bidirectional sync).

---

### Computed Output Props

These are **read-only** and written back by the component. Do not write to them manually.

| Property | Type | Description |
| :--- | :--- | :--- |
| `hierarchy` | Object | Auto-computed nested tree of areas, child nodes, and enriched connection data. Use in scripts to traverse the diagram topology. Recalculated on every `nodes`/`edges` change, or force-refresh via the `refreshHierarchy` trigger. |

---

## Component Events

Bindable in the Designer's **Component Events** tab. Read fields off the `event` object in a Python event script (e.g. `event.deletedNodeUuid`).

| Event | Payload | Fires when |
| :--- | :--- | :--- |
| `onNodeClick` | `{id, paletteId, typeId, type}` | A node is clicked. |
| `onEdgeClick` | `{id, paletteId, type}` | An edge is clicked. |
| `onPaneClick` | `{type}` | The canvas background is clicked. |
| `onGearClick` | `{id, paletteId, typeId, type, action}` | A node's gear/config icon is clicked. |
| `onActionIconClick` | `{id, paletteId, typeId, type, name}` | An enabled `actionIcons` entry is clicked. |
| `onPaletteItemClick` | `{id, typeId, label, category, tooltip, ...}` | A sidebar palette item is clicked. |
| `onContextMenuAction` | `{id, paletteId, type, action}` | Any right-click context menu action is selected (including deletes — see below). |
| `onNodeCreated` | `{nodeUuid, typeId, paletteId, affectedNodes}` | A node is created — via palette drop or paste. Fires once per node (e.g. once per node in a group paste). `affectedNodes` is `[nodeUuid]`. |
| `onNodeSwapped` | `{nodeUuid, typeId, paletteId, affectedNodes}` | A node's type is swapped via the right-click context menu; fields reflect the new type. `affectedNodes` is `[nodeUuid]`. |
| `onNodeDeleted` | `{deletedNodeUuid, connectedNodeUuids, affectedNodes}` | A node is deleted — via `Delete`/`Backspace`, right-click → **Delete**, or right-click → **Delete with Contents**. `connectedNodeUuids` lists the UUIDs of nodes on the far end of any edges that were removed along with it. Fires once per node removed (e.g. once per node in **Delete with Contents**). `affectedNodes` equals `connectedNodeUuids` (the surviving nodes to re-evaluate). |
| `onEdgeCreated` | `{edgeUuid, source, target, connectionType, affectedNodes}` | A new edge is drawn between two nodes. `affectedNodes` is `[source, target]`. |
| `onEdgeDeleted` | `{deletedEdgeUuid, source, target, affectedNodes}` | An edge is deleted **directly** — via right-click → **Delete**, or `Delete`/`Backspace` while the edge is selected. Does **not** fire when the edge is removed as a side effect of deleting one of its connected nodes (see `onNodeDeleted`). `affectedNodes` is `[source, target]`. |
| `onEdgeMoved` | `{movedEdgeUuid, source, target, previousSource, previousTarget, affectedNodes}` | An edge's endpoint is dragged to reconnect it to a **different** source or target node. `previousSource`/`previousTarget` are the node UUIDs the edge was connected to before the drag. Does **not** fire if the drag ends on the same source/target (e.g. only the handle side changed). `affectedNodes` is the deduplicated union of `[source, target, previousSource, previousTarget]` (up to 4 nodes). |
| `onEdgePropertyChanged` | `{edgeUuid, source, target, property, value, affectedNodes}` | An edge's `connectionType`, `lineType`, `animation`, or `labelText` is changed via the context menu or label editor. `affectedNodes` is `[source, target]`. |

`affectedNodes` is a consistent convenience field on every rules-engine-relevant event above — the list of node UUIDs that changed or need re-evaluation as a result of the mutation. The named fields (`source`, `target`, `nodeUuid`, etc.) remain unchanged alongside it for role-specific lookups.

`onNodeCreated`, `onNodeSwapped`, `onNodeDeleted`, `onEdgeCreated`, `onEdgeDeleted`, `onEdgeMoved`, and `onEdgePropertyChanged` are gated by the `enableOnClickEvents` prop — they only fire when it is `true`. The other events above fire regardless of `enableOnClickEvents`.

---

## Canvas Search

The built-in search feature lets operators and designers quickly locate nodes on large diagrams.

**Activation:** `Ctrl+F` (Windows/Linux) or `Cmd+F` (Mac). Also accessible via the toolbar.

### Behavior
- **Search scope:** Matches against node `label`, `paletteId`, and `typeId` simultaneously.
- **Case-insensitive** real-time filtering as you type.
- **Result list:** Dropdown shows all matching nodes with a palette-type badge. Scrollable up to 300px height.
- **Fly-to navigation:** Selecting a result pans and zooms the canvas to center that node.
- **Keyboard navigation:** `↑` / `↓` to move through results; `Enter` to select; `Escape` to close.
- **Clear button:** `×` in the input field clears the query instantly.
- The panel is positioned floating at the top-center of the canvas and does not interfere with editing.

**Source:** `components/ArchitectureBuilder/CanvasSearch.tsx`

---

## User Interaction Reference

### Placing & Connecting Nodes
- **Place node:** Drag from sidebar palette onto the canvas.
- **Connect nodes:** Drag from one node's handle to another.
- **Delete:** Select and press `Delete` or `Backspace`.
- **Multi-select:** `Ctrl`/`Cmd`/`Shift` + click toggles a node in the selection. Hold `Shift`, `Ctrl` or `Cmd` and drag on empty canvas to box-select (nodes must be fully inside the box). Dragging any selected node moves all selected nodes.
- **Copy/Paste:** `Ctrl+C` copies every selected node (plus everything inside selected containers and the edges between copied nodes). `Ctrl+V` pastes the group centered on the mouse position (snapped to the grid) and selects the pasted nodes. Right-click → **Paste** pastes at the click position.

### Editing
- **Add node from an edge:** Drag an edge out of a node's handle and drop it on empty canvas (or an unlocked area) to open an "Add node" menu at the pointer. It lists palette items that share a connection type with the source node, grouped by category, with a filter box (`Enter` picks the first match). Picking one places the node centered on the drop point (snapped to the grid), connects it with the usual connection-type rules, and selects it. `Escape` or clicking elsewhere closes the menu. Undo removes the node and edge together.
- **Label/Note text:** Double-click. `Enter` inserts a newline; `Ctrl+Enter` submits.
- **Style editor:** Right-click node → **Edit Style** to customize background, border, label font/color.
- **Swap type:** Right-click node → **Swap** (only shown when `swappableWith` is configured).

### Containers
- **Group nodes:** Drag nodes into an Area/Site container.
- **Toggle link:** Right-click container → **Toggle Link**.
  - **Locked (default):** Moving the container does not move its contents.
  - **Unlocked:** Moving the container moves all contained nodes together.
- **Resize:** Select container or text node and drag corner handles.

### Edge Routing
- **Manual segment drag:** Click and drag any edge segment to reposition it. Segments are axis-locked (horizontal segments move vertically; vertical segments move horizontally).
- **Segment handles:** Selecting an edge shows a drag handle on every segment at least two grid steps (`2 × snapPixels`) long, including the first and last segments. Their color and size come from `edgeHandleColor` / `edgeHandleSize`.
- **Snap-aware drag:** Segment drag respects the global snap grid.
- **Persist routing:** Waypoints persist when nodes are moved after manual routing. Only the first and last segments stretch to track endpoint movement.
- **Reset routing:** Right-click edge → **Clear Path** to return to auto-routing.
- **Line type:** Right-click edge → choose `Step`, `Smooth Step`, or `Straight`.
- **Reverse edge:** Right-click edge → **Reverse** to swap source and target.

### Context Menu Summary

| Target | Available Actions |
| :--- | :--- |
| **Node** | Edit Style, Delete, Copy, Swap, Bring Forward, Send Backward, Toggle Inactive, Edit Configs |
| **Edge** | Change Line Type, Change Connection Type, Set/Clear Connection Default, Change Animation, Edit Label, Clear Path, Reverse, Delete |
| **Canvas (empty area)** | Paste, Fit View |

---

## Keyboard Shortcuts

| Action | Windows/Linux | Mac |
| :--- | :--- | :--- |
| Canvas Search | `Ctrl+F` | `Cmd+F` |
| Undo | `Ctrl+Z` | `Cmd+Z` |
| Redo | `Ctrl+Shift+Z` / `Ctrl+Y` | `Cmd+Shift+Z` |
| Copy | `Ctrl+C` | `Cmd+C` |
| Paste | `Ctrl+V` | `Cmd+V` |
| Delete selected | `Delete` / `Backspace` | `Delete` / `Backspace` |
| Submit text edit | `Ctrl+Enter` | `Cmd+Enter` |
| Close menu / search | `Escape` | `Escape` |
| Navigate search results | `↑` / `↓` + `Enter` | `↑` / `↓` + `Enter` |

---

## Technical Architecture

### Key Source Files

| File | Role |
| :--- | :--- |
| `common/src/main/resources/architecturebuilder.props.json` | Component props schema — defines all Designer-visible properties, types, and defaults. |
| `web/packages/client/typescript/perspective-client.ts` | Registers the component with Ignition Perspective; `getPropsReducer` maps every schema prop via `tree.read()`. |
| `components/ArchitectureBuilder/ArchitectureBuilder.tsx` | Root component; orchestrates canvas, sidebar, and event handling. |
| `components/ArchitectureBuilder/CanvasSearch.tsx` | Floating search dialog implementation. |
| `components/ArchitectureBuilder/ContextMenu.tsx` | Right-click context menu for nodes, edges, and canvas. |
| `components/ArchitectureBuilder/Sidebar.tsx` | Categorized drag-and-drop palette panel. |
| `components/ArchitectureBuilder/CustomEdge.tsx` | Edge rendering with orthogonal routing and waypoint handles. |
| `components/ArchitectureBuilder/EdgeUtils.ts` | Waypoint computation, path building, and segment-drag math. |
| `components/ArchitectureBuilder/useArchitectureFlowHandlers.ts` | React Flow event handlers (connect, drag, delete, etc.). |
| `components/ArchitectureBuilder/useCanvasHistory.ts` | Undo/redo history — snapshots the `nodes`/`edges` props and wraps all canvas writes. |

### Stack
- **Runtime:** Ignition Perspective 8.3+, Java 17
- **Frontend:** React 18, TypeScript, React Flow v11, MobX, Styled Components
- **Build:** Gradle multi-module (`./gradlew build` / `./gradlew installModule`)
