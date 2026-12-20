import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * RyuTakayanagiSurfaceRenderer
 * Minimal surface anchored on boundary subregion A; its area computes
 * S_A = Area(gamma_A) / (4 G_N).
 *
 * True-Physics contract:
 * - Boundary anchors mark the interval A endpoints.
 * - Saddle surface sags into the bulk; sag/area track the entanglement entropy.
 * - The surface is extremal (static); only a bounded entropy shimmer.
 */
export class RyuTakayanagiSurfaceRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const segsX = 20;
        const segsY = 20;
        const planeGeo = new THREE.PlaneGeometry(3.2, 2.2, segsX, segsY);
        const pos = planeGeo.attributes.position;
        this._baseX = new Float32Array(pos.count);
        this._baseY = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
            this._baseX[i] = pos.getX(i);
            this._baseY[i] = pos.getY(i);
        }

        this.surfaceMat = new THREE.MeshBasicMaterial({
            color: 0xfb7185,
            wireframe: true,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.surfaceMesh = new THREE.Mesh(planeGeo, this.surfaceMat);
        this.surfaceMesh.rotation.x = -Math.PI / 3;
        this.group.add(this.surfaceMesh);
        this.trackMesh(this.surfaceMesh);

        // Boundary interval A anchors.
        const anchorGeo = new THREE.SphereGeometry(0.1, 10, 10);
        this.anchorMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
        this.anchorA = new THREE.Mesh(anchorGeo, this.anchorMat);
        this.anchorA.position.set(-1.6, 0, 0);
        this.anchorB = new THREE.Mesh(anchorGeo, this.anchorMat);
        this.anchorB.position.set(1.6, 0, 0);
        this.group.add(this.anchorA, this.anchorB);
        this.trackMesh(this.anchorA);
        this.trackMesh(this.anchorB);
    }

    applyLiveProperties(entity) {
        const area = Math.max(0.2, readLiveNumber(entity, ['area', 'entropy', 'qe'], 1.0));
        const s = Math.min(2.2, 0.75 + Math.sqrt(area) * 0.45);
        this._visualScale = s;
        this.surfaceMesh.scale.setScalar(s);
        this.anchorA.scale.setScalar(s);
        this.anchorB.scale.setScalar(s);
        // S_A grows with area: deeper saddle.
        this._saddleDepth = Math.min(1.1, 0.45 + area * 0.2);
    }

    stepAnimation(stepDt, time, entity) {
        const entropy = Math.max(0.2, readLiveNumber(entity, ['area', 'entropy', 'qe'], 1.0));
        this.phaseAcc += stepDt * (1.0 + entropy * 0.4);
        const pos = this.surfaceMesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const x = this._baseX[i] / 1.6;
            const y = this._baseY[i] / 1.1;
            const z = this._saddleDepth * (x * x - y * y) * 0.5 + 0.1 * Math.sin(this.phaseAcc + x * 2.0);
            pos.setZ(i, z);
        }
        pos.needsUpdate = true;
    }
}
