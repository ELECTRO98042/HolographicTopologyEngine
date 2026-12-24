// =============================================================================
// node_renderer_controller.js — Centralized governance for HUD node renderers
// =============================================================================
/**
 * This module extracts the previously scattered renderer lifecycle logic from
 * `backend/js/hud_render.js` into a single, testable class. It provides a
 * unified API for the HUD animation loop, context‑menu actions, and deck sync
 * while preserving all external contracts identified in the pre‑flight audit.
 *
 * The controller works with two maps that mirror the original globals:
 *   - `nodeRenderGroups`   : Map<canonicalKey, THREE.Group> – the base group
 *   - `nodeWitiwygRenderers` : Map<canonicalKey, {key, group, instance}> –
 *                             WITIWYG override groups and renderer instances.
 * The class never mutates the legacy JSON schema; overrides are stored only on
 * the live node objects (`node._rendererOverride`, `node._nodeMenuOverrides`).
 *
 * All public methods are pure in the sense that they depend only on the data
 * passed in and the internally stored references. They can be called from the
 * existing HUD loop without breaking the deck‑sync or telemetry pipelines.
 */

import * as THREE from 'three';
import { SubatomicNodeFactory } from '/physics/rendermath/index.js';
import { resolveRendererSpec } from '/backend/physics/renderers/renderer_identity.js';
import { WITIWYG_RENDERER_CATALOG } from '/backend/physics/renderers/renderer_registry.js';

/** Canonical layer flag names – matches `NODE_MENU_LAYER_DEFS` in hud_render.js */
export const UNIFIED_LAYER_KEYS = Object.freeze([
    'meshVisible',
    'subModel',
    'ghostMesh',
    'tensors',
    'surfaceMesh',
    'tethers',
    'refShells'
]);

/** Helper – disposes geometries and materials of a Three.js Group */
function disposeGroupResources(group) {
    if (!group) return;
    group.traverse((child) => {
        if (child.geometry && typeof child.geometry.dispose === 'function') {
            child.geometry.dispose();
        }
        if (child.material) {
            if (Array.isArray(child.material)) {
                child.material.forEach((m) => m && typeof m.dispose === 'function' && m.dispose());
            } else if (typeof child.material.dispose === 'function') {
                child.material.dispose();
            }
        }
    });
}

/**
 * Central controller for per‑node renderers.
 *
 * @param {Object} opts
 * @param {THREE.Scene} opts.scene                     – Three.js scene to attach groups.
 * @param {SubatomicNodeFactory} [opts.subatomicFactory] – Legacy factory (defaults to a fresh instance).
 * @param {Map<string,THREE.Group>} [opts.nodeRenderGroups] – Map for base groups.
 * @param {Map<string,Object>} [opts.nodeWitiwygRenderers] – Registry for override groups/instances.
 */
export class NodeRendererController {
    constructor({ scene, subatomicFactory = null, nodeRenderGroups = null, nodeWitiwygRenderers = null } = {}) {
        this.scene = scene;
        this.subatomicFactory = subatomicFactory || new SubatomicNodeFactory();
        // Use globals when maps are not supplied – mirrors original HUD behaviour.
        this.nodeRenderGroups = nodeRenderGroups || (typeof window !== 'undefined' ? window.__nodeRenderGroups : new Map());
        this.nodeWitiwygRenderers = nodeWitiwygRenderers || (typeof window !== 'undefined' ? window.__nodeWitiwygRenderers : new Map());
    }

    /**
     * Derive the canonical key for a node, identical to the logic used in hud_render.js.
     * @param {Object} node
     * @param {number} idx – index of node in the visible nodes array (may be -1).
     * @returns {string}
     */
    canonicalKey(node, idx = -1) {
        const base = node?.id || node?.name || node?.key || node?.data?.id;
        if (base) return base;
        if (idx >= 0) return `node-${idx}`;
        return 'node-0';
    }

    /** Resolve a renderer spec for a node, honouring runtime overrides.
     * Mirrors the logic in hud_render.js (lines ~1233‑1244).
     * @param {Object} node
     * @param {number} idx – visible‑nodes index, used for fallback key.
     * @returns {{spec: Object, source: string}}
     */
    resolveUnifiedSpec(node, idx = -1) {
        const overrideKey = typeof node._rendererOverride === 'string' ? node._rendererOverride : '';
        const specSource = overrideKey ? {
            ...(node.data || node),
            rendererKey: overrideKey,
            presetId: overrideKey,
            templateId: overrideKey,
            pantryId: overrideKey
        } : node;
        const catalog = (typeof WITIWYG_RENDERER_CATALOG !== 'undefined' ? WITIWYG_RENDERER_CATALOG : null) ||
                       window.__WITIWYG_RENDERER_CATALOG ||
                       window.WITIWYG_RENDERER_CATALOG || {};
        const spec = typeof resolveRendererSpec === 'function' ?
            resolveRendererSpec(specSource, { catalog }) :
            (catalog[overrideKey] || null);
        const source = overrideKey ? 'override' : 'auto';
        return { spec, source };
    }

    /** Synchronize the WITIWYG renderer for a node — create if missing, update if key changed, dispose if none.
     * @param {string} key – canonical node key.
     * @param {THREE.Group} renderGroup – the base group for this node.
     * @param {Object} node – live node entity.
     * @param {Object} spec – resolved renderer spec (must contain .Renderer).
     * @param {number} time – simulation time.
     * @param {number} dt – frame delta.
     * @returns {Object|null} renderer instance, or null when no custom renderer.
     */
    syncNodeRenderer(key, renderGroup, node, spec, time = 0, dt = 0.016) {
        // Mirror the same logic as the original hud_render syncWitiwygRendererForNode but using the controller's maps.
        const hasCustom = Boolean(spec && spec.Renderer && spec.key !== 'observer_unclassified');
        if (!hasCustom) {
            const existing = this.nodeWitiwygRenderers.get(key);
            if (existing) {
                if (typeof existing.instance?.dispose === 'function') existing.instance.dispose();
                if (existing.group && existing.group.parent) {
                    existing.group.parent.remove(existing.group);
                    disposeGroupResources(existing.group);
                }
                this.nodeWitiwygRenderers.delete(key);
            }
            return null;
        }

        const existing = this.nodeWitiwygRenderers.get(key);
        if (existing && existing.key === spec.key) {
            existing.instance.entity = node;
            if (typeof existing.instance.update === 'function') {
                existing.instance.update(time, dt, node);
            } else if (typeof existing.instance.applyLiveProperties === 'function') {
                existing.instance.applyLiveProperties(node);
            }
            return existing.instance;
        }

        if (existing && typeof existing.instance?.dispose === 'function') {
            console.log('[NodeRendererController] disposing stale WITIWYG instance');
            existing.instance.dispose();
        }

        // Remove any legacy witiwyg children that may linger (duplicate‑mount guard).
        for (const child of [...renderGroup.children]) {
            if (typeof child?.name === 'string' && child.name.startsWith('witiwyg-')) {
                renderGroup.remove(child);
                disposeGroupResources(child);
            }
        }

        const InstanceClass = spec.Renderer;
        const witiwygGroup = new THREE.Group();
        witiwygGroup.name = `witiwyg-${spec.key}`;
        witiwygGroup.visible = true;
        renderGroup.add(witiwygGroup);

        const instance = new InstanceClass(witiwygGroup, node);
        if (typeof instance.init === 'function') {
            instance.init();
        } else {
            if (typeof instance.initLayers === 'function') instance.initLayers();
            if (typeof instance.applyLiveProperties === 'function') instance.applyLiveProperties(node);
        }

        this.nodeWitiwygRenderers.set(key, { key: spec.key, group: witiwygGroup, instance });
        return instance;
    }

    /** Update a single node's WITIWYG renderer per‑frame.
     * Calls stepAnimation on the renderer instance if present, mirroring the
     * per‑frame integration loop in hud_render.js animationLoop.
     * @param {string} key – canonical node key.
     * @param {number} dt – delta time in seconds.
     * @param {number} time – simulation time.
     */
    updateNodeRenderer(key, dt, time) {
        const rec = this.nodeWitiwygRenderers.get(key);
        if (!rec || !rec.instance) return;
        const group = this.nodeRenderGroups.get(key);
        if (group && group.visible === false) return;
        if (typeof rec.instance.stepAnimation === 'function') {
            rec.instance.stepAnimation(dt, time, rec.instance.entity);
        }
    }

    /** Dispose a single WITIWYG renderer instance by its canonical key.
     * Removes the group from the scene and clears the registry entry.
     * @param {string} key – canonical node key.
     */
    disposeNodeRenderer(key) {
        const rec = this.nodeWitiwygRenderers.get(key);
        if (!rec) return;
        if (typeof rec.instance?.dispose === 'function') rec.instance.dispose();
        if (rec.group && rec.group.parent) {
            rec.group.parent.remove(rec.group);
            disposeGroupResources(rec.group);
        }
        this.nodeWitiwygRenderers.delete(key);
    }

    /** Ensure a base render group exists for the node and attach legacy subatomic renderer if needed.
     * @param {Object} node
     * @param {string} key – canonical key for the node.
     * @param {boolean} isCore – derived from node.tier / node.isCore.
     * @returns {THREE.Group} The base group (may be newly created).
     */
    ensureBaseGroup(node, key, isCore = false) {
        let group = this.nodeRenderGroups.get(key);
        if (!group) {
            group = new THREE.Group();
            this.scene.add(group);
            const qftType = typeof this.getFallbackQftType === 'function'
                ? this.getFallbackQftType(node, isCore)
                : 'QUARK_TRIAD';
            this.subatomicFactory.attachRenderer(group, qftType);
            this.nodeRenderGroups.set(key, group);
        }
        return group;
    }

    /**
     * Synchronize (create, update or dispose) the WITIWYG renderer for a node.
     * @param {string} key – canonical node key.
     * @param {THREE.Group} renderGroup – the base group for this node.
     * @param {Object} node – live node entity.
     * @param {Object} spec – resolved renderer spec (must contain .Renderer).
     * @param {number} time – simulation time.
     * @param {number} dt – frame delta.
     * @returns {Object|null} renderer instance or null when no custom renderer.
     */
    syncWitiwygRendererForNode(key, renderGroup, node, spec, time = 0, dt = 0.016) {
        const hasCustom = Boolean(spec && spec.Renderer && spec.key !== 'observer_unclassified');
        if (!hasCustom) {
            const existing = this.nodeWitiwygRenderers.get(key);
            if (existing) {
                if (typeof existing.instance?.dispose === 'function') existing.instance.dispose();
                if (existing.group && existing.group.parent) {
                    existing.group.parent.remove(existing.group);
                    disposeGroupResources(existing.group);
                }
                this.nodeWitiwygRenderers.delete(key);
            }
            return null;
        }

        const existing = this.nodeWitiwygRenderers.get(key);
        if (existing && existing.key === spec.key) {
            // Fast‑path: update the existing instance.
            existing.instance.entity = node;
            if (typeof existing.instance.update === 'function') {
                existing.instance.update(time, dt, node);
            } else if (typeof existing.instance.applyLiveProperties === 'function') {
                existing.instance.applyLiveProperties(node);
            }
            return existing.instance;
        }

        // Dispose any stale instance.
        if (existing && typeof existing.instance?.dispose === 'function') {
            console.log('[NodeRendererController] disposing stale WITIWYG instance');
            existing.instance.dispose();
        }

        // Remove any legacy witiwyg children that may linger (duplicate‑mount guard).
        for (const child of [...renderGroup.children]) {
            if (typeof child?.name === 'string' && child.name.startsWith('witiwyg-')) {
                renderGroup.remove(child);
                disposeGroupResources(child);
            }
        }

        // Create new override group.
        const witiwygGroup = new THREE.Group();
        witiwygGroup.name = `witiwyg-${spec.key}`;
        witiwygGroup.visible = true;
        renderGroup.add(witiwygGroup);

        const InstanceClass = spec.Renderer;
        const instance = new InstanceClass(witiwygGroup, node);
        if (typeof instance.init === 'function') {
            instance.init();
        } else {
            if (typeof instance.initLayers === 'function') instance.initLayers();
            if (typeof instance.applyLiveProperties === 'function') instance.applyLiveProperties(node);
        }

        this.nodeWitiwygRenderers.set(key, { key: spec.key, group: witiwygGroup, instance });
        return instance;
    }

    /** Apply layer visibility flags (including hide‑base‑subatomic) for a node.
     * Mirrors `applyNodeMenuLayerOverrides` but uses the unified layer keys.
     * @param {Object} node
     * @param {THREE.Group} renderGroup
     * @param {Object} baseLayerStates – defaults from HUD (surfaceMesh:true …)
     * @param {Object} spec – renderer spec (may be null for base only).
     * @param {number} instanceIndex – optional instanced mesh index for nodeMesh.
     * @returns {Object} effective layer state after applying overrides.
     */
    applyUnifiedLayerOverrides(node, renderGroup, baseLayerStates, spec, instanceIndex = -1) {
        // Default overrides when none are supplied (mirrors ensureOverrides).
        const defaultOverrides = Object.fromEntries(UNIFIED_LAYER_KEYS.map(k => [k, true]));
        const overrides = (typeof overrides !== 'undefined' && overrides) ? overrides : defaultOverrides;
        const effective = {
            ...baseLayerStates,
            meshVisible: overrides.meshVisible !== false,
            subModel: overrides.subModel !== false,
            ghostMesh: overrides.ghostMesh !== false,
            tensors: overrides.tensors !== false,
            surfaceMesh: overrides.surfaceMesh !== false,
            tethers: overrides.tethers !== false,
            refShells: overrides.refShells === true
        };

        const hasOverride = Boolean(node?._rendererOverride || renderGroup?.userData?.rendererOverride);
        const hideBase = Boolean(renderGroup?.userData?._baseSubatomicHidden || hasOverride);

        // Base subatomic visibility toggle (legacy objects).
        const sub = renderGroup?.userData?.subatomicRenderer || null;
        if (sub) {
            const subGroupIsShared = sub.group === renderGroup;
            if (sub.group && !subGroupIsShared) sub.group.visible = effective.subModel;
            if (sub.mesh) sub.mesh.visible = effective.meshVisible && effective.subModel;
            if (sub.subModelGroup) sub.subModelGroup.visible = effective.subModel;
            if (Array.isArray(sub.quarks)) sub.quarks.forEach((q) => q && (q.visible = effective.subModel));
            if (sub.surfaceMesh) sub.surfaceMesh.visible = effective.surfaceMesh && effective.subModel;
            if (sub.bag) sub.bag.visible = effective.surfaceMesh && effective.subModel;
            if (sub.ghostCloud) sub.ghostCloud.visible = effective.ghostMesh && effective.subModel;
            if (sub.fluxLines) sub.fluxLines.visible = effective.ghostMesh && effective.subModel;
            if (sub.tensorLines) sub.tensorLines.visible = effective.tensors && effective.subModel;
            if (hideBase) {
                if (sub.group && !subGroupIsShared) sub.group.visible = false;
                if (sub.mesh) sub.mesh.visible = false;
                if (sub.surfaceMesh) sub.surfaceMesh.visible = false;
                if (sub.bag) sub.bag.visible = false;
                if (sub.ghostCloud) sub.ghostCloud.visible = false;
                if (sub.fluxLines) sub.fluxLines.visible = false;
                if (sub.tensorLines) sub.tensorLines.visible = false;
                if (Array.isArray(sub.quarks)) sub.quarks.forEach((q) => q && (q.visible = false));
            }
        } else if (hideBase) {
            // No legacy subatomic – hide all non‑WITIWYG children.
            for (const ch of renderGroup.children) {
                if (typeof ch?.name === 'string' && ch.name.startsWith('witiwyg-')) continue;
                ch.visible = false;
            }
        }

        // Traverse children to apply heuristic visibility based on naming/layer tags.
        renderGroup.traverse((child) => {
            if (child === renderGroup) return;
            // Override groups are always visible.
            let inWitiwyg = false;
            let anc = child;
            while (anc && anc !== renderGroup) {
                if (typeof anc.name === 'string' && anc.name.startsWith('witiwyg-')) { inWitiwyg = true; break; }
                anc = anc.parent;
            }
            if (inWitiwyg) { child.visible = true; return; }
            const layerTag = String(child.userData?.layer || '').toLowerCase();
            const name = String(child.name || '').toLowerCase();
            const match = (token) => layerTag.includes(token) || name.includes(token);
            if (match('ghost')) child.visible = effective.ghostMesh && effective.subModel && !hideBase;
            else if (match('tensor')) child.visible = effective.tensors && effective.subModel && !hideBase;
            else if (match('surface')) child.visible = effective.surfaceMesh && effective.subModel && !hideBase;
            else if (match('tether')) child.visible = effective.tethers && effective.subModel && !hideBase;
            else if (match('shell') || match('ref')) child.visible = effective.refShells;
            else if (match('submodel') || match('sub_model')) child.visible = effective.subModel && !hideBase;
            else if (hideBase && child.userData?._isBaseSubatomic) child.visible = false;
        });

        // Instanced node mesh visibility (same as original HUD code).
        if (typeof nodeMesh !== 'undefined' && nodeMesh && typeof instanceIndex === 'number' && instanceIndex >= 0 && instanceIndex < nodeMesh.count) {
            if (!effective.meshVisible) {
                if (!node._savedInstanceMatrix) {
                    node._savedInstanceMatrix = new THREE.Matrix4();
                    nodeMesh.getMatrixAt(instanceIndex, node._savedInstanceMatrix);
                }
                nodeMesh.setMatrixAt(instanceIndex, new THREE.Matrix4().makeScale(0, 0, 0));
                nodeMesh.instanceMatrix.needsUpdate = true;
            } else if (node._savedInstanceMatrix) {
                nodeMesh.setMatrixAt(instanceIndex, node._savedInstanceMatrix);
                nodeMesh.instanceMatrix.needsUpdate = true;
                delete node._savedInstanceMatrix;
            }
        }
        return effective;
    }

    /** Assign a new renderer (or reset to auto) for a node.
     * This replaces `swapNodeRendererRuntime` + `applyStagedRendererAssignment`.
     * @param {Object} node
     * @param {string} nextKey – renderer key (empty string for auto).
     * @param {Object} opts – {activeKey, skipHookEcho, stagedHooks}
     */
    assignRenderer(node, nextKey, { activeKey = null, skipHookEcho = false, stagedHooks = null } = {}) {
        if (!node) return;
        // Mirror canonical key resolution used elsewhere.
        const visibleNodes = typeof getVisibleNodes === 'function' ? getVisibleNodes() : [];
        const idx = visibleNodes.indexOf(node);
        const nodeKey = activeKey ??
            node.id ?? node.name ?? node.key ?? node.data?.id ?? (idx >= 0 ? `node-${idx}` : null) ?? null;

        // Record the runtime override (HUD updateNodes reads this each frame).
        const normalized = typeof nextKey === 'string' ? nextKey.trim() : '';
        if (normalized) node._rendererOverride = normalized; else delete node._rendererOverride;

        // Resolve (or fallback) spec and sync.
        const { spec } = this.resolveUnifiedSpec(node, idx);
        const baseGroup = this.ensureBaseGroup(node, nodeKey, node.tier === 'BULK_CORE' || node.isCore);
        this.syncWitiwygRendererForNode(nodeKey, baseGroup, node, spec, simulationTime || 0, 0.016);

        if (!skipHookEcho && stagedHooks?.onAssignRenderer) stagedHooks.onAssignRenderer(node, nodeKey, normalized);
        if (stagedHooks?.onSyncDeck) stagedHooks.onSyncDeck(node, nodeKey, 'assign-renderer');
    }

    /** Iterate over all registered WITIWYG renderers and advance animation. */
    stepAll(dt, time) {
        this.nodeWitiwygRenderers.forEach((rec) => {
            if (!rec || !rec.instance) return;
            const group = this.nodeRenderGroups.get(rec.key);
            if (group && group.visible === false) return;
            if (typeof rec.instance.stepAnimation === 'function') {
                rec.instance.stepAnimation(dt, time, rec.instance.entity);
            }
        });
    }

    /** Prune groups for nodes that are no longer present (called from HUD update loop). */
    pruneMissing(activeKeys = new Set()) {
        // Remove base groups.
        this.nodeRenderGroups.forEach((group, key) => {
            if (!activeKeys.has(key)) {
                const witiwygRec = this.nodeWitiwygRenderers.get(key);
                if (witiwygRec && typeof witiwygRec.instance?.dispose === 'function') witiwygRec.instance.dispose();
                this.nodeWitiwygRenderers.delete(key);
                if (group.parent) group.parent.remove(group);
                disposeGroupResources(group);
                this.nodeRenderGroups.delete(key);
            }
        });
        // Clean any stray WITIWYG children that survived a missing base group.
        this.nodeWitiwygRenderers.forEach((rec, key) => {
            if (!this.nodeRenderGroups.has(key)) {
                if (rec && typeof rec.instance?.dispose === 'function') rec.instance.dispose();
                this.nodeWitiwygRenderers.delete(key);
            }
        });
    }

    /** Full teardown – mirrors `disposeHUDRenderer` cleanup for the controller's resources. */
    disposeAll() {
        this.nodeWitiwygRenderers.forEach((rec) => {
            if (rec && typeof rec.instance?.dispose === 'function') rec.instance.dispose();
        });
        this.nodeWitiwygRenderers.clear();
        this.nodeRenderGroups.forEach((group) => {
            if (group.parent) group.parent.remove(group);
            disposeGroupResources(group);
        });
        this.nodeRenderGroups.clear();
    }
}

// Export a small factory for convenience when the HUD creates its scene.
export function createNodeRendererController({ scene, subatomicFactory, nodeRenderGroups, nodeWitiwygRenderers } = {}) {
    return new NodeRendererController({ scene, subatomicFactory, nodeRenderGroups, nodeWitiwygRenderers });
}

/**
 * Backwards‑compatibility shim – the original HUD code accessed the maps via
 * `window.__nodeRenderGroups` and `window.__nodeWitiwygRenderers`. After the
 * controller is instantiated, callers may still use those globals; we simply
 * keep them in sync.
 */
if (typeof window !== 'undefined') {
    window.__nodeRenderGroups = window.__nodeRenderGroups || new Map();
    window.__nodeWitiwygRenderers = window.__nodeWitiwygRenderers || new Map();
}