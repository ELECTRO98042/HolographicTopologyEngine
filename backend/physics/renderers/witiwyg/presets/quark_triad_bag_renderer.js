import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

const LOBE_COLORS = [0xef4444, 0x22c55e, 0x3b82f6]; // RGB -> color singlet baryon

/**
 * QuarkTriadBagRenderer
 * Baryon: three color-charged quarks (R, G, B) in a color-neutral singlet,
 * confined inside an MIT-style bag.
 *
 * True-Physics contract:
 * - RGB lobes encode color neutrality (singlet), not three arbitrary dots.
 * - Gluon flux tubes connect the quarks (confinement).
 * - Bag radius shrinks with string tension; lobes stay inside the bag.
 * - Constituent motion is bounded and deterministic (no escape).
 */
export class QuarkTriadBagRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const bagR = 1.15;
        this._baseR = bagR;

        // Three color-charged lobes (R, G, B).
        const lobeGeo = new THREE.SphereGeometry(0.26, 16, 16);
        this.lobes = [];
        for (let i = 0; i < 3; i++) {
            const mat = new THREE.MeshBasicMaterial({
                color: LOBE_COLORS[i],
                transparent: true,
                opacity: 0.9,
                depthWrite: false
            });
            const lobe = new THREE.Mesh(lobeGeo, mat);
            const angle = (i * Math.PI * 2) / 3;
            lobe.position.set(Math.cos(angle) * 0.44, Math.sin(angle) * 0.44, 0);
            this.group.add(lobe);
            this.trackMesh(lobe);
            this.lobes.push(lobe);
        }

        // MIT-style confinement bag boundary.
        const bagGeo = new THREE.IcosahedronGeometry(bagR, 1);
        this.bagMat = new THREE.MeshBasicMaterial({
            color: 0xe2e8f0,
            wireframe: true,
            transparent: true,
            opacity: 0.34,
            depthWrite: false
        });
        this.bagMesh = new THREE.Mesh(bagGeo, this.bagMat);
        this.group.add(this.bagMesh);
        this.trackMesh(this.bagMesh);

        // Gluon flux tubes between color charges.
        this.fluxTubes = [];
        for (let i = 0; i < 3; i++) {
            const a = this.lobes[i].position.clone();
            const b = this.lobes[(i + 1) % 3].position.clone();
            const mid = a.clone().add(b).multiplyScalar(0.5);
            mid.z -= 0.2;
            const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
            const geo = new THREE.TubeGeometry(curve, 12, 0.02, 6, false);
            const mat = new THREE.MeshBasicMaterial({
                color: 0xf8fafc,
                transparent: true,
                opacity: 0.55,
                depthWrite: false
            });
            const tube = new THREE.Mesh(geo, mat);
            this.group.add(tube);
            this.trackMesh(tube);
            this.fluxTubes.push(tube);
        }
    }

    applyLiveProperties(entity) {
        const tension = Math.max(0.2, Math.abs(readLiveNumber(entity, ['tension', 'coupling', 'g'], 1.0)));
        this._bagScale = Math.max(0.7, Math.min(1.4, 1.15 / Math.sqrt(tension)));
        this.bagMesh.scale.setScalar(this._bagScale);
        this._fluxOpacity = 0.4 + 0.2 * Math.min(1, tension);
    }

    stepAnimation(stepDt, time, entity) {
        const tension = Math.max(0.2, Math.abs(readLiveNumber(entity, ['tension', 'coupling', 'g'], 1.0)));
        this.phaseAcc += stepDt * (1.8 + tension * 1.4);
        // Bounded constituent motion; radius 0.44 < bag -> quarks stay confined.
        for (let i = 0; i < this.lobes.length; i++) {
            const angle = this.phaseAcc * 0.4 + (i * Math.PI * 2) / 3;
            const r = 0.4 + 0.05 * Math.sin(this.phaseAcc * 1.3 + i);
            this.lobes[i].position.set(Math.cos(angle) * r, Math.sin(angle) * r, 0.12 * Math.sin(this.phaseAcc + i));
        }
        this.bagMesh.rotation.y += stepDt * 0.3;
        for (const tube of this.fluxTubes) tube.material.opacity = this._fluxOpacity || 0.5;
    }
}
