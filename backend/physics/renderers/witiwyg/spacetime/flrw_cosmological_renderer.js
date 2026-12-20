import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * FlrwCosmologicalRenderer
 * Homogeneous, isotropic expanding universe.
 *
 * True-Physics contract:
 * - Scale factor a(t) drives the expansion of the COMOVING lattice (galaxies
 *   sit at fixed comoving coordinates; proper distances grow with a).
 * - Curvature sign k: closed (k>0) / flat (k=0) / open (k<0), encoded by color
 *   and a bounded convergence/divergence of the lattice.
 * - Hubble rate H, when present, sets the deterministic expansion cue.
 * - No net rotation of the lattice (isotropy); only radial Hubble flow.
 */
export class FlrwCosmologicalRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = Math.max(1.2, readLiveNumber(this.entity, ['radius', 'extent'], 2.4));
        this._baseR = r;

        // Comoving lattice: points on a fixed grid + nearest-neighbour lines.
        const half = r;
        const divisions = 4;
        const positions = [];
        const linePts = [];
        const step = (2 * half) / (divisions - 1);
        for (let i = 0; i < divisions; i++) {
            for (let j = 0; j < divisions; j++) {
                for (let k = 0; k < divisions; k++) {
                    const x = -half + i * step;
                    const y = -half + j * step;
                    const z = -half + k * step;
                    positions.push(x, y, z);
                    if (i < divisions - 1) linePts.push(x, y, z, x + step, y, z);
                    if (j < divisions - 1) linePts.push(x, y, z, x, y + step, z);
                    if (k < divisions - 1) linePts.push(x, y, z, x, y, z + step);
                }
            }
        }

        const ptsGeo = new THREE.BufferGeometry();
        ptsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
        this.galaxyMat = new THREE.PointsMaterial({
            color: 0x6ee7b7,
            size: 0.1,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.galaxies = new THREE.Points(ptsGeo, this.galaxyMat);
        this.group.add(this.galaxies);
        this.trackMesh(this.galaxies);

        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(linePts), 3));
        this.latticeMat = new THREE.LineBasicMaterial({
            color: 0x34d399,
            transparent: true,
            opacity: 0.3
        });
        this.lattice = new THREE.LineSegments(lineGeo, this.latticeMat);
        this.group.add(this.lattice);
        this.trackMesh(this.lattice);
    }

    applyLiveProperties(entity) {
        // a(t): comoving proper-distance scale.
        const a = Math.max(0.2, readLiveNumber(entity, ['scaleFactor', 'scale', 'a'], 1.0));
        const k = readLiveNumber(entity, ['curvature', 'k'], 0);
        this._scaleFactor = a;
        this._k = k;
        this._hubble = readLiveNumber(entity, ['hubble', 'hubbleConstant', 'H'], 0);
        this.galaxies.scale.setScalar(a);
        this.lattice.scale.setScalar(a);

        if (k > 0) {
            this.galaxyMat.color.setHex(0xfbbf24);
            this.latticeMat.color.setHex(0xfbbf24);
        } else if (k < 0) {
            this.galaxyMat.color.setHex(0x38bdf8);
            this.latticeMat.color.setHex(0x38bdf8);
        } else {
            this.galaxyMat.color.setHex(0x6ee7b7);
            this.latticeMat.color.setHex(0x34d399);
        }
    }

    stepAnimation(stepDt) {
        // Deterministic Hubble flow cue: bounded expansion oscillation from H.
        // The live a(t) remains the authoritative scale applyLiveProperties set.
        this.phaseAcc += stepDt * (0.6 + Math.abs(this._hubble || 0) * 0.8);
        const flow = 1.0 + 0.04 * Math.sin(this.phaseAcc);
        const base = this._scaleFactor || 1.0;
        this.galaxies.scale.setScalar(base * flow);
        this.lattice.scale.setScalar(base * flow);
    }
}
