/**
 * witiwyg_node_renderer_manager.js
 * Manages one WITIWYG custom renderer per committed HUD node.
 *
 * - Resolves node -> renderer via renderer_identity (hard-wired IDs + deductive fallback).
 * - Creates renderer instance (WitiwygBaseRenderer subclass) attached to a per-node THREE.Group.
 * - Updates each frame with (time, dt, liveEntity). Renderers read live props; no physics mutation.
 * - Disposes renderers/groups when nodes are removed or renderer identity changes.
 */
import * as THREE from '/js/vendor/graphics/three.js';
import { resolveRendererSpec } from './renderer_identity.js';
import { classifyPhysicalRole } from '../layer_manager.js';

export class WitiwygNodeRendererManager {
  constructor({ scene, layerManager = null, nodeRenderGroups = null } = {}) {
    this.scene = scene;
    this.layerManager = layerManager || (typeof window !== 'undefined' ? window.layerManager : null);
    // Keep a dedicated map for WITIWYG groups. Do NOT share/mutate the legacy
    // SubatomicNodeFactory nodeRenderGroups map, or the two systems will collide
    // (double-dispose, orphaned artifacts, renderers attached to wrong groups).
    this.nodeRenderGroups = (nodeRenderGroups && typeof nodeRenderGroups.set === 'function')
      ? nodeRenderGroups
      : new Map();
    this._ownsNodeRenderGroups = !nodeRenderGroups;
    this.entries = new Map(); // key -> { key, group, renderer, rendererKey, mode, layerType, unresolved }
  }

  /**
   * Create/update the renderer for a node.
   * @param {string} key stable node key
   * @param {object} entity live node/entity object (HUD node)
   * @param {object} view {x,y,z,worldScale,radius,nodeColor}
   * @returns {object|null} entry
   */
  upsertNode(key, entity, view = {}) {
    if (!key || !entity) return null;
    const spec = resolveRendererSpec(entity);
    const desiredKey = spec?.key || 'observer_unclassified';
    const existing = this.entries.get(key);

    // Replace if renderer type changed.
    if (existing && existing.rendererKey !== desiredKey) {
      this._disposeEntry(key, existing);
    }

    let entry = this.entries.get(key);
    if (!entry) {
      const group = new THREE.Group();
      group.name = `witiwyg:${desiredKey}:${key}`;
      group.userData.rendererKey = desiredKey;
      group.userData.nodeId = entity.id ?? key;
      group.userData.role = classifyPhysicalRole(entity);
      this.scene.add(group);

      let renderer = null;
      try {
        if (spec && typeof spec.Renderer === 'function') {
          renderer = new spec.Renderer(group, entity, {
            layerManager: this.layerManager,
            entityId: entity.id ?? key,
          });
        }
      } catch (err) {
        console.error('[WitiwygNodeRendererManager] Failed to construct renderer', desiredKey, err);
        renderer = null;
      }

      entry = {
        key,
        group,
        renderer,
        rendererKey: desiredKey,
        mode: spec?.mode || 'node',
        layerType: spec?.layerType || null,
        unresolved: !!spec?.unresolved,
        inferred: !!spec?.inferred,
        identity: spec?.identity || null,
      };
      this.entries.set(key, entry);
      this.nodeRenderGroups.set(key, group);

      // Lightweight diagnostic tag (non-fatal)
      if (entity && typeof entity === 'object') {
        entity._resolvedRendererKey = desiredKey;
        entity._rendererInferred = !!spec?.inferred;
        entity._rendererUnresolved = !!spec?.unresolved;
      }
      if (spec?.unresolved) {
        console.warn('[WITIWYG] Unresolved renderer, using generic observer for node:', key, spec?.identity?.name || entity?.name);
      }
    }

    // Position/scale the whole group. WITIWYG renderers author local geometry around origin.
    const { x = 0, y = 0, z = 0, worldScale = 1, radius = 5 } = view;
    entry.group.position.set(x, y, z);
    // Normalize visual scale: WITIWYG presets are authored around ~1-2 units.
    // Use node radius as anchor so they read like the "true physics" object, not a tiny dot.
    const s = Math.max(0.5, (radius || 5) * 0.35) * (worldScale || 1);
    entry.group.scale.setScalar(s);
    entry.group.visible = view.visible !== false;

    // Drive renderer with live entity. Base class expects (time, dt, entity).
    if (entry.renderer && typeof entry.renderer.update === 'function') {
      try {
        entry.renderer.update(view.time ?? 0, view.dt ?? 0.016, entity);
      } catch (err) {
        // Keep simulation running; log once per renderer key.
        if (!entry._updateErrorLogged) {
          console.error('[WITIWYG] renderer update failed for', entry.rendererKey, key, err);
          entry._updateErrorLogged = true;
        }
      }
    }

    // Optional: keep node color in sync for selection/palette consumers.
    entry.lastNodeColor = view.nodeColor || null;
    return entry;
  }

  getEntry(key) {
    return this.entries.get(key) || null;
  }

  hasCustomRenderer(key) {
    const e = this.entries.get(key);
    // Any mounted WITIWYG renderer (including the observer fallback) owns the
    // node's visual. Returning true here prevents the legacy Subatomic factory
    // from double-rendering on top of it.
    return !!(e && e.renderer);
  }

  /**
   * Dispose renderers not present in active key set.
   */
  disposeMissing(activeKeys) {
    for (const [key, entry] of this.entries.entries()) {
      if (!activeKeys.has(key)) {
        this._disposeEntry(key, entry);
      }
    }
  }

  disposeAll() {
    for (const [key, entry] of this.entries.entries()) {
      this._disposeEntry(key, entry);
    }
    this.entries.clear();
  }

  _disposeEntry(key, entry) {
    try {
      if (entry.renderer && typeof entry.renderer.dispose === 'function') {
        entry.renderer.dispose();
      }
    } catch (err) {
      console.warn('[WITIWYG] renderer dispose error', key, err);
    }

    if (entry.group) {
      if (entry.group.parent) entry.group.parent.remove(entry.group);
      // Defensive geometry/material disposal for any leftover children.
      entry.group.traverse((child) => {
        if (child.geometry && typeof child.geometry.dispose === 'function') child.geometry.dispose();
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (m && typeof m.dispose === 'function') m.dispose();
          }
        }
      });
    }

    this.entries.delete(key);
    if (this.nodeRenderGroups.get(key) === entry.group) {
      this.nodeRenderGroups.delete(key);
    }
  }
}
