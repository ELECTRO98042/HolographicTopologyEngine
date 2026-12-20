import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * AbelianU1PotentialRenderer
 * U(1) gauge field of a static point charge q.
 *
 * True-Physics contract:
 * - Equipotential rings follow V ~ 1/r (equal potential steps -> growing radii).
 * - Field direction is radial; sign of q sets direction (blue outward / red inward)
 *   and the core charge color.
 * - Magnitude drives field strength (opacity/scale). A static charge has a
 *   static field: only a gentle bounded field-strength shimmer, no rotation.
 */
export class AbelianU1PotentialRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const q = readLiveNumber(this.entity, ['charge', 'em', 'potential'], 1.0);
        const r = Math.max(0.9, Math.min(3.5, 1.0 + Math.abs(q) * 0.6));
        this._baseR = r;

        // Source charge.
        const coreGeo = new THREE.SphereGeometry(r * 0.28, 16, 16);
        this.coreMat = new THREE.MeshBasicMaterial({ color: q >= 0 ? 0x38bdf8 : 0xf43f5e });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);

        // Equipotential rings at equal-V steps: r grows outward (1/r potential).
        this.contourRings = [];
        const radii = [0.55, 0.9, 1.35, 1.95];
        for (let i = 0; i < radii.length; i++) {
            const ringGeo = new THREE.RingGeometry(r * radii[i] * 0.96, r * radii[i], 48);
            const ringMat = new THREE.MeshBasicMaterial({
                color: q >= 0 ? 0x38bdf8 : 0xf43f5e,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.5 - i * 0.1,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.rotation.x = Math.PI / 2;
            this.group.add(ring);
            this.trackMesh(ring);
            this.contourRings.push(ring);
        }

        // Radial E-field direction spokes (outward for q>0, inward for q<0).
        const spokePts = [];
        const spokes = 12;
        for (let i = 0; i < spokes; i++) {
            const a = (i * Math.PI * 2) / spokes;
            spokePts.push(Math.cos(a) * r * 0.4, 0, Math.sin(a) * r * 0.4);
            spokePts.push(Math.cos(a) * r * 1.9, 0, Math.sin(a) * r * 1.9);
        }
        const spokeGeo = new THREE.BufferGeometry();
        spokeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spokePts), 3));
        this.spokeMat = new THREE.LineBasicMaterial({
            color: q >= 0 ? 0x7dd3fc : 0xfda4af,
            transparent: true,
            opacity: 0.35
        });
        this.spokes = new THREE.LineSegments(spokeGeo, this.spokeMat);
        this.group.add(this.spokes);
        this.trackMesh(this.spokes);
    }

    applyLiveProperties(entity) {
        const q = readLiveNumber(entity, ['charge', 'em', 'potential'], 1.0);
        const hex = q >= 0 ? 0x38bdf8 : 0xf43f5e;
        const r = Math.max(0.9, Math.min(3.5, 1.0 + Math.abs(q) * 0.6));
        // Manager owns group scale; scale children only (absolute).
        this._visualRatio = r / Math.max(0.1, this._baseR || 1.0);
        this.coreMat.color.setHex(hex);
        this.spokeMat.color.setHex(q >= 0 ? 0x7dd3fc : 0xfda4af);
        this.coreMesh.scale.setScalar(this._visualRatio);
        for (const ring of this.contourRings) ring.scale.setScalar(this._visualRatio);
        this.spokes.scale.setScalar(this._visualRatio);
    }

    stepAnimation(stepDt) {
        // Static field: bounded strength shimmer, 1/r-like falloff per ring.
        this.phaseAcc += stepDt * 2.0;
        const ratio = this._visualRatio || 1.0;
        for (let i = 0; i < this.contourRings.length; i++) {
            const amp = 0.04 / (1 + i * 0.6);
            this.contourRings[i].scale.setScalar(ratio * (1 + amp * Math.sin(this.phaseAcc - i * 0.9)));
        }
    }
}
