/**
 * deck_witiwyg_integration.js
 * Small helpers to hard-wire deck objects to WITIWYG renderer identity.
 */
import { extractRendererIdentity, buildHudPayloadNode } from '../physics/renderers/renderer_identity.js';

/**
 * Capture identity from a pantry/preset drag payload or imported node.
 * Merge into deck node.data at creation/import time.
 */
export function captureDeckNodeIdentity(source = {}) {
  const identity = extractRendererIdentity(source);
  const out = { ...identity };
  if (source.formula && !out.formula) out.formula = source.formula;
  if (source.name && !out.name) out.name = source.name;
  if (source.type && !out.type) out.type = source.type;
  if (source.color && !out.color) out.color = source.color;

  const px = source.position?.x ?? source.x;
  const py = source.position?.y ?? source.y;
  const pz = source.position?.z ?? source.z;
  if (Number.isFinite(Number(px))) out.x = Number(px);
  if (Number.isFinite(Number(py))) out.y = Number(py);
  if (Number.isFinite(Number(pz))) out.z = Number(pz);

  return out;
}

export function buildHudNodePayload(deckNode, index = 0) {
  const basePayload = buildHudPayloadNode(deckNode, index) || {};
  const meshPos = deckNode?.mesh?.position;
  const x = meshPos?.x ?? deckNode?.data?.x ?? deckNode?.x ?? basePayload.x ?? 0;
  const y = meshPos?.y ?? deckNode?.data?.y ?? deckNode?.y ?? basePayload.y ?? 0;
  const z = meshPos?.z ?? deckNode?.data?.z ?? deckNode?.z ?? basePayload.z ?? 0;

  return {
    ...basePayload,
    x,
    y,
    z,
    position: basePayload.position || { x, y, z }
  };
}
