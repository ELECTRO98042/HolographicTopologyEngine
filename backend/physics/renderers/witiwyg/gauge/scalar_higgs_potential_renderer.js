import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * ScalarHiggsPotentialRenderer
 * The Higgs POTENTIAL V(phi) = lambda (|phi|^2 - v^2)^2 (Mexican hat), distinct
 * from the field-state renderer.
 *
 * True-Physics contract:
 * - Crown rim at |phi| = v (the degenerate vacuum manifold / VEV).
 * - Central cone marks the unstable symmetric point phi = 0 (local maximum).
 * - Rim radius and peak height both track v; bounded radial fluctuation only.
 */
export class ScalarHiggsPotentialRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const vev = Math.max(0.4, readLiveNumber(this.entity, ['vev', 'v', 'phi'], 1.35));
        this._baseVev = vev;

        // Degenerate vacuum rim (Mexican-hat minimum at |phi| = v).
        const crownGeo = new THREE.TorusGeometry(vev, 0.075, 14, 56);
        this.crownMat = new THREE.MeshBasicMaterial({
            color: 0xfbbf24,
            transparent: true,
            opacity: 0.82,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.crownRing = new THREE.Mesh(crownGeo, this.crownMat);
        this.crownRing.rotation.x = Math.PI / 2;
        this.group.add(this.crownRing);
        this.trackMesh(this.crownRing);

        // Unstable symmetric extremum at phi = 0.
        const peakGeo = new THREE.ConeGeometry(vev * 0.35, vev * 0.7, 20, 1, true);
        this.peakMat = new THREE.MeshBasicMaterial({
            color: 0xf97316,
            wireframe: true,
            transparent: true,
            opacity: 0.5,
            depthWrite: false
        });
        this.peakCone = new THREE.Mesh(peakGeo, this.peakMat);
        this.peakCone.position.y = vev * 0.25;
        this.group.add(this.peakCone);
        this.trackMesh(this.peakCone);
    }

    applyLiveProperties(entity) {
        const vev = Math.max(0.4, readLiveNumber(entity, ['vev', 'v', 'phi'], 1.35));
        const ratio = vev / Math.max(0.1, this._baseVev || 1.35);
        this._visualRatio = ratio;
        this.crownRing.scale.setScalar(ratio);
        this.peakCone.scale.setScalar(ratio);
    }

    stepAnimation(stepDt) {
        // Radial symmetry: slow azimuthal spin plus bounded rim fluctuation.
        this.phaseAcc += stepDt * 1.5;
        this.crownRing.rotation.z += stepDt * 0.35;
        this.peakCone.rotation.y -= stepDt * 0.5;
        const rimPulse = 1.0 + 0.04 * Math.sin(this.phaseAcc);
        this.crownRing.scale.setScalar((this._visualRatio || 1) * rimPulse);
    }
}
