import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * HiggsBosonRenderer
 * A localized scalar excitation ABOVE the vacuum expectation value (spin 0).
 * Distinct from the condensate/VEV renderer: here the excitation is localized.
 *
 * True-Physics contract:
 * - Localized core = the massive Higgs excitation (m ~ 125 GeV, spin 0).
 * - Radial pulse shell = the excitation's radial mode (bounded).
 * - A faint VEV ring marks the background around the localized excitation.
 * - Mass sets the excitation scale/pulse rate.
 */
export class HiggsBosonRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 0.72;
        this._baseR = r;

        // Localized scalar excitation core (spin 0, no axis).
        const coreGeo = new THREE.SphereGeometry(r * 0.45, 20, 20);
        this.coreMat = new THREE.MeshBasicMaterial({
            color: 0xfacc15,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);

        // Radial excitation shell.
        const pulseGeo = new THREE.SphereGeometry(r, 20, 16);
        this.pulseMat = new THREE.MeshBasicMaterial({
            color: 0xfde047,
            wireframe: true,
            transparent: true,
            opacity: 0.42,
            depthWrite: false
        });
        this.pulseMesh = new THREE.Mesh(pulseGeo, this.pulseMat);
        this.group.add(this.pulseMesh);
        this.trackMesh(this.pulseMesh);

        // Faint VEV background ring (not a sharp particle core).
        const vevGeo = new THREE.RingGeometry(r * 1.4, r * 1.46, 48);
        this.vevMat = new THREE.MeshBasicMaterial({
            color: 0xfbbf24,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.32,
            depthWrite: false
        });
        this.vevRing = new THREE.Mesh(vevGeo, this.vevMat);
        this.vevRing.rotation.x = Math.PI / 2;
        this.group.add(this.vevRing);
        this.trackMesh(this.vevRing);
    }

    applyLiveProperties(entity) {
        const vev = Math.max(0.2, Math.abs(readLiveNumber(entity, ['vev', 'v', 'phi'], 1.0)));
        const mass = Math.max(1, readLiveNumber(entity, ['mass'], 125.0));
        const scale = Math.max(0.7, Math.min(1.6, 0.8 + vev * 0.25));
        this._mass = mass;
        this._coreScale = scale;
        this.coreMesh.scale.setScalar(scale);
        this.vevRing.scale.setScalar(scale);
    }

    stepAnimation(stepDt) {
        // Radial excitation above VEV: bounded pulse, no spin axis.
        const rate = 1.5 + Math.min(3, (this._mass || 125) / 60);
        this.phaseAcc += stepDt * rate;
        const pulse = 0.9 + 0.22 * Math.abs(Math.sin(this.phaseAcc));
        this.pulseMesh.scale.setScalar((this._coreScale || 1) * pulse);
        this.vevMat.opacity = 0.25 + 0.1 * Math.sin(this.phaseAcc * 0.5);
    }
}
