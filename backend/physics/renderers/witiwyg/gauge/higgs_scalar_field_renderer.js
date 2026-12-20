import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * HiggsScalarFieldRenderer
 * The Higgs FIELD state (value phi / VEV v), distinct from the potential shape.
 *
 * True-Physics contract:
 * - Field envelope is a smooth cloud whose size tracks |phi| (field strength).
 * - The core marks the local field value / vacuum expectation value; small
 *   bounded fluctuations around the VEV are the physical excitations.
 * - No Mexican-hat here (that is the potential renderer's job).
 */
export class HiggsScalarFieldRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const phi = Math.max(0.2, Math.abs(readLiveNumber(this.entity, ['phi', 'vev', 'fieldStrength'], 1.0)));
        const r = Math.min(3.4, 1.1 + phi * 0.6);
        this._baseR = r;

        // Field envelope (smooth density cloud shell).
        const fieldGeo = new THREE.SphereGeometry(r, 24, 24);
        this.fieldMat = new THREE.MeshBasicMaterial({
            color: 0xf59e0b,
            wireframe: true,
            transparent: true,
            opacity: 0.3,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.fieldMesh = new THREE.Mesh(fieldGeo, this.fieldMat);
        this.group.add(this.fieldMesh);
        this.trackMesh(this.fieldMesh);

        // Local field value / VEV core.
        const coreGeo = new THREE.IcosahedronGeometry(r * 0.42, 1);
        this.coreMat = new THREE.MeshBasicMaterial({
            color: 0xfde047,
            transparent: true,
            opacity: 0.75,
            depthWrite: false
        });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);
    }

    applyLiveProperties(entity) {
        const phi = Math.max(0.2, Math.abs(readLiveNumber(entity, ['phi', 'vev', 'fieldStrength'], 1.0)));
        const r = Math.min(3.4, 1.1 + phi * 0.6);
        const ratio = r / Math.max(0.1, this._baseR || 1.0);
        this._visualRatio = ratio;
        this.fieldMesh.scale.setScalar(ratio);
        this.coreMesh.scale.setScalar(ratio);
    }

    stepAnimation(stepDt) {
        // Bounded fluctuation about the VEV (absolute scale, no compounding).
        this.phaseAcc += stepDt * 2.0;
        const swell = 1.0 + 0.08 * Math.sin(this.phaseAcc);
        this.coreMesh.scale.setScalar((this._visualRatio || 1) * swell);
        this.fieldMesh.rotation.y += stepDt * 0.25;
    }
}
