/**
 * sessionPropertyStore.js
 * Session-scoped property ledger and checkpoint history for Freestyle Deck models.
 * Cleanses temporary session state on COMMIT, CLEAR DECK, or new model import.
 */
export class SessionPropertyStore {
  constructor() {
    this.reset('initial_session');
  }

  reset(sourceModelName = null) {
    this.sessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.sourceModelName = sourceModelName;
    this.baseVersion = 'v2.5';
    this.createdAt = new Date().toISOString();
    this.updatedAt = this.createdAt;

    this.nodesById = new Map();
    this.connections = [];
    this.boundaryState = {
      adsCft: {
        minimalSurfaceRadius: 1.5,
        entanglementWedgeActive: true,
        conformalDimension: 2.0,
        bulkCutoff: 0.01,
        dictionaryScheme: 'HRT',
        complexityScaling: 1.0,
      },
      constraints: {},
      telemetry: {},
      simulation: {},
      subsystems: [],
    };

    this.checkpoints = [];
    this.cursor = -1;
  }

  _cloneSnapshot(label = 'snapshot') {
    const nodes = {};
    for (const [id, entry] of this.nodesById.entries()) {
      nodes[id] = structuredClone(entry);
    }
    return {
      index: this.checkpoints.length,
      label,
      timestamp: new Date().toISOString(),
      nodesById: nodes,
      connections: structuredClone(this.connections),
      boundaryState: structuredClone(this.boundaryState),
    };
  }

  _restoreSnapshot(snap) {
    if (!snap) return false;
    this.nodesById = new Map(Object.entries(structuredClone(snap.nodesById || {})));
    this.connections = structuredClone(snap.connections || []);
    this.boundaryState = structuredClone(snap.boundaryState || this.boundaryState);
    this.updatedAt = new Date().toISOString();
    return true;
  }

  upsertNode(nodeInput, origin = 'manual') {
    if (!nodeInput) return null;
    const id = String(nodeInput.id ?? nodeInput.nodeId ?? '').trim();
    if (!id) return null;

    const prev = this.nodesById.get(id) || {};
    const posSrc = nodeInput.position || nodeInput;
    const x = Number(posSrc.x ?? prev.position?.x ?? 0);
    const y = Number(posSrc.y ?? prev.position?.y ?? 0);
    const z = Number(posSrc.z ?? prev.position?.z ?? 0);

    const record = {
      id,
      name: nodeInput.name ?? nodeInput.label ?? prev.name ?? id,
      label: nodeInput.label ?? nodeInput.name ?? prev.label ?? id,
      type: nodeInput.type ?? prev.type ?? 'TOPOLOGY',
      formula: nodeInput.formula ?? prev.formula ?? '',
      epistemicStatus: nodeInput.epistemicStatus ?? prev.epistemicStatus ?? null,
      caution: nodeInput.caution ?? prev.caution ?? null,
      position: {
        x: Number.isFinite(x) ? x : 0,
        y: Number.isFinite(y) ? y : 0,
        z: Number.isFinite(z) ? z : 0,
      },
      scale: nodeInput.scale ?? prev.scale ?? { x: 1, y: 1, z: 1 },
      evaluatorParams: {
        ...(prev.evaluatorParams || {}),
        ...(nodeInput.evaluatorParams || {}),
      },
      computedMetric:
        nodeInput.computedMetric !== undefined ? nodeInput.computedMetric : (prev.computedMetric ?? null),
      metadata: {
        ...(prev.metadata || {}),
        ...(nodeInput.metadata || {}),
        ...(nodeInput.quantum ? { quantum: nodeInput.quantum } : {}),
        ...(nodeInput.extensions ? { extensions: nodeInput.extensions } : {}),
      },
      origin: nodeInput.origin ?? prev.origin ?? origin,
      updatedAt: new Date().toISOString(),
    };

    this.nodesById.set(id, record);
    this.updatedAt = record.updatedAt;
    return record;
  }

  patchNodeProperties(nodeId, patch = {}) {
    const existing = this.nodesById.get(String(nodeId));
    if (!existing) return null;
    return this.upsertNode({ ...existing, ...patch, id: existing.id }, existing.origin);
  }

  removeNode(nodeId) {
    const key = String(nodeId);
    const deleted = this.nodesById.delete(key);
    if (deleted) {
      this.connections = this.connections.filter(
        (c) => String(c.source) !== key && String(c.target) !== key
      );
      this.updatedAt = new Date().toISOString();
    }
    return deleted;
  }

  setConnections(connList = []) {
    const seen = new Set();
    const normalized = [];
    (connList || []).forEach((c, idx) => {
      if (!c) return;
      const source = String(typeof c.source === 'object' ? (c.source.id ?? c.source.name ?? '') : (c.source ?? ''));
      const target = String(typeof c.target === 'object' ? (c.target.id ?? c.target.name ?? '') : (c.target ?? ''));
      if (!source || !target || source === target) return;
      const key = `${source}->${target}:${c.interaction || c.label || ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      normalized.push({
        id: c.id || `edge_${idx}`,
        source,
        target,
        weight: c.weight ?? 1.0,
        phase: c.phase ?? 0.0,
        interaction: c.interaction ?? c.type ?? 'tether',
        label: c.label ?? 'Tether',
        origin: c.origin ?? 'deck',
      });
    });
    this.connections = normalized;
    this.updatedAt = new Date().toISOString();
  }

  setBoundaryState(consoleState = {}, subsystems = null) {
    if (consoleState.adsCft) {
      this.boundaryState.adsCft = {
        ...this.boundaryState.adsCft,
        ...structuredClone(consoleState.adsCft),
      };
    }
    if (consoleState.constraints) {
      this.boundaryState.constraints = structuredClone(consoleState.constraints);
    }
    if (consoleState.telemetry) {
      this.boundaryState.telemetry = structuredClone(consoleState.telemetry);
    }
    if (consoleState.simulation) {
      this.boundaryState.simulation = structuredClone(consoleState.simulation);
    }
    if (Array.isArray(subsystems)) {
      this.boundaryState.subsystems = structuredClone(subsystems);
    }
    this.updatedAt = new Date().toISOString();
  }

  syncFromViewport(deckViewPort, consoleManager = null) {
    if (!deckViewPort) return;
    const nextMap = new Map();
    (deckViewPort.nodes || []).forEach((n, idx) => {
      const d = n.data || {};
      const id = String(d.id || `N-${String(idx + 1).padStart(3, '0')}`);
      const pos = n.mesh?.position || d.position || {};
      const scl = n.mesh?.scale || d.scale || { x: 1, y: 1, z: 1 };
      const prev = this.nodesById.get(id);
      nextMap.set(id, {
        ...(prev || {}),
        id,
        name: d.name || d.label || prev?.name || id,
        label: d.label || d.name || prev?.label || id,
        type: d.type || prev?.type || 'TOPOLOGY',
        formula: d.formula ?? prev?.formula ?? '',
        epistemicStatus: d.epistemicStatus ?? prev?.epistemicStatus ?? null,
        caution: d.caution ?? prev?.caution ?? null,
        position: {
          x: Number(pos.x ?? d.x ?? 0),
          y: Number(pos.y ?? d.y ?? 0),
          z: Number(pos.z ?? d.z ?? 0),
        },
        scale: {
          x: Number(scl.x ?? 1),
          y: Number(scl.y ?? 1),
          z: Number(scl.z ?? 1),
        },
        evaluatorParams: {
          ...(prev?.evaluatorParams || {}),
          ...(d.evaluatorParams || {}),
        },
        computedMetric: d.computedMetric !== undefined ? d.computedMetric : (prev?.computedMetric ?? null),
        metadata: {
          ...(prev?.metadata || {}),
          ...(d.attrs ? { attrs: d.attrs } : {}),
          ...(d.quantum ? { quantum: d.quantum } : {}),
          ...(d.extensions ? { extensions: d.extensions } : {}),
        },
        origin: d.origin || prev?.origin || 'deck',
        updatedAt: new Date().toISOString(),
      });
    });

    this.nodesById = nextMap;
    this.setConnections(
      (deckViewPort.connections || []).map((c, idx) => ({
        id: c.id || `edge_${idx}`,
        source: c.nodeA?.data?.id || c.nodeA?.id || c.source,
        target: c.nodeB?.data?.id || c.nodeB?.id || c.target,
        weight: c.weight ?? 1.0,
        phase: c.phase ?? 0.0,
        interaction: c.interaction ?? 'tether',
        label: c.label ?? 'Tether',
      }))
    );

    if (consoleManager?.state) {
      this.setBoundaryState(consoleManager.state);
    }
  }

  recordCheckpoint(label = 'edit', deckViewPort = null, consoleManager = null) {
    if (deckViewPort) {
      this.syncFromViewport(deckViewPort, consoleManager);
    }
    // Overwrite future checkpoints if user stepped back and branched with a new edit
    if (this.cursor >= 0 && this.cursor < this.checkpoints.length - 1) {
      this.checkpoints = this.checkpoints.slice(0, this.cursor + 1);
    }
    const snap = this._cloneSnapshot(label);
    this.checkpoints.push(snap);
    this.cursor = this.checkpoints.length - 1;
    return snap;
  }

  stepBack() {
    if (this.cursor <= 0 || this.checkpoints.length === 0) return null;
    this.cursor -= 1;
    const snap = this.checkpoints[this.cursor];
    this._restoreSnapshot(snap);
    return snap;
  }

  stepForward() {
    if (this.cursor < 0 || this.cursor >= this.checkpoints.length - 1) return null;
    this.cursor += 1;
    const snap = this.checkpoints[this.cursor];
    this._restoreSnapshot(snap);
    return snap;
  }

  getSnapshot() {
    return {
      sessionId: this.sessionId,
      sourceModelName: this.sourceModelName,
      version: this.baseVersion,
      timestamp: new Date().toISOString(),
      checkpointIndex: this.cursor,
      checkpointCount: this.checkpoints.length,
      nodes: Array.from(this.nodesById.values()).map((n) => structuredClone(n)),
      connections: structuredClone(this.connections),
      boundaryState: structuredClone(this.boundaryState),
    };
  }
}

window.sessionPropertyStore = window.sessionPropertyStore || new SessionPropertyStore();