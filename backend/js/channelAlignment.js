/**
 * backend/js/channelAlignment.js
 * Stage 4 Channel Projection & Provenance Alignment Layer for HUD and CH-01..CH-05.
 * Ensures all viewers consume self-describing canonical projections without
 * freeze guards, hardcoded scale hacks, or synthetic fallback values.
 */

export const VALID_PROVENANCE = new Set([
  "exact",
  "derived",
  "reduced_order",
  "unpopulated",
  "degenerate",
]);

export const PROVENANCE_TIERS = new Set([
  "exact",
  "derived",
  "reduced_order",
  "visual",
  "degenerate",
  "unpopulated",
]);

export function normalizeProvenance(rawProv, fallbackNotes = "") {
  const rawObj = rawProv && typeof rawProv === "object" ? rawProv : null;
  const rawStatus = typeof rawProv === "string"
    ? rawProv
    : (typeof rawObj?.status === "string" ? rawObj.status : "");
  const normalized = rawStatus.trim().toLowerCase().replace(/\s+/g, "_");

  let status = "unpopulated";
  let tier = "unpopulated";

  if (!normalized || normalized === "unpopulated" || normalized === "no_data") {
    status = normalized === "no_data" ? "no_data" : "unpopulated";
    tier = "unpopulated";
  } else if (normalized === "exact") {
    status = "exact";
    tier = "exact";
  } else if (normalized === "derived") {
    status = "derived";
    tier = "derived";
  } else if (normalized === "reduced_order" || normalized === "approximate" || normalized === "approx") {
    status = "reduced_order";
    tier = "reduced_order";
  } else if (
    normalized === "visual_only" ||
    normalized === "visual_amplitude" ||
    normalized === "visual" ||
    normalized === "heuristic"
  ) {
    status = normalized;
    tier = "visual";
  } else if (normalized === "degenerate") {
    status = "degenerate";
    tier = "degenerate";
  } else {
    status = normalized;
    tier = "unpopulated";
  }

  return {
    ...(rawObj || {}),
    status,
    tier,
    missing_inputs: Array.isArray(rawObj?.missing_inputs) ? rawObj.missing_inputs : [],
    notes: rawObj?.notes ?? fallbackNotes,
  };
}

export function formatObservableValue(val, provenance, { decimals = 4, unit = "" } = {}) {
  const normProv = normalizeProvenance(provenance);
  const status = normProv.status;
  const tier = normProv.tier;
  const isVisual = tier === "visual";

  if (status === "unpopulated" || status === "no_data") {
    return {
      display: status === "no_data" ? "NO DATA" : "UNPOPULATED",
      status,
      tier,
      isVisual: false,
      isNumeric: false,
      missingInputs: normProv.missing_inputs || [],
    };
  }
  if (status === "degenerate") {
    return {
      display: "DEGENERATE",
      status,
      tier,
      isVisual: false,
      isNumeric: false,
      notes: normProv.notes || "",
    };
  }
  if (typeof val !== "number" || !Number.isFinite(val)) {
    return {
      display: "UNPOPULATED",
      status: "unpopulated",
      tier: "unpopulated",
      isVisual: false,
      isNumeric: false,
    };
  }
  const formatted = `${val.toFixed(decimals)}${unit ? ` ${unit}` : ""}`;
  return {
    display: formatted,
    status,
    tier,
    isVisual,
    isNumeric: true,
    numericValue: val,
  };
}

export function extractNodeCoords(node) {
  if (!node || typeof node !== "object") return [0, 0, 0];
  if (Array.isArray(node.position) && node.position.length >= 3) {
    return [
      Number.isFinite(node.position[0]) ? node.position[0] : 0,
      Number.isFinite(node.position[1]) ? node.position[1] : 0,
      Number.isFinite(node.position[2]) ? node.position[2] : 0,
    ];
  }
  return [
    Number.isFinite(node.x) ? node.x : 0,
    Number.isFinite(node.y) ? node.y : 0,
    Number.isFinite(node.z) ? node.z : 0,
  ];
}

export class ChannelAlignmentRegistry {
  constructor(streamClient) {
    this.streamClient = streamClient;
    this.handlers = new Map();
    this._unsub = null;

    if (this.streamClient && typeof this.streamClient.on === "function") {
      this._unsub = this.streamClient.on("*", (frame) => {
        this.dispatchFrame(frame);
      });
    }
  }

  registerViewer(channelId, updateFn) {
    if (!channelId || typeof updateFn !== "function") return () => {};
    if (!this.handlers.has(channelId)) {
      this.handlers.set(channelId, new Set());
    }
    this.handlers.get(channelId).add(updateFn);

    const current = this.streamClient?.latestFrame;
    if (current) {
      updateFn(this.buildChannelViewModel(current, channelId), current);
    }

    return () => {
      const set = this.handlers.get(channelId);
      if (set) set.delete(updateFn);
    };
  }

  buildChannelViewModel(frame, channelId) {
    const projections = frame?.projections || {};
    const projection = projections[channelId] || null;
    const observables = frame?.observables || projections?.HUD?.observables || {};

    const normalizedObservables = {
      ...observables,
      ...(observables?.momentum_provenance !== undefined
        ? { momentum_provenance: normalizeProvenance(observables.momentum_provenance) }
        : {}),
    };
    const normalizedProjection = projection && typeof projection === "object" && projection.provenance !== undefined
      ? { ...projection, provenance: normalizeProvenance(projection.provenance) }
      : projection;

    return {
      schemaVersion: frame?.schema_version,
      frameContractVersion: frame?.frame_contract_version,
      channel: channelId,
      seq: frame?.seq ?? 0,
      step: frame?.step ?? 0,
      timestamp: frame?.timestamp ?? 0,
      mode: frame?.mode || "live",
      modelId: frame?.model_id || "unknown",
      title: frame?.title || "",
      referenceFrame: frame?.reference_frame || "lab_inertial",
      units: frame?.units || {},
      domainBounds: frame?.domain_bounds || { x: [-10, 10], y: [-10, 10], z: [-10, 10] },
      observables: normalizedObservables,
      projection: normalizedProjection,
    };
  }

  dispatchFrame(frame) {
    if (!frame || typeof frame !== "object") return;
    for (const [channelId, callbacks] of this.handlers.entries()) {
      const vm = this.buildChannelViewModel(frame, channelId);
      for (const cb of callbacks) {
        cb(vm, frame);
      }
    }
  }

  destroy() {
    if (typeof this._unsub === "function") {
      this._unsub();
      this._unsub = null;
    }
    this.handlers.clear();
  }
}