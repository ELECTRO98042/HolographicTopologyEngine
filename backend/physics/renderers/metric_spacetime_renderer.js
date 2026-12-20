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

/**
 * Distinguishes charged singularities (e.g., Reissner-Nordström) with a dedicated
 * charge/ergosphere accent ring from neutral mass/metric horizons.
 */
export class MetricSpacetimeRenderer {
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
        const mass = Math.max(1.0, Number(readLiveProp(this.entity, ['mass'], 20.0)) || 20.0);
        const radius = Math.min(4.0, 1.0 + Math.log10(mass));
        this._baseRadius = radius;

        const horizonGeo = new THREE.SphereGeometry(radius, 32, 32);
        this.horizonMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
        this.horizon = new THREE.Mesh(horizonGeo, this.horizonMat);
        this.group.add(this.horizon);

        const ringGeo = new THREE.TorusGeometry(radius * 1.5, 0.05, 8, 48);
        this.ringMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.8,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.ring = new THREE.Mesh(ringGeo, this.ringMat);
        this.ring.rotation.x = Math.PI / 2;
        this.group.add(this.ring);

        // Charge-coupled ring cue (distinguishes charged metrics like Reissner-Nordström)
        const chargeGeo = new THREE.TorusGeometry(radius * 1.72, 0.035, 8, 48);
        this.chargeMat = new THREE.MeshBasicMaterial({
            color: 0xf472b6,
            transparent: true,
            opacity: 0.0,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.chargeRing = new THREE.Mesh(chargeGeo, this.chargeMat);
        this.chargeRing.rotation.y = Math.PI / 3;
        this.group.add(this.chargeRing);

        this.warpGroup = new THREE.Group();
        this.warpArcs = [];
        const arcCount = 3;
        for (let i = 0; i < arcCount; i++) {
            const arcGeo = new THREE.TorusGeometry(radius * (2.0 + i * 0.5), 0.02, 4, 32, Math.PI);
            const arcMat = new THREE.MeshBasicMaterial({
                color: 0x0ea5e9,
                transparent: true,
                opacity: 0.2 - (i * 0.05),
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const arc = new THREE.Mesh(arcGeo, arcMat);
            arc.rotation.y = (i * Math.PI) / arcCount;
            this.warpGroup.add(arc);
            this.warpArcs.push(arc);
        }
        this.group.add(this.warpGroup);
        this._applyLiveProperties(this.entity);
    }

    _applyLiveProperties(entity) {
        const charge = Number(readLiveProp(entity, ['charge', 'em'], 0)) || 0;
        const hasCharge = Math.abs(charge) > 1e-4;
        this.chargeRing.visible = hasCharge;
        if (hasCharge) {
            this.chargeMat.color.setHex(charge > 0 ? 0xf472b6 : 0x00f0ff);
            this.chargeMat.opacity = Math.min(0.85, 0.35 + Math.abs(charge) * 0.3);
        } else {
            this.chargeMat.opacity = 0;
        }
    }

    update(time, dt, entity) {
        this.entity = entity || this.entity;
        const stepDt = Math.max(0, dt ?? 0.016);
        const mass = Number(readLiveProp(this.entity, ['mass'], 20.0)) || 20.0;
        const charge = Number(readLiveProp(this.entity, ['charge', 'em'], 0)) || 0;

        this._applyLiveProperties(this.entity);

        this.ring.rotation.z += stepDt * (2.0 + mass * 0.01);
        if (this.chargeRing.visible) {
            this.chargeRing.rotation.x += stepDt * (1.8 + Math.abs(charge) * 1.4);
        }

        const breathe = 1.0 + 0.1 * Math.sin((time ?? 0) * 0.5);
        this.warpGroup.scale.set(breathe, breathe, breathe);
        this.warpGroup.rotation.z += stepDt * 0.1;
    }

    dispose() {
        if (typeof this._unsubscribe === 'function') this._unsubscribe();
        this.group.remove(this.horizon, this.ring, this.chargeRing, this.warpGroup);
        this.horizon.geometry.dispose();
        this.horizonMat.dispose();
        this.ring.geometry.dispose();
        this.ringMat.dispose();
        this.chargeRing.geometry.dispose();
        this.chargeMat.dispose();
        for (const arc of this.warpArcs) {
            arc.geometry.dispose();
            arc.material.dispose();
        }
    }
}