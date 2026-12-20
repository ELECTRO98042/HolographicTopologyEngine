import * as THREE from '/js/vendor/graphics/three.js';

/**
 * Reads a live property from entity, entity.raw, or entity.data without caching stale values.
 */
export function readLiveProp(entity, keys, fallback = undefined) {
    if (!entity) return fallback;
    const sources = [entity.raw, entity.data, entity.extensions, entity.quantum, entity];
    for (const k of keys) {
        for (const src of sources) {
            if (src && typeof src === 'object' && src[k] !== undefined && src[k] !== null) {
                return src[k];
            }
        }
    }
    return fallback;
}

export function readLiveNumber(entity, keys, fallback = 0) {
    const val = readLiveProp(entity, keys, fallback);
    const num = Number(val);
    return Number.isFinite(num) ? num : fallback;
}

/**
 * Shared WITIWYG Base Renderer
 * - Mirrors live entity properties in real time via LayerManager listener or direct sync.
 * - Accumulates animations via pipeline dt (never raw frame counts or detached loops).
 * - Never mutates physical coordinates (x, y, z, vx, vy, vz).
 * - Tracks geometries and materials for deterministic dispose().
 */
export class WitiwygBaseRenderer {
    constructor(group, entity, options = {}) {
        this.group = group;
        this.entity = entity || {};
        this.layerManager = options.layerManager || window.layerManager || null;
        this.entityId =
            options.entityId ??
            this.entity?.id ??
            this.entity?.data?.id ??
            this.entity?.raw?.id ??
            null;

        this.phaseAcc = readLiveNumber(this.entity, ['phase'], 0);
        this._ownedObjects = [];
        this._ownedGeometries = [];
        this._ownedMaterials = [];
        this._unsubscribe = null;

        this.initLayers();
        this.applyLiveProperties(this.entity);
        this._bindLiveListener();
    }

    _bindLiveListener() {
        if (this.layerManager && typeof this.layerManager.subscribe === 'function' && this.entityId != null) {
            this._unsubscribe = this.layerManager.subscribe(this.entityId, (nextEntity) => {
                if (nextEntity) {
                    this.entity = nextEntity;
                }
                this.applyLiveProperties(this.entity);
            });
        }
    }

    trackMesh(mesh) {
        if (!mesh) return mesh;
        this._ownedObjects.push(mesh);
        if (mesh.geometry) this._ownedGeometries.push(mesh.geometry);
        if (mesh.material) {
            if (Array.isArray(mesh.material)) {
                this._ownedMaterials.push(...mesh.material);
            } else {
                this._ownedMaterials.push(mesh.material);
            }
        }
        return mesh;
    }

    trackResource(geometry, material) {
        if (geometry) this._ownedGeometries.push(geometry);
        if (material) {
            if (Array.isArray(material)) {
                this._ownedMaterials.push(...material);
            } else {
                this._ownedMaterials.push(material);
            }
        }
    }

    initLayers() {
        // Override in subclasses
    }

    applyLiveProperties(entity) {
        // Override in subclasses to mirror live entity properties
    }

    stepAnimation(stepDt, time, entity) {
        // Override in subclasses using stepDt (never raw frame counts)
    }

    update(time, dt, entity) {
        if (entity) {
            this.entity = entity;
        }
        const stepDt = Math.max(0, Number.isFinite(dt) ? dt : 0.016);
        this.applyLiveProperties(this.entity);
        this.stepAnimation(stepDt, time ?? 0, this.entity);
    }

    dispose() {
        if (typeof this._unsubscribe === 'function') {
            this._unsubscribe();
            this._unsubscribe = null;
        }
        for (const obj of this._ownedObjects) {
            if (obj && obj.parent) {
                obj.parent.remove(obj);
            } else if (obj && this.group) {
                this.group.remove(obj);
            }
        }
        const uniqueGeos = new Set(this._ownedGeometries);
        for (const geo of uniqueGeos) {
            if (geo && typeof geo.dispose === 'function') geo.dispose();
        }
        const uniqueMats = new Set(this._ownedMaterials);
        for (const mat of uniqueMats) {
            if (mat && typeof mat.dispose === 'function') mat.dispose();
        }
        this._ownedObjects = [];
        this._ownedGeometries = [];
        this._ownedMaterials = [];
    }
}