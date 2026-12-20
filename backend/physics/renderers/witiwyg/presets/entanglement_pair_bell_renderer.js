import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * EntanglementPairBellRenderer
 * A Bell pair: two entangled qubits in a singlet/triplet correlation.
 *
 * True-Physics contract:
 * - The two nodes are anti-correlated in the singlet: bob is the mirror of alice.
 * - Bridge opacity encodes the entanglement measure (qe / S_EE); correlation
 *   strength sets the coupled oscillation rate.
 * - Spin indicators counter-rotate for the singlet; bounded, no node drift.
 */
export class EntanglementPairBellRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const sep = 0.85;
        this._baseSep = sep;

        const nodeGeo = new THREE.SphereGeometry(0.24, 16, 16);
        this.matA = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.9,
            depthWrite: false
        });
        this.nodeA = new THREE.Mesh(nodeGeo, this.matA);
        this.nodeA.position.set(-sep, 0, 0);
        this.group.add(this.nodeA);
        this.trackMesh(this.nodeA);

        this.matB = new THREE.MeshBasicMaterial({
            color: 0xf472b6,
            transparent: true,
            opacity: 0.9,
            depthWrite: false
        });
        this.nodeB = new THREE.Mesh(nodeGeo, this.matB);
        this.nodeB.position.set(sep, 0, 0);
        this.group.add(this.nodeB);
        this.trackMesh(this.nodeB);

        // Bell correlation bridge (anti-correlated singlet link).
        const bridgePts = new Float32Array([-sep, 0, 0, sep, 0, 0]);
        const bridgeGeo = new THREE.BufferGeometry();
        bridgeGeo.setAttribute('position', new THREE.BufferAttribute(bridgePts, 3));
        this.bridgeMat = new THREE.LineBasicMaterial({
            color: 0xe879f9,
            transparent: true,
            opacity: 0.8
        });
        this.bridgeLine = new THREE.LineSegments(bridgeGeo, this.bridgeMat);
        this.group.add(this.bridgeLine);
        this.trackMesh(this.bridgeLine);

        // Spin-axis indicators (singlet: antiparallel).
        const axisGeo = new THREE.BufferGeometry();
        axisGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
            0, -0.36, 0, 0, 0.36, 0
        ]), 3));
        this.axisMat = new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.6 });
        this.axisA = new THREE.LineSegments(axisGeo, this.axisMat);
        this.axisB = new THREE.LineSegments(axisGeo, this.axisMat);
        this.axisA.position.copy(this.nodeA.position);
        this.axisB.position.copy(this.nodeB.position);
        this.group.add(this.axisA, this.axisB);
        this.trackMesh(this.axisA);
        this.trackMesh(this.axisB);
    }

    applyLiveProperties(entity) {
        const qe = Math.max(0, Math.min(1, readLiveNumber(entity, ['qe', 'entanglement', 's_ee'], 0.8)));
        this._qe = qe;
        this.bridgeMat.opacity = 0.2 + qe * 0.75;
    }

    stepAnimation(stepDt) {
        const qe = this._qe ?? 0.8;
        this.phaseAcc += stepDt * (1.5 + qe * 3.0);
        // Singlet: counter-rotating spins, anti-correlated bob motion.
        this.nodeA.rotation.y += stepDt * 2.5;
        this.nodeB.rotation.y -= stepDt * 2.5;
        this.axisA.rotation.y = this.nodeA.rotation.y;
        this.axisB.rotation.y = this.nodeB.rotation.y;
        const bob = 0.14 * Math.sin(this.phaseAcc);
        this.nodeA.position.y = bob;
        this.nodeB.position.y = -bob;
        this.axisA.position.y = bob;
        this.axisB.position.y = -bob;
        // Correlation bridge breathes with the singlet phase (bounded).
        this.bridgeMat.opacity = (0.2 + qe * 0.75) * (0.85 + 0.15 * Math.sin(this.phaseAcc));
    }
}
