/**
 * WITIWYG Layer Manager (LayerArbiter)
 * Governs additive visual/attribute layers on host entities without mutating
 * physical coordinates outside window.hudPhysicsStep(), without creating
 * "Frankenstein" physical combinations, and without altering JSON/CSV/DOT exports.
 */

export const LAYER_DECISIONS = Object.freeze({
    ALLOWED_NEW: 'ALLOWED_NEW',
    MERGED_EXISTING: 'MERGED_EXISTING',
    DENIED_INCOMPATIBLE: 'DENIED_INCOMPATIBLE',
    DENIED_DUPLICATE_SLOT: 'DENIED_DUPLICATE_SLOT',
    DENIED_SELF_TETHER: 'DENIED_SELF_TETHER',
    RELEASED_DISPOSED: 'RELEASED_DISPOSED',
});

export const LAYER_TYPES = Object.freeze({
    PROBABILITY_CLOUD: 'probability_cloud',
    TENSION_FILAMENTS: 'tension_filaments',
    ENTANGLEMENT_RINGS: 'entanglement_rings',
    CURVATURE_WELL: 'curvature_well',
    THERMAL_BATH: 'thermal_bath',
    OBSERVER_MARKER: 'observer_marker',
});

const ROLE_COMPATIBILITY = Object.freeze({
    [LAYER_TYPES.PROBABILITY_CLOUD]: new Set(['particle', 'field']),
    [LAYER_TYPES.TENSION_FILAMENTS]: new Set(['particle', 'field']),
    [LAYER_TYPES.ENTANGLEMENT_RINGS]: new Set(['particle', 'field']),
    [LAYER_TYPES.CURVATURE_WELL]: new Set(['particle', 'field']),
    [LAYER_TYPES.THERMAL_BATH]: new Set(['particle', 'field', 'boundary']),
    [LAYER_TYPES.OBSERVER_MARKER]: new Set(['unclassified']),
});

export function classifyPhysicalRole(entity = {}) {
    const raw = entity.raw || entity.data || entity || {};
    const tier = String(raw.tier || '').toUpperCase();
    const type = String(raw.type || '').toUpperCase();
    const name = String(raw.name || raw.label || '').toLowerCase();

    const isBoundaryFrame =
        tier === 'BOUNDARY' ||
        type === 'BOUNDARY' ||
        ['open', 'spheroid', 'cubed', 'toroidal', 'hyperbolic'].some((k) => name.includes(k));
    if (isBoundaryFrame) return 'boundary';

    const hasMassOrCore =
        (typeof raw.mass === 'number' && Number.isFinite(raw.mass) && raw.mass > 0) ||
        Boolean(raw.isCore) ||
        type === 'METRIC' ||
        type === 'TOPOLOGY';
    const hasCouplingOrQuantum =
        raw.tension !== undefined ||
        raw.coupling !== undefined ||
        raw.qe !== undefined ||
        raw.S_ee !== undefined;

    if (hasMassOrCore || hasCouplingOrQuantum) return 'particle';

    const hasFieldTraits =
        raw.em !== undefined ||
        raw.charge !== undefined ||
        raw.phase !== undefined ||
        raw.omega !== undefined ||
        raw.thermal !== undefined ||
        raw.noise !== undefined ||
        raw.vacuum !== undefined ||
        type === 'FIELD' ||
        type === 'POTENTIAL';
    if (hasFieldTraits) return 'field';

    return 'unclassified';
}

export class LayerManager {
    constructor(options = {}) {
        this.listenersByEntity = new Map(); // entityId -> Set<fn(entity, eventName)>
        this.layersByHost = new Map();      // hostId -> Map<layerType, record>
        this.decisionLog = [];
        this.maxLogSize = options.maxLogSize || 200;
    }

    subscribe(entityId, callback) {
        if (!entityId || typeof callback !== 'function') return () => {};
        const key = String(entityId);
        if (!this.listenersByEntity.has(key)) {
            this.listenersByEntity.set(key, new Set());
        }
        const set = this.listenersByEntity.get(key);
        set.add(callback);
        return () => {
            set.delete(callback);
            if (set.size === 0) {
                this.listenersByEntity.delete(key);
            }
        };
    }

    notifyEntityChange(entityId, entityState, eventName = 'update') {
        if (!entityId) return;
        const key = String(entityId);
        const set = this.listenersByEntity.get(key);
        if (set) {
            for (const cb of set) {
                cb(entityState, eventName);
            }
        }
        // Also propagate when a source/tether entity updates so dependent host layers mirror it
        for (const [, hostLayers] of this.layersByHost.entries()) {
            for (const record of hostLayers.values()) {
                if (record.contributors.has(key)) {
                    record.contributors.set(key, {
                        ...(record.contributors.get(key) || {}),
                        ...entityState,
                    });
                    this._recomputeAggregatedState(record);
                    if (record.renderer && typeof record.renderer.update === 'function') {
                        record.renderer.update(0, 0.016, record.aggregatedEntity);
                    }
                }
            }
        }
    }

    _recordDecision(hostId, layerType, sourceId, decision, reason) {
        const entry = {
            timestamp: Date.now(),
            hostId: String(hostId),
            layerType,
            sourceId: sourceId != null ? String(sourceId) : null,
            decision,
            reason,
        };
        this.decisionLog.push(entry);
        if (this.decisionLog.length > this.maxLogSize) {
            this.decisionLog.shift();
        }
        return entry;
    }

    _recomputeAggregatedState(record) {
        const host = record.hostEntity || {};
        const rawHost = host.raw || host.data || host || {};
        const contribs = Array.from(record.contributors.values());

        let chargeSum = typeof rawHost.charge === 'number' ? rawHost.charge : 0;
        let emSum = typeof rawHost.em === 'number' ? rawHost.em : 0;
        let energySqSum = typeof rawHost.energy === 'number' ? rawHost.energy ** 2 : 0;
        let maxTension = Math.abs(Number(rawHost.tension ?? rawHost.coupling ?? 0)) || 0;
        let maxQe = Math.abs(Number(rawHost.qe ?? rawHost.S_ee ?? 0)) || 0;
        let phaseVal = Number(rawHost.phase ?? 0) || 0;

        for (const c of contribs) {
            const cRaw = c.raw || c.data || c || {};
            if (typeof cRaw.charge === 'number') chargeSum += cRaw.charge;
            if (typeof cRaw.em === 'number') emSum += cRaw.em;
            if (typeof cRaw.energy === 'number') energySqSum += cRaw.energy ** 2;
            const t = Math.abs(Number(cRaw.tension ?? cRaw.coupling ?? 0)) || 0;
            if (t > maxTension) maxTension = t;
            const q = Math.abs(Number(cRaw.qe ?? cRaw.S_ee ?? 0)) || 0;
            if (q > maxQe) maxQe = q;
            if (typeof cRaw.phase === 'number') phaseVal = cRaw.phase;
        }

        const effectiveEnergy = Math.min(8.0, Math.sqrt(Math.max(0.25, energySqSum)));
        const effectiveCharge = Math.max(-5, Math.min(5, chargeSum || emSum));

        record.aggregatedEntity = {
            ...host,
            charge: effectiveCharge,
            em: emSum || effectiveCharge,
            energy: effectiveEnergy,
            tension: maxTension,
            qe: maxQe || 1.0,
            phase: phaseVal,
            contributorCount: contribs.length,
            raw: {
                ...rawHost,
                charge: effectiveCharge,
                em: emSum || effectiveCharge,
                energy: effectiveEnergy,
                tension: maxTension,
                qe: maxQe || 1.0,
                phase: phaseVal,
            },
        };
    }

    attachLayer({ hostEntity, layerType, sourceEntity = null, createRendererFn = null }) {
        const hostId = String(hostEntity?.id ?? hostEntity?.data?.id ?? '');
        const sourceId = sourceEntity ? String(sourceEntity.id ?? sourceEntity.data?.id ?? '') : null;

        if (!hostId) {
            return { allowed: false, decision: LAYER_DECISIONS.DENIED_INCOMPATIBLE, reason: 'Missing host identifier' };
        }

        if (sourceId && sourceId === hostId) {
            const entry = this._recordDecision(hostId, layerType, sourceId, LAYER_DECISIONS.DENIED_SELF_TETHER, 'Self-tether blocked');
            return { allowed: false, ...entry };
        }

        const role = classifyPhysicalRole(hostEntity);
        const allowedRoles = ROLE_COMPATIBILITY[layerType];
        if (!allowedRoles || !allowedRoles.has(role)) {
            const reason = `Role "${role}" cannot accept layer "${layerType}" (compatibility guardrail)`;
            const entry = this._recordDecision(hostId, layerType, sourceId, LAYER_DECISIONS.DENIED_INCOMPATIBLE, reason);
            return { allowed: false, ...entry };
        }

        if (!this.layersByHost.has(hostId)) {
            this.layersByHost.set(hostId, new Map());
        }
        const hostMap = this.layersByHost.get(hostId);
        const existing = hostMap.get(layerType);

        if (existing) {
            if (sourceId) {
                existing.contributors.set(sourceId, sourceEntity);
            }
            existing.hostEntity = hostEntity;
            this._recomputeAggregatedState(existing);
            if (existing.renderer && typeof existing.renderer.update === 'function') {
                existing.renderer.update(0, 0.016, existing.aggregatedEntity);
            }
            const entry = this._recordDecision(
                hostId,
                layerType,
                sourceId,
                LAYER_DECISIONS.MERGED_EXISTING,
                `Aggregated into existing ${layerType} layer (${existing.contributors.size} active contributor(s))`
            );
            return { allowed: true, record: existing, ...entry };
        }

        const record = {
            hostId,
            layerType,
            hostEntity,
            contributors: new Map(),
            renderer: null,
            aggregatedEntity: null,
            lastDecision: null,
        };
        if (sourceId) {
            record.contributors.set(sourceId, sourceEntity);
        }
        this._recomputeAggregatedState(record);

        if (typeof createRendererFn === 'function') {
            record.renderer = createRendererFn(record.aggregatedEntity);
        }

        hostMap.set(layerType, record);
        const entry = this._recordDecision(
            hostId,
            layerType,
            sourceId,
            LAYER_DECISIONS.ALLOWED_NEW,
            `Created singleton ${layerType} layer on ${role} host`
        );
        record.lastDecision = entry;
        return { allowed: true, record, ...entry };
    }

    detachContributor(hostId, layerType, sourceId) {
        const hostMap = this.layersByHost.get(String(hostId));
        if (!hostMap) return false;
        const record = hostMap.get(layerType);
        if (!record) return false;

        record.contributors.delete(String(sourceId));
        if (record.contributors.size > 0) {
            this._recomputeAggregatedState(record);
            if (record.renderer && typeof record.renderer.update === 'function') {
                record.renderer.update(0, 0.016, record.aggregatedEntity);
            }
            return true;
        }

        return this.disposeLayer(hostId, layerType);
    }

    disposeLayer(hostId, layerType) {
        const hKey = String(hostId);
        const hostMap = this.layersByHost.get(hKey);
        if (!hostMap) return false;
        const record = hostMap.get(layerType);
        if (!record) return false;

        if (record.renderer && typeof record.renderer.dispose === 'function') {
            record.renderer.dispose();
        }
        hostMap.delete(layerType);
        if (hostMap.size === 0) {
            this.layersByHost.delete(hKey);
        }
        this._recordDecision(hKey, layerType, null, LAYER_DECISIONS.RELEASED_DISPOSED, `Disposed ${layerType} layer`);
        return true;
    }

    disposeAllLayers() {
        for (const hostId of Array.from(this.layersByHost.keys())) {
            const hostMap = this.layersByHost.get(hostId);
            if (!hostMap) continue;
            for (const layerType of Array.from(hostMap.keys())) {
                this.disposeLayer(hostId, layerType);
            }
        }
    }

    getHostLayersSummary(hostId) {
        const hostMap = this.layersByHost.get(String(hostId));
        if (!hostMap) return [];
        return Array.from(hostMap.entries()).map(([layerType, rec]) => ({
            layerType,
            contributorIds: Array.from(rec.contributors.keys()),
            lastDecision: rec.lastDecision,
        }));
    }
}