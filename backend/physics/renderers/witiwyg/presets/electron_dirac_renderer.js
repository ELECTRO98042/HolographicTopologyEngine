import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * ElectronDiracRenderer
 * Dirac electron: spin-1/2 charged lepton.
 *
 * True-Physics contract:
 * - Probability cloud encodes |psi|^2 with a radial density falloff (denser at
 *   the core), not a uniform wire shell. Deterministic Fibonacci sampling.
 * - Spin/magnetic-moment axis is explicit; color encodes charge sign.
 * - Dirac phase ring carries a bounded phase oscillation; the small zitterbewegung
 *   cue is dt-driven and tied to mass (never random walk).
 * - Renderer never moves the physics node position.
 */
export class ElectronDiracRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const mass = Math.max(0.05, readLiveNumber(this.entity, ['mass'], 0.511));
        const r = Math.max(0.45, Math.min(1.6, 0.75 + Math.log10(mass + 1) * 0.25));
        this._baseR = r;

        // Probability density cloud: |psi|^2 falloff (denser near core).
        const count = 180;
        const positions = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
            const theta = Math.PI * (1 + Math.sqrt(5)) * i;
            const u = (i + 0.5) / count;
            const rad = r * Math.pow(u, 0.75); // p > 1/3 => central density enhancement
            positions[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
            positions[i * 3 + 1] = rad * Math.cos(phi);
            positions[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
        }
        const cloudGeo = new THREE.BufferGeometry();
        cloudGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        this.cloudMat = new THREE.PointsMaterial({
            color: 0x38bdf8,
            size: 0.055,
            transparent: true,
            opacity: 0.7,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.cloudMesh = new THREE.Points(cloudGeo, this.cloudMat);
        this.group.add(this.cloudMesh);
        this.trackMesh(this.cloudMesh);

        // Localized core (position expectation value).
        const coreGeo = new THREE.SphereGeometry(r * 0.16, 14, 14);
        this.coreMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.9 });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);

        // Dirac spinor phase ring.
        const phaseGeo = new THREE.TorusGeometry(r * 0.72, 0.03, 8, 40);
        this.phaseMat = new THREE.MeshBasicMaterial({
            color: 0x7dd3fc,
            transparent: true,
            opacity: 0.8,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.phaseRing = new THREE.Mesh(phaseGeo, this.phaseMat);
        this.group.add(this.phaseRing);
        this.trackMesh(this.phaseRing);

        // Spin magnetic-moment axis.
        const axisPts = new Float32Array([0, -r * 1.35, 0, 0, r * 1.35, 0]);
        const axisGeo = new THREE.BufferGeometry();
        axisGeo.setAttribute('position', new THREE.BufferAttribute(axisPts, 3));
        this.axisMat = new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.7 });
        this.axisLine = new THREE.LineSegments(axisGeo, this.axisMat);
        this.group.add(this.axisLine);
        this.trackMesh(this.axisLine);
    }

    applyLiveProperties(entity) {
        const charge = readLiveNumber(entity, ['charge', 'em'], -1);
        this.cloudMat.color.setHex(charge <= 0 ? 0x38bdf8 : 0xf472b6);
        this.phaseMat.color.setHex(charge <= 0 ? 0x7dd3fc : 0xfbcfe8);
        this.coreMat.color.setHex(charge <= 0 ? 0x7dd3fc : 0xfbcfe8);
        this._mass = Math.max(0.05, readLiveNumber(entity, ['mass'], 0.511));
    }

    stepAnimation(stepDt, time, entity) {
        const spin = readLiveNumber(entity, ['spin'], 0.5);
        const omega = 1.8 + Math.abs(spin) * 1.5;
        this.phaseAcc += stepDt * omega;
        this.phaseRing.rotation.z += stepDt * (1.2 + Math.abs(spin));
        this.cloudMat.opacity = 0.6 + 0.1 * Math.sin(this.phaseAcc * 0.5);
        // Bounded zitterbewegung micro-oscillation (amplitude ~ 1/mass), dt-driven.
        const amp = 0.03 / Math.max(0.1, this._mass || 0.511);
        const zb = Math.min(0.08, amp) * Math.sin(this.phaseAcc * 4.0);
        this.coreMesh.position.x = zb;
        this.coreMesh.position.y = Math.min(0.08, amp) * Math.cos(this.phaseAcc * 4.0);
    }
}
