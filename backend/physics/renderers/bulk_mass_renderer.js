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

export class BulkMassRenderer {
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
        const mass = Math.max(0.1, Number(readLiveProp(this.entity, ['mass'], 10.0)) || 10.0);
        const radius = Math.min(3.5, 0.8 + Math.log10(mass) * 0.8);
        this._baseRadius = radius;

        const coreGeo = new THREE.IcosahedronGeometry(radius, 1);
        this.coreMat = new THREE.MeshBasicMaterial({
            color: 0xfacc15,
            wireframe: true,
            transparent: true,
            opacity: 0.8
        });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);

        const haloGeo = new THREE.SphereGeometry(radius * 1.4, 16, 16);
        this.haloMat = new THREE.MeshBasicMaterial({
            color: 0xef4444,
            wireframe: true,
            transparent: true,
            opacity: 0.15,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.haloMesh = new THREE.Mesh(haloGeo, this.haloMat);
        this.group.add(this.haloMesh);
    }

    _applyLiveProperties(entity) {
        const mass = Math.max(0.1, Number(readLiveProp(entity, ['mass'], 10.0)) || 10.0);
        const targetRadius = Math.min(3.5, 0.8 + Math.log10(mass) * 0.8);
        const scaleRatio = targetRadius / Math.max(0.1, this._baseRadius || 1.0);
        this.coreMesh.scale.setScalar(scaleRatio);
        this.haloMesh.scale.setScalar(scaleRatio);
    }

    update(time, dt, entity) {
        this.entity = entity || this.entity;
        const stepDt = Math.max(0, dt ?? 0.016);
        const mass = Math.max(0.1, Number(readLiveProp(this.entity, ['mass'], 10.0)) || 10.0);

        this._applyLiveProperties(this.entity);
        const inertiaFactor = 1.0 / Math.max(1.0, mass * 0.1);
        this.coreMesh.rotation.x += stepDt * 0.5 * inertiaFactor;
        this.coreMesh.rotation.y += stepDt * 0.8 * inertiaFactor;

        const haloPulse = 1.0 + 0.05 * Math.sin((time ?? 0) * 2.0);
        this.haloMesh.scale.multiplyScalar(haloPulse);
    }

    dispose() {
        if (typeof this._unsubscribe === 'function') this._unsubscribe();
        this.group.remove(this.coreMesh, this.haloMesh);
        this.coreMesh.geometry.dispose();
        this.coreMat.dispose();
        this.haloMesh.geometry.dispose();
        this.haloMat.dispose();
    }
}