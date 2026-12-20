import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * AdsCftBoundaryShellRenderer
 * The conformal boundary where the dual CFT lives. Bulk geodesics and fields
 * project onto this shell; the shell itself is the fixed holographic screen.
 *
 * True-Physics contract:
 * - Cage = conformal boundary (fixed radius, static frame).
 * - Equatorial ring = a constant-time boundary slice.
 * - Bulk-to-boundary projection spokes connect boundary operator insertions to
 *   the interior; their opacity tracks coupling strength.
 * - No boundary rotation (the screen is fixed); minimal shimmer only.
 */
export class AdsCftBoundaryShellRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const radius = Math.max(2.0, readLiveNumber(this.entity, ['radius', 'extent'], 3.2));
        const worldScale = Math.max(0.1, readLiveNumber(this.entity, ['worldScale', 'currentScale'], 1.0));
        this._baseR = radius * worldScale;

        // Conformal boundary cage.
        const cageGeo = new THREE.IcosahedronGeometry(this._baseR, 2);
        const edgesGeo = new THREE.EdgesGeometry(cageGeo);
        cageGeo.dispose();
        this.cageMat = new THREE.LineBasicMaterial({
            color: 0xf472b6,
            transparent: true,
            opacity: 0.42
        });
        this.cageMesh = new THREE.LineSegments(edgesGeo, this.cageMat);
        this.group.add(this.cageMesh);
        this.trackMesh(this.cageMesh);

        // Constant-time boundary slice.
        const eqGeo = new THREE.TorusGeometry(this._baseR * 1.02, 0.03, 8, 64);
        this.eqMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.5,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.eqRing = new THREE.Mesh(eqGeo, this.eqMat);
        this.eqRing.rotation.x = Math.PI / 2;
        this.group.add(this.eqRing);
        this.trackMesh(this.eqRing);

        // Boundary operator insertion markers + bulk projection spokes.
        this.projections = [];
        const markGeo = new THREE.SphereGeometry(0.09, 10, 10);
        for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI * 2) / 6;
            const outer = new THREE.Vector3(Math.cos(a) * this._baseR, 0, Math.sin(a) * this._baseR);
            const inner = outer.clone().multiplyScalar(0.45);
            const mat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.8 });
            const mark = new THREE.Mesh(markGeo, mat);
            mark.position.copy(outer);
            this.group.add(mark);
            this.trackMesh(mark);

            const lineGeo = new THREE.BufferGeometry();
            lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
                outer.x, outer.y, outer.z, inner.x, inner.y, inner.z
            ]), 3));
            const lineMat = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.35 });
            const spoke = new THREE.LineSegments(lineGeo, lineMat);
            this.group.add(spoke);
            this.trackMesh(spoke);
            this.projections.push({ mark, spoke });
        }
    }

    applyLiveProperties(entity) {
        const radius = Math.max(2.0, readLiveNumber(entity, ['radius', 'extent'], 3.2));
        const worldScale = Math.max(0.1, readLiveNumber(entity, ['worldScale', 'currentScale'], 1.0));
        const ratio = (radius * worldScale) / Math.max(0.1, this._baseR || 3.2);
        this.cageMesh.scale.setScalar(ratio);
        this.eqRing.scale.setScalar(ratio);
        for (const { mark, spoke } of this.projections) {
            mark.scale.setScalar(ratio);
            spoke.scale.setScalar(ratio);
        }
        this._visualRatio = ratio;
    }

    stepAnimation(stepDt) {
        // Fixed screen: only a subtle coupling shimmer on projection lines.
        this.phaseAcc += stepDt * 1.0;
        this.eqMat.opacity = 0.42 + 0.1 * Math.sin(this.phaseAcc);
        for (let i = 0; i < this.projections.length; i++) {
            this.projections[i].spoke.material.opacity = 0.25 + 0.12 * Math.sin(this.phaseAcc - i * 0.6);
        }
    }
}
