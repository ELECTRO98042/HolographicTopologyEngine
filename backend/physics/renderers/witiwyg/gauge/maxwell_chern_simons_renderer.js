import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * MaxwellChernSimonsRenderer
 * 2+1D Maxwell-Chern-Simons theory: a gauge field with a topological mass term
 * (k * epsilon A dA) that gives the photon a single chirality/polarization.
 *
 * True-Physics contract:
 * - EM ring = propagating gauge mode; topological (CS) helix = the mass term.
 * - Topological mass m ~ |k| sets the helix pitch/radius; sign of k sets the
 *   chirality (helix handedness + color + rotation direction).
 * - No energy creation: bounded rotation only.
 */
export class MaxwellChernSimonsRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = Math.max(0.9, readLiveNumber(this.entity, ['radius', 'extent'], 1.45));
        this._baseR = r;

        // Maxwell gauge wave ring.
        const emGeo = new THREE.TorusGeometry(r, 0.04, 10, 48);
        this.emMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.emRing = new THREE.Mesh(emGeo, this.emMat);
        this.group.add(this.emRing);
        this.trackMesh(this.emRing);

        // Topological (CS) helical mode.
        const csGeo = new THREE.TorusGeometry(r * 0.78, 0.04, 10, 48);
        this.csMat = new THREE.MeshBasicMaterial({
            color: 0xe879f9,
            transparent: true,
            opacity: 0.75,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.csRing = new THREE.Mesh(csGeo, this.csMat);
        this.csRing.rotation.x = Math.PI / 2.5;
        this.group.add(this.csRing);
        this.trackMesh(this.csRing);
    }

    applyLiveProperties(entity) {
        const k = readLiveNumber(entity, ['topologicalMass', 'mass', 'k'], 1.0);
        const absK = Math.abs(k);
        // Topological mass sets the CS-mode radius and chirality color.
        this.csRing.scale.setScalar(0.65 + Math.min(0.8, absK * 0.25));
        this._csChirality = k >= 0 ? 1 : -1;
        this.csMat.color.setHex(k >= 0 ? 0xe879f9 : 0x67e8f9);
    }

    stepAnimation(stepDt, time, entity) {
        const k = Math.abs(readLiveNumber(entity, ['topologicalMass', 'mass', 'k'], 1.0));
        const chirality = this._csChirality || 1;
        this.emRing.rotation.z += stepDt * 1.2;
        // CS mode rotates with chirality at a mass-dependent rate.
        this.csRing.rotation.y += stepDt * (1.0 + k * 1.2) * chirality;
    }
}
