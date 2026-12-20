/**
 * hud_witiwyg_integration.js
 * Glue for wiring WitiwygNodeRendererManager into hud_render.js.
 */
import { WitiwygNodeRendererManager } from '../physics/renderers/witiwyg_node_renderer_manager.js';

export function createWitiwygNodeManager({ scene, layerManager = null, nodeRenderGroups }) {
  const mgr = new WitiwygNodeRendererManager({ scene, layerManager, nodeRenderGroups });
  if (typeof window !== 'undefined') window.witiwygNodeManager = mgr;
  return mgr;
}

/**
 * Call this inside hud_render.js updateNodes() loop for each node.
 * Pass the computed world position and scale.
 */
export function syncWitiwygNode(manager, key, node, view = {}) {
  const globalMgr = typeof window !== 'undefined' ? window.witiwygNodeManager : null;
  const hasMgrArg = manager && typeof manager.upsertNode === 'function';
  const targetManager = hasMgrArg ? manager : globalMgr;
  if (!targetManager || typeof targetManager.upsertNode !== 'function') return null;

  // Support legacy/shorthand calls like syncWitiwygNode(node, view) if manager wasn't passed first.
  const looksLikeNode = manager && typeof manager === 'object' && !hasMgrArg && ('id' in manager || 'data' in manager || 'x' in manager);
  const resolvedNode = node ?? (looksLikeNode ? manager : null);
  const resolvedView = (looksLikeNode && !node && key && typeof key === 'object') ? key : (view || {});
  const resolvedKey =
    (typeof key === 'string' && key) ||
    resolvedNode?.id ||
    resolvedNode?.data?.id ||
    (typeof key === 'number' ? String(key) : null);

  if (!resolvedKey || !resolvedNode) return null;

  const x = Number.isFinite(resolvedView.x) ? resolvedView.x : 0;
  const y = Number.isFinite(resolvedView.y) ? resolvedView.y : 0;
  const z = Number.isFinite(resolvedView.z) ? resolvedView.z : 0;
  const scale = Number.isFinite(resolvedView.scale) && resolvedView.scale > 0 ? resolvedView.scale : 1;
  const worldScale = Number.isFinite(resolvedView.worldScale) && resolvedView.worldScale > 0 ? resolvedView.worldScale : scale;
  const dt = Number.isFinite(resolvedView.dt) && resolvedView.dt > 0 ? resolvedView.dt : 0.016;
  const time = Number.isFinite(resolvedView.time) ? resolvedView.time : 0;
  const normalizedView = { ...resolvedView, x, y, z, scale, worldScale, dt, time };
  const resolvedId = resolvedNode?.id ?? resolvedNode?.data?.id ?? resolvedKey;
  const liveEntity = {
    ...resolvedNode,
    id: resolvedId,
    position: { x, y, z },
    data: {
      ...(resolvedNode?.data || {}),
      ...resolvedNode,
      id: resolvedId,
      x,
      y,
      z,
    },
  };
  return targetManager.upsertNode(resolvedKey, liveEntity, normalizedView);
}
