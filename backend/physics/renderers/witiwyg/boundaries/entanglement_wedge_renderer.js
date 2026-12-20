import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * EntanglementWedgeRenderer
 * The bulk region bounded by a boundary subregion A and its RT surface:
 * the entanglement wedge of A.
 *
 * True-Physics contract:
 * - Wedge sector (fan) spans from the boundary region to the RT surface.
 * - Neck = RT minimal cross-section; its size tracks the cross-section/entropy.
 * - Boundary arc marks the region A on the conformal boundary.
 * - Static wedge; only a bounded entropy shimmer (no spinning geometry).
 */
export class EntanglementWedgeRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = Math.max(1.0, readLiveNumber(this.entity, ['radius', 'extent'], 1.7));
        this._baseR = r;

        // RT cross-section (minimal surface neck).
        const neckGeo = new THREE.TorusGeometry(r * 0.55, 0.05, 10, 40);
        this.neckMat = new THREE.MeshBasicMaterial({
            color: 0xe11d48,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.neckMesh = new THREE.Mesh(neckGeo, this.neckMat);
        this.neckMesh.rotation.x = Math.PI / 2;
        this.group.add(this.neckMesh);
        this.trackMesh(this.neckMesh);

        // Wedge volume: a sector of a cylinder bounded by the RT surface.
        const wedgeGeo = new THREE.CylinderGeometry(
            r * 0.55, r, r * 1.2, 24, 1, true, -Math.PI / 3, (Math.PI * 2) / 3
        );
        this.wedgeMat = new THREE.MeshBasicMaterial({
            color: 0xfda4af,
            wireframe: true,
            transparent: true,
            opacity: 0.32,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.wedgeMesh = new THREE.Mesh(wedgeGeo, this.wedgeMat);
        this.group.add(this.wedgeMesh);
        this.trackMesh(this.wedgeMesh);

        // Boundary region A arc.
        const arcPts = [];
        const a0 = -Math.PI / 3;
        const a1 = Math.PI / 3;
        const steps = 24;
        for (let i = 0; i <= steps; i++) {
            const a = a0 + (a1 - a0) * (i / steps);
            arcPts.push(Math.cos(a) * r, Math.sin(a) * r, 0);
        }
        const arcGeo = new THREE.BufferGeometry();
        arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(arcPts), 3));
        this.boundaryMat = new THREE.LineBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85 });
        this.boundaryArc = new THREE.Line(arcGeo, this.boundaryMat);
        this.group.add(this.boundaryArc);
        this.trackMesh(this.boundaryArc);
    }

    applyLiveProperties(entity) {
        const crossSection = Math.max(0.2, readLiveNumber(entity, ['crossSection', 'ew', 'qe'], 1.0));
        const neckScale = Math.max(0.45, Math.min(1.6, 0.7 + crossSection * 0.35));
        this._neckScale = neckScale;
        this.neckMesh.scale.setScalar(neckScale);
        // Wedge apex (RT surface) tightens with larger cross-section.
        this.wedgeMesh.scale.set(1, 1, neckScale);
    }

    stepAnimation(stepDt) {
        // Static extremal geometry: bounded entropy shimmer only.
        this.phaseAcc += stepDt * 1.2;
        this.neckMat.opacity = 0.7 + 0.15 * Math.sin(this.phaseAcc);
        this.boundaryMat.opacity = 0.75 + 0.15 * Math.sin(this.phaseAcc * 0.7);
    }
}
