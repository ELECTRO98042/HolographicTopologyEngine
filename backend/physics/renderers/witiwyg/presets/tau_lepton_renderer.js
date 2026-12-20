import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * TauLeptonRenderer
 * Third-generation charged lepton: heaviest -> most compact, shortest lifetime.
 *
 * True-Physics contract:
 * - Compact heavy core + dense inner shell scaled by mass.
 * - Spin magnetic-moment axis and charge-sign color.
 * - Rapid, bounded decay-phase pulse reflecting the very short lifetime.
 */
export class TauLeptonRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 0.54;
        this._baseR = r;

        // Compact heavy core.
        const coreGeo = new THREE.DodecahedronGeometry(r * 0.72, 0);
        this.coreMat = new THREE.MeshBasicMaterial({
            color: 0xa78bfa,
            transparent: true,
            opacity: 0.88,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);

        // Dense inner shell.
        const shellGeo = new THREE.SphereGeometry(r * 1.15, 16, 16);
        this.shellMat = new THREE.MeshBasicMaterial({
            color: 0xc4b5fd,
            wireframe: true,
            transparent: true,
            opacity: 0.55,
            depthWrite: false
        });
        this.shellMesh = new THREE.Mesh(shellGeo, this.shellMat);
        this.group.add(this.shellMesh);
        this.trackMesh(this.shellMesh);

        // Magnetic-moment axis.
        const axisPts = new Float32Array([0, -r * 1.3, 0, 0, r * 1.3, 0]);
        const axisGeo = new THREE.BufferGeometry();
        axisGeo.setAttribute('position', new THREE.BufferAttribute(axisPts, 3));
        this.axisMat = new THREE.LineBasicMaterial({ color: 0xddd6fe, transparent: true, opacity: 0.6 });
        this.axisLine = new THREE.LineSegments(axisGeo, this.axisMat);
        this.group.add(this.axisLine);
        this.trackMesh(this.axisLine);
    }

    applyLiveProperties(entity) {
        const charge = readLiveNumber(entity, ['charge', 'em'], -1);
        this.coreMat.color.setHex(charge <= 0 ? 0xa78bfa : 0xf472b6);
        const mass = Math.max(1, readLiveNumber(entity, ['mass'], 1776.9));
        this._massScale = Math.max(0.7, Math.min(1.2, 0.9 + Math.log10(mass / 1776.9) * 0.12));
        this._lifetime = readLiveNumber(entity, ['lifetime', 'tau'], 0);
    }

    stepAnimation(stepDt) {
        this.phaseAcc += stepDt * 5.2;
        this.coreMesh.rotation.x += stepDt * 3.8;
        this.shellMesh.rotation.y -= stepDt * 2.4;
        // Short lifetime -> faster bounded decay pulse (no disappearance).
        const rate = this._lifetime && this._lifetime > 0 ? 1 + 1 / (0.05 + this._lifetime) : 5.2;
        const decayPulse = 1.0 + 0.1 * Math.sin(this.phaseAcc * (rate / 5.2));
        this.shellMesh.scale.setScalar((this._massScale || 1) * decayPulse);
    }
}
