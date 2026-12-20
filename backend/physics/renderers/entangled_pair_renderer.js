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

export class EntangledPairRenderer {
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
            });
        }
    }

    initLayers() {
        const coreGeo = new THREE.SphereGeometry(0.8, 16, 16);
        this.coreMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
        this.core = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.core);

        const ringGeo = new THREE.TorusGeometry(1.4, 0.03, 8, 32);
        this.ring1Mat = new THREE.MeshBasicMaterial({ color: 0x00ffcc, transparent: true, opacity: 0.8, depthWrite: false });
        this.ring2Mat = new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.8, depthWrite: false });
        this.ring1 = new THREE.Mesh(ringGeo, this.ring1Mat);
        this.ring2 = new THREE.Mesh(ringGeo, this.ring2Mat);
        this.ring2.rotation.x = Math.PI / 2;
        this.group.add(this.ring1, this.ring2);
    }

    update(time, dt, entity) {
        this.entity = entity || this.entity;
        const stepDt = Math.max(0, dt ?? 0.016);
        const qe = Number(readLiveProp(this.entity, ['qe', 'S_ee'], 1.0)) || 1.0;

        this.ring1.rotation.z += stepDt * (3.0 * qe);
        this.ring2.rotation.y -= stepDt * (3.0 * qe);
    }

    dispose() {
        if (typeof this._unsubscribe === 'function') this._unsubscribe();
        this.group.remove(this.core, this.ring1, this.ring2);
        this.core.geometry.dispose();
        this.coreMat.dispose();
        this.ring1.geometry.dispose();
        this.ring1Mat.dispose();
        this.ring2.material.dispose();
    }
}
