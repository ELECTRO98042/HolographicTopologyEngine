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

export class ElectronFieldRenderer {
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
        const energy = Math.max(0.2, Number(readLiveProp(this.entity, ['energy'], 1.0)) || 1.0);
        const charge = Number(readLiveProp(this.entity, ['charge', 'em'], -1)) || -1;
        const radius = Math.max(1.5, energy * 1.8);
        this._baseRadius = radius;

        const geo = new THREE.SphereGeometry(radius, 24, 24);
        this.shellMat = new THREE.MeshBasicMaterial({
            color: charge < 0 ? 0x00f0ff : 0xff2266,
            wireframe: true,
            transparent: true,
            opacity: 0.25,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.shellMesh = new THREE.Mesh(geo, this.shellMat);
        this.group.add(this.shellMesh);

        const ringGeo = new THREE.TorusGeometry(radius * 1.3, 0.04, 8, 32);
        this.ringMat = new THREE.MeshBasicMaterial({
            color: 0x00ffcc,
            transparent: true,
            opacity: 0.5,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
        this.ringMesh.rotation.x = Math.PI / 2;
        this.group.add(this.ringMesh);

        const lineGeo = new THREE.BufferGeometry();
        const linePos = new Float32Array([0, 0, 0, 0, 0, 0]);
        lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
        const lineMat = new THREE.LineBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.7 });
        this.momentumLine = new THREE.Line(lineGeo, lineMat);
        this.group.add(this.momentumLine);
    }

    _applyLiveProperties(entity) {
        const energy = Math.max(0.2, Number(readLiveProp(entity, ['energy'], 1.0)) || 1.0);
        const charge = Number(readLiveProp(entity, ['charge', 'em'], -1)) || -1;
        const targetRadius = Math.max(1.5, energy * 1.8);
        const scaleRatio = targetRadius / Math.max(0.1, this._baseRadius || 1.5);
        this.shellMesh.scale.setScalar(scaleRatio);
        this.ringMesh.scale.setScalar(scaleRatio);
        this.shellMat.color.setHex(charge < 0 ? 0x00f0ff : 0xff2266);
    }

    update(time, dt, entity) {
        this.entity = entity || this.entity;
        const stepDt = Math.max(0, dt ?? 0.016);
        const phase = Number(readLiveProp(this.entity, ['phase'], 0)) || 0;

        this._applyLiveProperties(this.entity);

        const omega = 4.0;
        const pulse = 1.0 + 0.15 * Math.sin((time ?? 0) * omega + phase);
        this.shellMesh.scale.multiplyScalar(pulse);

        this.ringMesh.rotation.z += stepDt * 2.5;
        this.ringMat.opacity = 0.3 + 0.2 * Math.sin((time ?? 0) * 6.0);

        const vx = readLiveProp(this.entity, ['vx'], this.entity.velocity?.vx ?? 0);
        const vy = readLiveProp(this.entity, ['vy'], this.entity.velocity?.vy ?? 0);
        const vz = readLiveProp(this.entity, ['vz'], this.entity.velocity?.vz ?? 0);
        const vMag = Math.hypot(vx, vy, vz);

        if (vMag > 0.01) {
            this.momentumLine.visible = true;
            const posAttr = this.momentumLine.geometry.attributes.position;
            posAttr.setXYZ(0, 0, 0, 0);
            const len = Math.min(3.0, vMag * 0.5);
            posAttr.setXYZ(1, (vx / vMag) * len, (vy / vMag) * len, (vz / vMag) * len);
            posAttr.needsUpdate = true;
        } else {
            this.momentumLine.visible = false;
        }
    }

    dispose() {
        if (typeof this._unsubscribe === 'function') this._unsubscribe();
        this.group.remove(this.shellMesh, this.ringMesh, this.momentumLine);
        this.shellMesh.geometry.dispose();
        this.shellMat.dispose();
        this.ringMesh.geometry.dispose();
        this.ringMat.dispose();
        this.momentumLine.geometry.dispose();
        this.momentumLine.material.dispose();
    }
}
