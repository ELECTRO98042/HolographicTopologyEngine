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

export class TensegrityStrutRenderer {
    constructor(group, entity, options = {}) {
        this.group = group;
        this.entity = entity;
        this.layerManager = options.layerManager || null;
        this.entityId = options.entityId ?? entity?.id ?? entity?.data?.id ?? null;
        this.strutCount = 6;
        this.vibPhase = 0;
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
        const hubGeo = new THREE.OctahedronGeometry(0.4);
        this.hubMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        this.hub = new THREE.Mesh(hubGeo, this.hubMat);
        this.group.add(this.hub);

        const lineGeo = new THREE.BufferGeometry();
        const vertCount = this.strutCount * 2;
        this.positions = new Float32Array(vertCount * 3);
        this.colors = new Float32Array(vertCount * 3);
        lineGeo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        lineGeo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

        this.lineMat = new THREE.LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.85
        });
        this.lines = new THREE.LineSegments(lineGeo, this.lineMat);
        this.group.add(this.lines);

        this._updateStruts(0.5, 0);
    }

    _updateStruts(strain, phase) {
        const colorHex = strain > 0.8 ? 0xff0000 : strain > 0.4 ? 0x00ff00 : 0x0000ff;
        const c = new THREE.Color(colorHex);
        const reach = 1.1 + Math.min(1.2, strain * 0.8);

        for (let i = 0; i < this.strutCount; i++) {
            const angle = (i / this.strutCount) * Math.PI * 2 + phase * 0.25;
            const yJitter = Math.sin(angle * 2 + phase) * 0.35;
            const base = i * 6;

            this.positions[base] = 0;
            this.positions[base + 1] = 0;
            this.positions[base + 2] = 0;

            this.positions[base + 3] = Math.cos(angle) * reach;
            this.positions[base + 4] = yJitter;
            this.positions[base + 5] = Math.sin(angle) * reach;

            for (let v = 0; v < 2; v++) {
                const cIdx = base + v * 3;
                this.colors[cIdx] = c.r;
                this.colors[cIdx + 1] = c.g;
                this.colors[cIdx + 2] = c.b;
            }
        }

        this.hubMat.color.setHex(colorHex);
        this.lines.geometry.attributes.position.needsUpdate = true;
        this.lines.geometry.attributes.color.needsUpdate = true;
    }

    update(time, dt, entity) {
        this.entity = entity || this.entity;
        const stepDt = Math.max(0, dt ?? 0.016);
        const strain = Math.abs(Number(readLiveProp(this.entity, ['tension', 'coupling'], 0.5)) || 0.5);

        this.vibPhase += stepDt * (1.0 + strain * 4.0);
        this.hub.rotation.x += stepDt * (1.0 + strain * 5.0);
        this._updateStruts(strain, this.vibPhase);
    }

    dispose() {
        if (typeof this._unsubscribe === 'function') this._unsubscribe();
        this.group.remove(this.hub, this.lines);
        this.hub.geometry.dispose();
        this.hubMat.dispose();
        this.lines.geometry.dispose();
        this.lineMat.dispose();
    }
}
