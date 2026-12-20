import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * GravitonSpin2Renderer
 * Massless spin-2 graviton: a tensor (quadrupole) metric perturbation h_ij.
 *
 * True-Physics contract:
 * - Spin 2 shows as a quadrupole: X/Z lobes stretch while Y lobes squeeze
 *   (the h_+ polarization), preserving volume (traceless h).
 * - Amplitude h sets the stretch/squeeze magnitude; both bounded.
 * - The metric ring encodes the polarization plane; no translation of the node.
 */
export class GravitonSpin2Renderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 0.95;
        this._baseR = r;

        // Quadrupole tidal lobes along orthogonal axes (traceless: stretch + squeeze).
        const lobeGeo = new THREE.SphereGeometry(r * 0.38, 16, 16);
        this.lobeMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });

        this.lobes = [];
        const offsets = [
            [r * 0.85, 0, 0],
            [-r * 0.85, 0, 0],
            [0, r * 0.85, 0],
            [0, -r * 0.85, 0]
        ];
        for (const [x, y, z] of offsets) {
            const mesh = new THREE.Mesh(lobeGeo, this.lobeMat);
            mesh.position.set(x, y, z);
            this.group.add(mesh);
            this.trackMesh(mesh);
            this.lobes.push(mesh);
        }

        // Quadrupole polarization ring.
        const ringGeo = new THREE.TorusGeometry(r * 0.85, 0.03, 8, 48);
        this.ringMat = new THREE.MeshBasicMaterial({
            color: 0x7dd3fc,
            transparent: true,
            opacity: 0.55,
            depthWrite: false
        });
        this.quadRing = new THREE.Mesh(ringGeo, this.ringMat);
        this.group.add(this.quadRing);
        this.trackMesh(this.quadRing);
    }

    applyLiveProperties(entity) {
        const amp = Math.max(0.2, Math.abs(readLiveNumber(entity, ['amplitude', 'h', 'curvature'], 1.0)));
        this._amp = Math.min(1.0, amp);
        const s = Math.max(0.7, Math.min(1.5, 0.85 + amp * 0.25));
        this.quadRing.scale.setScalar(s);
        this.ringMat.opacity = 0.4 + Math.min(0.4, amp * 0.2);
    }

    stepAnimation(stepDt) {
        // h_+ quadrupole oscillation: X stretches while Y squeezes (traceless).
        this.phaseAcc += stepDt * (1.6 + (this._amp || 1) * 1.6);
        const a = (this._amp || 1) * 0.22 * Math.sin(this.phaseAcc);
        const r = (this._baseR || 0.95) * 0.85;
        this.lobes[0].position.x = r * (1 + a);
        this.lobes[1].position.x = -r * (1 + a);
        this.lobes[2].position.y = r * (1 - a);
        this.lobes[3].position.y = -r * (1 - a);
        // Polarization plane precesses slowly; bounded, no node translation.
        this.quadRing.rotation.z += stepDt * 0.6;
    }
}
