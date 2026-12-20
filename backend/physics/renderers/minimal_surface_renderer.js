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

export class MinimalSurfaceRenderer {
    constructor(group, entity, options = {}) {
        this.group = group;
        this.entity = entity;
        this.layerManager = options.layerManager || null;
        this.entityId = options.entityId ?? entity?.id ?? entity?.data?.id ?? null;
        this.surfacePhase = 0;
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
        const planeGeo = new THREE.PlaneGeometry(4, 4, 16, 16);
        this.baseX = new Float32Array(planeGeo.attributes.position.count);
        this.baseY = new Float32Array(planeGeo.attributes.position.count);
        const posAttr = planeGeo.attributes.position;
        for (let i = 0; i < posAttr.count; i++) {
            this.baseX[i] = posAttr.getX(i);
            this.baseY[i] = posAttr.getY(i);
        }

        this.mat = new THREE.MeshBasicMaterial({
            color: 0xfb7185,
            wireframe: true,
            transparent: true,
            opacity: 0.4,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.mesh = new THREE.Mesh(planeGeo, this.mat);
        this.group.add(this.mesh);
    }

    update(time, dt, entity) {
        this.entity = entity || this.entity;
        const stepDt = Math.max(0, dt ?? 0.016);
        const tension = Math.max(0.1, Math.abs(Number(readLiveProp(this.entity, ['tension', 'coupling', 'qe'], 0.5)) || 0.5));
        this.surfacePhase += stepDt * (0.8 + tension * 0.6);

        const posAttr = this.mesh.geometry.attributes.position;
        const amp = Math.min(1.2, 0.35 + tension * 0.35);
        for (let i = 0; i < posAttr.count; i++) {
            const x = this.baseX[i];
            const y = this.baseY[i];
            const z = amp * Math.sin(x + this.surfacePhase) * Math.cos(y + this.surfacePhase);
            posAttr.setZ(i, z);
        }
        posAttr.needsUpdate = true;
    }

    dispose() {
        if (typeof this._unsubscribe === 'function') this._unsubscribe();
        this.group.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mat.dispose();
    }
}