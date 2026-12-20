import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * NonAbelianSU2Renderer
 * SU(2) gauge field (weak isospin): three generators -> W^1, W^2, W^3.
 *
 * True-Physics contract:
 * - Three component rings encode the SU(2) triplet (not a generic glow).
 * - Coupling g drives precession/mixing rate and overall field extent.
 * - Non-abelian self-interaction cue: component rings are mutually tilted and
 *   precess at coupling-dependent rates (isospin rotation).
 * - Manager owns group scale; renderer scales only its children.
 */
export class NonAbelianSU2Renderer extends WitiwygBaseRenderer {
    initLayers() {
        const coupling = Math.max(0.2, Math.abs(readLiveNumber(this.entity, ['coupling', 'g', 'tension'], 1.0)));
        const r = Math.min(3.2, 1.1 + coupling * 0.5);
        this._baseR = r;

        // SU(2) triplet components with distinct isospin-axis colors.
        const colors = [0x22d3ee, 0x818cf8, 0xf472b6];
        this.rings = [];
        for (let i = 0; i < 3; i++) {
            const geo = new THREE.TorusGeometry(r, 0.055, 12, 48);
            const mat = new THREE.MeshBasicMaterial({
                color: colors[i],
                transparent: true,
                opacity: 0.78,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const ring = new THREE.Mesh(geo, mat);
            const tilt = (i * Math.PI) / 3;
            ring.rotation.set(tilt, tilt * 0.6, 0);
            ring.position.set((i - 1) * r * 0.28, 0, 0);
            this.group.add(ring);
            this.trackMesh(ring);
            this.rings.push(ring);
        }
    }

    applyLiveProperties(entity) {
        const coupling = Math.max(0.2, Math.abs(readLiveNumber(entity, ['coupling', 'g', 'tension'], 1.0)));
        const r = Math.min(3.2, 1.1 + coupling * 0.5);
        // Manager owns group scale; renderer scales only its own children.
        this._visualRatio = r / Math.max(0.1, this._baseR || 1.0);
    }

    stepAnimation(stepDt, time, entity) {
        const g = Math.max(0.2, Math.abs(readLiveNumber(entity, ['coupling', 'g', 'tension'], 1.0)));
        const omega = 1.2 + g * 1.8;
        this.phaseAcc += stepDt * omega;
        const ratio = this._visualRatio || 1.0;
        const signs = [1, -1, 1];
        for (let i = 0; i < this.rings.length; i++) {
            const phase = this.phaseAcc + (i * Math.PI * 2) / this.rings.length;
            const pulse = 1.0 + 0.06 * Math.sin(phase * 1.3);
            this.rings[i].scale.setScalar(ratio * pulse);
            // Non-abelian precession: each generator precesses at a coupling-scaled rate.
            this.rings[i].rotation.x += stepDt * omega * 0.5 * signs[i];
            this.rings[i].rotation.y += stepDt * omega * (0.4 + i * 0.12);
        }
    }
}
