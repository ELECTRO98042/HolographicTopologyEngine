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

export class GaugeFieldRenderer {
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
        const strength = Math.max(0.5, Math.abs(Number(readLiveProp(this.entity, ['charge', 'em'], 1.0)) || 1.0));
        const radius = Math.min(4.0, 1.2 + strength * 0.8);
        this._baseRadius = radius;

        const ringGeo = new THREE.TorusGeometry(radius, 0.05, 8, 32);
        const charge = Number(readLiveProp(this.entity, ['charge', 'em'], 1.0)) || 0;
        this.ringMat1 = new THREE.MeshBasicMaterial({
            color: charge >= 0 ? 0x38bdf8 : 0xf43f5e,
            transparent: true,
            opacity: 0.6,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.ring1 = new THREE.Mesh(ringGeo, this.ringMat1);

        this.ringMat2 = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.4,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.ring2 = new THREE.Mesh(ringGeo, this.ringMat2);
        this.ring2.rotation.x = Math.PI / 2;

        this.group.add(this.ring1, this.ring2);

        const arcGeo = new THREE.SphereGeometry(radius * 1.5, 16, 16);
        this.arcMat = new THREE.MeshBasicMaterial({
            color: 0x0284c7,
            wireframe: true,
            transparent: true,
            opacity: 0.15,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.arcMesh = new THREE.Mesh(arcGeo, this.arcMat);
        this.group.add(this.arcMesh);
    }

    _applyLiveProperties(entity) {
        const rawField = Number(readLiveProp(entity, ['charge', 'em'], 1.0)) || 1.0;
        const strength = Math.max(0.5, Math.abs(rawField));
        const targetRadius = Math.min(4.0, 1.2 + strength * 0.8);
        const ratio = targetRadius / Math.max(0.1, this._baseRadius || 1.5);
        this.ring1.scale.setScalar(ratio);
        this.ring2.scale.setScalar(ratio);
        this.ringMat1.color.setHex(rawField >= 0 ? 0x38bdf8 : 0xf43f5e);
    }

    update(time, dt, entity) {
        this.entity = entity || this.entity;
        const stepDt = Math.max(0, dt ?? 0.016);
        this._applyLiveProperties(this.entity);

        this.ring1.rotation.z += stepDt * 2.0;
        this.ring2.rotation.y -= stepDt * 2.0;

        const pulse = 1.0 + 0.1 * Math.sin((time ?? 0) * 4.0);
        this.arcMesh.scale.set(pulse, pulse, pulse);
    }

    dispose() {
        if (typeof this._unsubscribe === 'function') this._unsubscribe();
        this.group.remove(this.ring1, this.ring2, this.arcMesh);
        this.ring1.geometry.dispose();
        this.ringMat1.dispose();
        this.ring2.material.dispose();
        this.arcMesh.geometry.dispose();
        this.arcMat.dispose();
    }
}