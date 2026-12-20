import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * SchwarzschildGeometryRenderer
 * Static, spherically symmetric vacuum solution.
 *
 * True-Physics contract:
 * - Event horizon at r_s ~ 2M (mass-driven).
 * - Photon sphere at 1.5 r_s (unstable null circular orbits).
 * - ISCO at 3 r_s (innermost stable circular orbit).
 * - Gravitational redshift / curvature falloff encoded as concentric rings
 *   whose opacity decreases outward.
 * - Non-rotating: no frame dragging. Rings are static; only a gentle,
 *   dt-driven orbital-region shimmer is used (not spatial motion).
 */
export class SchwarzschildGeometryRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const mass = Math.max(0.2, readLiveNumber(this.entity, ['mass'], 10.0));
        const r = Math.min(4.0, 0.85 + Math.log10(mass + 1) * 0.75);
        this._baseR = r;

        // Event horizon (black body surface).
        const horizonGeo = new THREE.SphereGeometry(r, 28, 28);
        this.horizonMat = new THREE.MeshBasicMaterial({
            color: 0x090d16,
            transparent: true,
            opacity: 0.92
        });
        this.horizonMesh = new THREE.Mesh(horizonGeo, this.horizonMat);
        this.group.add(this.horizonMesh);
        this.trackMesh(this.horizonMesh);

        // Photon sphere (1.5 r_s) - unstable light orbits.
        const photonGeo = new THREE.TorusGeometry(r * 1.5, 0.035, 8, 48);
        this.photonMat = new THREE.MeshBasicMaterial({
            color: 0xfbbf24,
            transparent: true,
            opacity: 0.7,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.photonRing = new THREE.Mesh(photonGeo, this.photonMat);
        this.photonRing.rotation.x = Math.PI / 2;
        this.group.add(this.photonRing);
        this.trackMesh(this.photonRing);

        // ISCO (3 r_s).
        const iscoGeo = new THREE.TorusGeometry(r * 3.0, 0.028, 8, 56);
        this.iscoMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.5,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.iscoRing = new THREE.Mesh(iscoGeo, this.iscoMat);
        this.iscoRing.rotation.x = Math.PI / 2;
        this.group.add(this.iscoRing);
        this.trackMesh(this.iscoRing);

        // Gravitational redshift / curvature falloff rings.
        this.redshiftRings = [];
        const shells = [
            { r: 2.0, color: 0x7dd3fc },
            { r: 2.6, color: 0x38bdf8 },
            { r: 3.6, color: 0x0ea5e9 }
        ];
        for (const s of shells) {
            const geo = new THREE.RingGeometry(s.r - 0.04, s.r, 48);
            const mat = new THREE.MeshBasicMaterial({
                color: s.color,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.32,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.rotation.x = Math.PI / 2;
            this.group.add(mesh);
            this.trackMesh(mesh);
            this.redshiftRings.push(mesh);
        }
    }

    applyLiveProperties(entity) {
        // r_s drives every radius linearly; keep absolute child scales (no drift).
        const mass = Math.max(0.2, readLiveNumber(entity, ['mass'], 10.0));
        const targetR = Math.min(4.0, 0.85 + Math.log10(mass + 1) * 0.75);
        const ratio = targetR / Math.max(0.1, this._baseR || 1.0);
        this._visualRatio = ratio;
        this.horizonMesh.scale.setScalar(ratio);
        this.photonRing.scale.setScalar(ratio);
        this.iscoRing.scale.setScalar(ratio);
        for (const mesh of this.redshiftRings) mesh.scale.setScalar(ratio);
    }

    stepAnimation(stepDt) {
        // Static geometry: only bounded orbital-region shimmer, no rotation.
        this.phaseAcc += stepDt * 1.4;
        const s = Math.sin(this.phaseAcc);
        this.photonMat.opacity = 0.6 + 0.12 * s;
        this.iscoMat.opacity = 0.42 + 0.1 * Math.sin(this.phaseAcc * 0.7);
        // Outward falloff: inner shells brighter, dimmer with radius.
        for (let i = 0; i < this.redshiftRings.length; i++) {
            this.redshiftRings[i].material.opacity = 0.3 / (1 + i * 0.6);
        }
    }
}
