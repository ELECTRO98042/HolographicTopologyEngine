import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * BtzRotatingBHRenderer
 * Banados-Teitelboim-Zanelli black hole in 2+1-dimensional AdS.
 *
 * True-Physics contract:
 * - Explicit AdS conformal boundary circle (fixed radius l) and an inner
 *   BTZ horizon circle (radius set by mass M).
 * - Angular momentum J produces rotation of the horizon relative to the
 *   static boundary, plus an angular-deficit (cone) cue on the spatial slice.
 * - The spatial slice is a flat disk (2+1D), not a 3D sphere: no spherical
 *   event horizon is implied.
 */
export class BtzRotatingBHRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const mass = Math.max(0.2, readLiveNumber(this.entity, ['mass'], 5.0));
        const r = Math.min(3.5, 0.9 + Math.log10(mass + 1) * 0.65);
        this._baseR = r;

        // AdS conformal boundary (fixed coordinate circle).
        const boundaryGeo = new THREE.TorusGeometry(r * 1.45, 0.05, 10, 56);
        this.boundaryMat = new THREE.MeshBasicMaterial({
            color: 0x818cf8,
            transparent: true,
            opacity: 0.65,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.boundaryRing = new THREE.Mesh(boundaryGeo, this.boundaryMat);
        this.boundaryRing.rotation.x = Math.PI / 2;
        this.group.add(this.boundaryRing);
        this.trackMesh(this.boundaryRing);

        // BTZ horizon circle (mass-dependent radius).
        const horizonGeo = new THREE.TorusGeometry(r, 0.06, 10, 48);
        this.horizonMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.8,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.horizonRing = new THREE.Mesh(horizonGeo, this.horizonMat);
        this.horizonRing.rotation.x = Math.PI / 2;
        this.group.add(this.horizonRing);
        this.trackMesh(this.horizonRing);

        // 2+1D spatial slice (thin disk) with radial angular-deficit spokes.
        const diskGeo = new THREE.CircleGeometry(r * 1.45, 48);
        this.diskMat = new THREE.MeshBasicMaterial({
            color: 0x0ea5e9,
            wireframe: true,
            transparent: true,
            opacity: 0.22,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.diskMesh = new THREE.Mesh(diskGeo, this.diskMat);
        this.diskMesh.rotation.x = -Math.PI / 2;
        this.group.add(this.diskMesh);
        this.trackMesh(this.diskMesh);

        const spokePts = [];
        const spokes = 12;
        for (let i = 0; i < spokes; i++) {
            const a = (i * Math.PI * 2) / spokes;
            spokePts.push(Math.cos(a) * r * 0.3, 0, Math.sin(a) * r * 0.3);
            spokePts.push(Math.cos(a) * r * 1.45, 0, Math.sin(a) * r * 1.45);
        }
        const spokeGeo = new THREE.BufferGeometry();
        spokeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spokePts), 3));
        this.spokeMat = new THREE.LineBasicMaterial({
            color: 0x7dd3fc,
            transparent: true,
            opacity: 0.3
        });
        this.spokes = new THREE.LineSegments(spokeGeo, this.spokeMat);
        this.group.add(this.spokes);
        this.trackMesh(this.spokes);
    }

    applyLiveProperties(entity) {
        const mass = Math.max(0.2, readLiveNumber(entity, ['mass'], 5.0));
        const targetR = Math.min(3.5, 0.9 + Math.log10(mass + 1) * 0.65);
        const ratio = targetR / Math.max(0.1, this._baseR || 1.0);
        this._visualRatio = ratio;
        // Boundary radius is fixed (AdS scale l); horizon grows with mass.
        this.horizonRing.scale.setScalar(ratio);
        this.diskMesh.scale.setScalar(1);
        this.spokes.scale.setScalar(1);
    }

    stepAnimation(stepDt, time, entity) {
        const j = readLiveNumber(entity, ['spin', 'j', 'angularMomentum'], 0.5);
        const dir = j >= 0 ? 1 : -1;
        const rate = 0.6 + Math.abs(j) * 1.6;
        // Frontier: boundary and disk stay fixed; horizon + spokes rotate.
        this.horizonRing.rotation.z += stepDt * rate * dir;
        this.spokes.rotation.y += stepDt * rate * dir;
        this.phaseAcc += stepDt * 1.0;
        this.boundaryMat.opacity = 0.55 + 0.12 * Math.sin(this.phaseAcc);
    }
}
