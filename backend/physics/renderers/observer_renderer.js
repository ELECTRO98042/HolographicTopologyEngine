import * as THREE from '/js/vendor/graphics/three.js';

export class ObserverRenderer {
    constructor(group, entity = {}, options = {}) {
        this.group = group;
        this.entity = entity;
        this.layerManager = options.layerManager || null;
        this.entityId = options.entityId ?? entity?.id ?? null;
        this._unsubscribeLive = null;
        this.mesh = null;
        this.meshMat = null;
        this.initLayers();
        this._bindLiveListener();
    }

    _bindLiveListener() {
        if (!this.layerManager || !this.entityId || typeof this.layerManager.subscribe !== 'function') return;
        this._unsubscribeLive = this.layerManager.subscribe(this.entityId, (state) => {
            if (state) this.entity = state;
        });
    }

    initLayers() {
        const geo = new THREE.SphereGeometry(1.2, 12, 8);
        this.meshMat = new THREE.MeshBasicMaterial({ color: 0x888888, wireframe: true, transparent: true, opacity: 0.4 });
        this.mesh = new THREE.Mesh(geo, this.meshMat);
        this.group.add(this.mesh);
    }

    update(time, dt, entity) {
        if (!this.mesh) return;
        this.entity = entity || this.entity;
        const stepDt = Math.max(0, Number.isFinite(dt) ? dt : 0.016);
        const pulse = 1.0 + 0.08 * Math.sin((time ?? 0) * 2.5);
        this.mesh.scale.setScalar(pulse);
        this.mesh.rotation.y += stepDt * 0.8;
    }

    dispose() {
        if (typeof this._unsubscribeLive === 'function') { this._unsubscribeLive(); this._unsubscribeLive = null; }
        if (this.mesh) {
            this.group?.remove?.(this.mesh);
            this.mesh.geometry?.dispose?.();
            this.mesh = null;
        }
        this.meshMat?.dispose?.();
        this.meshMat = null;
        this.layerManager = null;
        this.entity = null;
    }
}