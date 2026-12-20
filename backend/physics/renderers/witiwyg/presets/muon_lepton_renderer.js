import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * MuonLeptonRenderer
 * Second-generation charged lepton: same Dirac structure as the electron but
 * ~207x heavier -> tighter Compton scale and a finite lifetime.
 *
 * True-Physics contract:
 * - Core radius and precession scale with mass (heavier -> tighter/faster).
 * - Spin magnetic-moment axis and charge-sign color, as for the electron.
 * - Lifetime cue: a slow, bounded decay-phase pulse (no disappearance).
 */
export class MuonLeptonRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 0.62;
        this._baseR = r;

        // Tighter core (higher mass -> smaller Compton wavelength).
        const coreGeo = new THREE.OctahedronGeometry(r * 0.68, 1);
        this.coreMat = new THREE.MeshBasicMaterial({
            color: 0x2dd4bf,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);

        // Spin precession ring (magnetic moment).
        const ringGeo = new THREE.TorusGeometry(r * 1.05, 0.04, 10, 36);
        this.ringMat = new THREE.MeshBasicMaterial({
            color: 0x5eead4,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.precessionRing = new THREE.Mesh(ringGeo, this.ringMat);
        this.precessionRing.rotation.x = Math.PI / 4;
        this.group.add(this.precessionRing);
        this.trackMesh(this.precessionRing);

        // Magnetic-moment axis.
        const axisPts = new Float32Array([0, -r * 1.3, 0, 0, r * 1.3, 0]);
        const axisGeo = new THREE.BufferGeometry();
        axisGeo.setAttribute('position', new THREE.BufferAttribute(axisPts, 3));
        this.axisMat = new THREE.LineBasicMaterial({ color: 0x99f6e4, transparent: true, opacity: 0.6 });
        this.axisLine = new THREE.LineSegments(axisGeo, this.axisMat);
        this.group.add(this.axisLine);
        this.trackMesh(this.axisLine);
    }

    applyLiveProperties(entity) {
        const charge = readLiveNumber(entity, ['charge', 'em'], -1);
        this.coreMat.color.setHex(charge <= 0 ? 0x2dd4bf : 0xfb7185);
        const mass = Math.max(0.1, readLiveNumber(entity, ['mass'], 105.7));
        this._massScale = Math.max(0.6, Math.min(1.2, 0.9 + Math.log10(mass / 105.7) * 0.15));
        this._lifetime = readLiveNumber(entity, ['lifetime', 'tau'], 0);
    }

    stepAnimation(stepDt) {
        const spin = Math.max(0.1, this._massScale || 1);
        this.phaseAcc += stepDt * (2.8 + spin * 0.6);
        this.precessionRing.rotation.y += stepDt * (2.6 + spin * 0.8);
        this.coreMesh.rotation.z -= stepDt * 2.1;
        // Bounded lifetime/decay-phase pulse (no disappearance, no drift).
        const decay = this._lifetime && this._lifetime > 0
            ? 0.06 * Math.sin(this.phaseAcc / (0.1 + this._lifetime))
            : 0.04 * Math.sin(this.phaseAcc);
        this.coreMesh.scale.setScalar((this._massScale || 1) * (1 + decay));
    }
}
