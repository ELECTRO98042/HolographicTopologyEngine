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

export class TopologicalFieldRenderer {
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
        const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(1, 0, 1),
            new THREE.Vector3(0, -1, 0),
            new THREE.Vector3(-1, 0, -1),
            new THREE.Vector3(0, 1, 0)
        ]);

        const tubeGeo = new THREE.TubeGeometry(curve, 64, 0.1, 8, true);
        this.mat = new THREE.MeshBasicMaterial({
            color: 0xc084fc,
            wireframe: true,
            transparent: true,
            opacity: 0.7,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });

        this.mesh = new THREE.Mesh(tubeGeo, this.mat);
        this.group.add(this.mesh);
    }

    update(time, dt, entity) {
        this.entity = entity || this.entity;
        const stepDt = Math.max(0, dt ?? 0.016);
        this.mesh.rotation.x += stepDt * 0.5;
        this.mesh.rotation.y += stepDt * 0.3;
    }

    dispose() {
        if (typeof this._unsubscribe === 'function') this._unsubscribe();
        this.group.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mat.dispose();
    }
}
