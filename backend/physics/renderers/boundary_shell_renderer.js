import * as THREE from '/js/vendor/graphics/three.js';

function readLiveProp(entity, keys, fallback = undefined) {
    if (!entity) return fallback;
    for (const k of keys) {
        if (entity.raw && entity.raw[k] !== undefined) return entity.raw[k];
        if (entity.data && entity.data[k] !== undefined) return entity.data[k];
        if (entity[k] !== undefined) return entity[k];
    }
    return fallback;
}

export class BoundaryShellRenderer {
    constructor(group, entity, options = {}) {
        this.group = group;
        this.entity = entity;
        this.layerManager = options.layerManager || null;
        this.entityId = options.entityId ?? entity?.id ?? entity?.data?.id ?? null;
        this.initLayers();
        this._bindLiveListener();
    }

    _bindLiveListener() {
        if (this.layerManager && this.entityId != null) {
            this._unsubscribe = this.layerManager.subscribe(this.entityId, (nextEntity) => {
                this.entity = nextEntity;
                this._applyLiveProperties(this.entity);
            });
        }
    }

    initLayers() {
        const baseRadius = Math.max(10, Number(readLiveProp(this.entity, ['radius', 'extent'], 240)) || 240);
        const worldScale = Math.max(0.05, Number(readLiveProp(this.entity, ['worldScale', 'currentScale'], 1.0)) || 1.0);
        this._baseRadius = baseRadius * worldScale;

        const geo = new THREE.IcosahedronGeometry(this._baseRadius, 2);
        this.shellMat = new THREE.MeshBasicMaterial({
            color: 0x3b82f6,
            wireframe: true,
            transparent: true,
            opacity: 0.1,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.shellMesh = new THREE.Mesh(geo, this.shellMat);
        this.group.add(this.shellMesh);

        const glowGeo = new THREE.SphereGeometry(this._baseRadius * 1.02, 32, 16);
        this.glowMat = new THREE.MeshBasicMaterial({
            color: 0x00f0ff,
            transparent: true,
            opacity: 0.05,
            side: THREE.BackSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.glowMesh = new THREE.Mesh(glowGeo, this.glowMat);
        this.group.add(this.glowMesh);
    }

    _applyLiveProperties(entity) {
        const rawR = Math.max(10, Number(readLiveProp(entity, ['radius', 'extent'], 240)) || 240);
        const wScale = Math.max(0.05, Number(readLiveProp(entity, ['worldScale', 'currentScale'], 1.0)) || 1.0);
        const targetR = rawR * wScale;
        const factor = targetR / Math.max(1, this._baseRadius || 240);
        this.shellMesh.scale.setScalar(factor);
        this.glowMesh.scale.setScalar(factor);
    }

    update(time, dt, entity) {
        this.entity = entity || this.entity;
        const stepDt = Math.max(0, dt ?? 0.016);
        this._applyLiveProperties(this.entity);

        this.shellMesh.rotation.y += stepDt * 0.05;
        this.shellMat.opacity = 0.08 + 0.04 * Math.sin((time ?? 0) * 1.2);
    }

    dispose() {
        if (typeof this._unsubscribe === 'function') this._unsubscribe();
        this.group.remove(this.shellMesh, this.glowMesh);
        this.shellMesh.geometry.dispose();
        this.shellMat.dispose();
        this.glowMesh.geometry.dispose();
        this.glowMat.dispose();
    }
}