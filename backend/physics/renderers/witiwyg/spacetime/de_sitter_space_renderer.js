import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * DeSitterSpaceRenderer
 * Vacuum-dominated spacetime with positive cosmological constant Lambda > 0.
 *
 * True-Physics contract:
 * - Cosmological event horizon radius ~ sqrt(3 / Lambda), driven by Lambda.
 * - Exponential expansion of comoving patches: rings expand outward at a rate
 *   set by the Hubble parameter H = sqrt(Lambda / 3), with a bounded, cyclic
 *   (sawtooth) scale so there is no compounding drift.
 * - No net rotation (isotropy); expansion is purely radial.
 */
export class DeSitterSpaceRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = Math.max(1.4, readLiveNumber(this.entity, ['radius', 'extent'], 2.6));
        this._baseR = r;

        // Cosmological horizon surface.
        const geo = new THREE.IcosahedronGeometry(r, 2);
        this.mat = new THREE.MeshBasicMaterial({
            color: 0x0ea5e9,
            wireframe: true,
            transparent: true,
            opacity: 0.38,
            depthWrite: false
        });
        this.mesh = new THREE.Mesh(geo, this.mat);
        this.group.add(this.mesh);
        this.trackMesh(this.mesh);

        // Comoving expansion rings (recycle outward, bounded radius).
        this.expansionRings = [];
        const ringGeo = new THREE.RingGeometry(0.06, 0.09, 40);
        for (let i = 0; i < 3; i++) {
            const mat = new THREE.MeshBasicMaterial({
                color: 0x38bdf8,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.5,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const ring = new THREE.Mesh(ringGeo, mat);
            ring.rotation.x = Math.PI / 2;
            this.group.add(ring);
            this.trackMesh(ring);
            this.expansionRings.push(ring);
        }
    }

    applyLiveProperties(entity) {
        const lambda = Math.max(0.1, readLiveNumber(entity, ['lambda', 'cosmologicalConstant'], 1.0));
        // de Sitter horizon radius: R_c = sqrt(3 / Lambda).
        const horizonScale = Math.max(0.5, Math.min(2.5, Math.sqrt(3.0 / lambda)));
        this._horizonScale = horizonScale;
        this._hubble = Math.sqrt(lambda / 3.0); // H in geometric units
        this.mesh.scale.setScalar(horizonScale);
    }

    stepAnimation(stepDt) {
        // Exponential expansion cue: each ring advances in phase then wraps.
        const H = Math.max(0.1, this._hubble || 0.5);
        this.phaseAcc += stepDt * H * 1.2;
        const maxR = (this._horizonScale || 1) * 1.8;
        for (let i = 0; i < this.expansionRings.length; i++) {
            const phase = ((this.phaseAcc / Math.max(0.001, H) + i / this.expansionRings.length) % 1 + 1) % 1;
            // Exponential-like radial growth, clamped, then reset on wrap.
            const r = 0.2 + (maxR - 0.2) * phase * phase;
            this.expansionRings[i].scale.setScalar(r);
            this.expansionRings[i].material.opacity = 0.5 * (1 - phase);
        }
    }
}
